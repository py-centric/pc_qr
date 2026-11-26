import 'dart:convert';

const int qrPayloadVersion = 1;
const String qrPayloadPrefix = 'pcqr1';
const int defaultClockSkewSec = 30;

enum QrPayloadKind {
  table('table'),
  invite('invite'),
  ticket('ticket'),
  checkin('checkin'),
  generic('generic');

  const QrPayloadKind(this.wireValue);
  final String wireValue;

  static QrPayloadKind? fromWire(Object? raw) {
    if (raw is! String) return null;
    for (final kind in QrPayloadKind.values) {
      if (kind.wireValue == raw) return kind;
    }
    return null;
  }
}

enum QrPayloadErrorCode {
  emptyInput('EMPTY_INPUT'),
  invalidFormat('INVALID_FORMAT'),
  unsupportedVersion('UNSUPPORTED_VERSION'),
  invalidBase64('INVALID_BASE64'),
  invalidJson('INVALID_JSON'),
  invalidKind('INVALID_KIND'),
  missingId('MISSING_ID'),
  invalidTimestamps('INVALID_TIMESTAMPS'),
  invalidMetadata('INVALID_METADATA'),
  invalidSignatureFormat('INVALID_SIGNATURE_FORMAT'),
  invalidSignature('INVALID_SIGNATURE'),
  expired('EXPIRED'),
  notYetValid('NOT_YET_VALID'),
  unexpectedKind('UNEXPECTED_KIND');

  const QrPayloadErrorCode(this.code);
  final String code;
}

class QrPayloadError {
  const QrPayloadError(this.code, this.message);
  final QrPayloadErrorCode code;
  final String message;
}

sealed class QrResult<T> {
  const QrResult();
  bool get isOk => this is QrOk<T>;
  bool get isErr => this is QrErr<T>;
}

final class QrOk<T> extends QrResult<T> {
  const QrOk(this.value);
  final T value;
}

final class QrErr<T> extends QrResult<T> {
  const QrErr(this.error);
  final QrPayloadError error;
}

class QrPayload {
  const QrPayload({
    required this.kind,
    required this.id,
    required this.iat,
    this.exp,
    this.nbf,
    this.tenantId,
    this.meta,
  });

  final QrPayloadKind kind;
  final String id;
  final int iat;
  final int? exp;
  final int? nbf;
  final String? tenantId;
  final Map<String, Object>? meta;
}

class ParsedQrPayload extends QrPayload {
  const ParsedQrPayload({
    required super.kind,
    required super.id,
    required super.iat,
    super.exp,
    super.nbf,
    super.tenantId,
    super.meta,
    required this.version,
    required this.signature,
    required this.signingInput,
  });

  final int version;
  final String signature;
  final String signingInput;
}

typedef QrSignatureVerifier = bool Function(String signingInput, String signature);

class ParseQrPayloadOptions {
  const ParseQrPayloadOptions({
    this.nowSec,
    this.clockSkewSec = defaultClockSkewSec,
    this.expectedKinds,
    this.verifySignature,
  });

  final int? nowSec;
  final int clockSkewSec;
  final List<QrPayloadKind>? expectedKinds;
  final QrSignatureVerifier? verifySignature;
}

final RegExp _base64UrlRe = RegExp(r'^[A-Za-z0-9_-]+$');
final RegExp _sigRe = RegExp(r'^[A-Za-z0-9_-]{1,256}$');

bool _isValidMeta(Object? value) {
  if (value is! Map) return false;
  for (final entry in value.entries) {
    if (entry.key is! String) return false;
    final v = entry.value;
    if (v is! String && v is! bool && v is! num) return false;
    if (v is double && !v.isFinite) return false;
  }
  return true;
}

QrPayloadError? _validatePayload(QrPayload payload) {
  if (payload.id.trim().isEmpty) {
    return const QrPayloadError(QrPayloadErrorCode.missingId, 'Payload id must be non-empty');
  }
  if (payload.iat < 0) {
    return const QrPayloadError(
      QrPayloadErrorCode.invalidTimestamps,
      'iat must be a non-negative integer',
    );
  }
  if (payload.exp != null && (payload.exp! < 0 || payload.exp! < payload.iat)) {
    return const QrPayloadError(
      QrPayloadErrorCode.invalidTimestamps,
      'exp must be >= iat',
    );
  }
  if (payload.nbf != null && payload.nbf! < 0) {
    return const QrPayloadError(
      QrPayloadErrorCode.invalidTimestamps,
      'nbf must be a non-negative integer',
    );
  }
  if (payload.meta != null && !_isValidMeta(payload.meta)) {
    return const QrPayloadError(
      QrPayloadErrorCode.invalidMetadata,
      'meta must contain only primitive values',
    );
  }
  return null;
}

QrResult<String> encodeQrPayload(QrPayload payload, String signature) {
  final fieldErr = _validatePayload(payload);
  if (fieldErr != null) return QrErr<String>(fieldErr);
  if (!_sigRe.hasMatch(signature)) {
    return const QrErr<String>(
      QrPayloadError(
        QrPayloadErrorCode.invalidSignatureFormat,
        'Signature must be 1..256 base64url characters',
      ),
    );
  }

  final wire = <String, Object>{
    'k': payload.kind.wireValue,
    'id': payload.id.trim(),
    'iat': payload.iat,
    if (payload.nbf != null) 'nbf': payload.nbf!,
    if (payload.exp != null) 'exp': payload.exp!,
    if (payload.tenantId != null && payload.tenantId!.isNotEmpty) 't': payload.tenantId!,
    if (payload.meta != null) 'm': payload.meta!,
  };

  final body = base64Url.encode(utf8.encode(jsonEncode(wire))).replaceAll('=', '');
  return QrOk<String>('$qrPayloadPrefix.$body.$signature');
}

QrResult<String> _decodeBase64Url(String input) {
  if (input.isEmpty || !_base64UrlRe.hasMatch(input)) {
    return const QrErr<String>(
      QrPayloadError(QrPayloadErrorCode.invalidBase64, 'Invalid base64url characters'),
    );
  }
  try {
    final normalized = base64Url.normalize(input);
    final bytes = base64Url.decode(normalized);
    return QrOk<String>(utf8.decode(bytes));
  } catch (_) {
    return const QrErr<String>(
      QrPayloadError(QrPayloadErrorCode.invalidBase64, 'Failed to decode base64url UTF-8'),
    );
  }
}

QrResult<QrPayload> _parseWireObject(Object? decoded) {
  if (decoded is! Map<String, dynamic>) {
    return const QrErr<QrPayload>(
      QrPayloadError(QrPayloadErrorCode.invalidJson, 'Payload JSON must be an object'),
    );
  }
  final kind = QrPayloadKind.fromWire(decoded['k']);
  if (kind == null) {
    return const QrErr<QrPayload>(
      QrPayloadError(QrPayloadErrorCode.invalidKind, 'Unsupported QR payload kind'),
    );
  }
  final rawId = decoded['id'];
  if (rawId is! String || rawId.trim().isEmpty) {
    return const QrErr<QrPayload>(
      QrPayloadError(QrPayloadErrorCode.missingId, 'Missing or empty id'),
    );
  }
  final rawIat = decoded['iat'];
  final rawExp = decoded['exp'];
  final rawNbf = decoded['nbf'];
  if (rawIat is! int ||
      (rawExp != null && rawExp is! int) ||
      (rawNbf != null && rawNbf is! int)) {
    return const QrErr<QrPayload>(
      QrPayloadError(QrPayloadErrorCode.invalidTimestamps, 'Timestamps must be integers'),
    );
  }
  Map<String, Object>? meta;
  if (decoded.containsKey('m') && decoded['m'] != null) {
    if (!_isValidMeta(decoded['m'])) {
      return const QrErr<QrPayload>(
        QrPayloadError(QrPayloadErrorCode.invalidMetadata, 'meta must be a flat primitive map'),
      );
    }
    meta = Map<String, Object>.from(decoded['m'] as Map);
  }
  final rawTenant = decoded['t'];
  final tenantId = rawTenant is String && rawTenant.isNotEmpty ? rawTenant : null;
  final payload = QrPayload(
    kind: kind,
    id: rawId.trim(),
    iat: rawIat,
    exp: rawExp as int?,
    nbf: rawNbf as int?,
    tenantId: tenantId,
    meta: meta,
  );
  final fieldErr = _validatePayload(payload);
  if (fieldErr != null) return QrErr<QrPayload>(fieldErr);
  return QrOk<QrPayload>(payload);
}

QrResult<ParsedQrPayload> parseQrPayload(
  String raw, {
  ParseQrPayloadOptions options = const ParseQrPayloadOptions(),
}) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty) {
    return const QrErr<ParsedQrPayload>(
      QrPayloadError(QrPayloadErrorCode.emptyInput, 'QR payload input is empty'),
    );
  }
  final parts = trimmed.split('.');
  if (parts.length != 3) {
    return const QrErr<ParsedQrPayload>(
      QrPayloadError(QrPayloadErrorCode.invalidFormat, 'Expected 3 dot-separated segments'),
    );
  }
  final prefix = parts[0];
  final body = parts[1];
  final signature = parts[2];

  if (prefix != qrPayloadPrefix) {
    return QrErr<ParsedQrPayload>(
      QrPayloadError(QrPayloadErrorCode.unsupportedVersion, 'Unsupported prefix: $prefix'),
    );
  }
  if (!_sigRe.hasMatch(signature)) {
    return const QrErr<ParsedQrPayload>(
      QrPayloadError(QrPayloadErrorCode.invalidSignatureFormat, 'Invalid signature format'),
    );
  }

  final signingInput = '$prefix.$body';
  if (options.verifySignature != null && !options.verifySignature!(signingInput, signature)) {
    return const QrErr<ParsedQrPayload>(
      QrPayloadError(QrPayloadErrorCode.invalidSignature, 'Signature verification failed'),
    );
  }

  final decodedStr = _decodeBase64Url(body);
  if (decodedStr is QrErr<String>) {
    return QrErr<ParsedQrPayload>(decodedStr.error);
  }

  Object? jsonVal;
  try {
    jsonVal = jsonDecode((decodedStr as QrOk<String>).value);
  } catch (_) {
    return const QrErr<ParsedQrPayload>(
      QrPayloadError(QrPayloadErrorCode.invalidJson, 'Decoded payload is not valid JSON'),
    );
  }

  final parsed = _parseWireObject(jsonVal);
  if (parsed is QrErr<QrPayload>) {
    return QrErr<ParsedQrPayload>(parsed.error);
  }
  final payload = (parsed as QrOk<QrPayload>).value;

  if (options.expectedKinds != null && !options.expectedKinds!.contains(payload.kind)) {
    return QrErr<ParsedQrPayload>(
      QrPayloadError(QrPayloadErrorCode.unexpectedKind, 'Unexpected kind: ${payload.kind.wireValue}'),
    );
  }

  final nowSec = options.nowSec ?? (DateTime.now().millisecondsSinceEpoch ~/ 1000);
  final skew = options.clockSkewSec < 0 ? 0 : options.clockSkewSec;
  if (payload.nbf != null && nowSec + skew < payload.nbf!) {
    return const QrErr<ParsedQrPayload>(
      QrPayloadError(QrPayloadErrorCode.notYetValid, 'QR payload is not yet valid'),
    );
  }
  if (payload.exp != null && nowSec - skew > payload.exp!) {
    return const QrErr<ParsedQrPayload>(
      QrPayloadError(QrPayloadErrorCode.expired, 'QR payload has expired'),
    );
  }

  return QrOk<ParsedQrPayload>(
    ParsedQrPayload(
      kind: payload.kind,
      id: payload.id,
      iat: payload.iat,
      exp: payload.exp,
      nbf: payload.nbf,
      tenantId: payload.tenantId,
      meta: payload.meta,
      version: qrPayloadVersion,
      signature: signature,
      signingInput: signingInput,
    ),
  );
}
