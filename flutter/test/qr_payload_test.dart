import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:pc_qr/pc_qr.dart';

void main() {
  final vectorFile = File('../test_vectors/qr_payload_vectors.json');
  final data = jsonDecode(vectorFile.readAsStringSync()) as Map<String, dynamic>;
  final validVectors = (data['valid'] as List).cast<Map<String, dynamic>>();
  final invalidVectors = (data['invalid'] as List).cast<Map<String, dynamic>>();

  group('qr_payload golden vectors', () {
    for (final vec in validVectors) {
      test('parses valid vector: ${vec['name']}', () {
        final res = parseQrPayload(
          vec['raw'] as String,
          options: ParseQrPayloadOptions(
            nowSec: vec['nowSec'] as int,
            clockSkewSec: vec['clockSkewSec'] as int,
          ),
        );
        expect(res, isA<QrOk<ParsedQrPayload>>());
        final parsed = (res as QrOk<ParsedQrPayload>).value;
        final expected = vec['expected'] as Map<String, dynamic>;
        expect(parsed.version, expected['version']);
        expect(parsed.kind.wireValue, expected['kind']);
        expect(parsed.id, expected['id']);
        expect(parsed.iat, expected['iat']);
        expect(parsed.exp, expected['exp']);
        expect(parsed.nbf, expected['nbf']);
        expect(parsed.tenantId, expected['tenantId']);
        expect(parsed.meta, expected['meta']);
        expect(parsed.signingInput, vec['signingInput']);
        expect(parsed.signature, vec['signature']);
      });
    }

    for (final vec in invalidVectors) {
      test('rejects invalid vector: ${vec['name']}', () {
        final res = parseQrPayload(
          vec['raw'] as String,
          options: ParseQrPayloadOptions(
            nowSec: vec['nowSec'] as int,
            clockSkewSec: vec['clockSkewSec'] as int,
          ),
        );
        expect(res, isA<QrErr<ParsedQrPayload>>());
        final err = (res as QrErr<ParsedQrPayload>).error;
        expect(err.code.code, vec['expectedError']);
      });
    }
  });

  group('encodeQrPayload & signature verification', () {
    test('round-trips and enforces verifier & expectedKinds', () {
      final encoded = encodeQrPayload(
        const QrPayload(
          kind: QrPayloadKind.invite,
          id: 'inv-55',
          iat: 1764140000,
          exp: 1764143600,
          tenantId: 'clara-julian',
          meta: {'vip': true},
        ),
        'sig_abc_123',
      );
      expect(encoded, isA<QrOk<String>>());
      final raw = (encoded as QrOk<String>).value;

      final okRes = parseQrPayload(
        raw,
        options: ParseQrPayloadOptions(
          nowSec: 1764140100,
          expectedKinds: const [QrPayloadKind.invite],
          verifySignature: (input, sig) => sig == 'sig_abc_123' && input.startsWith('pcqr1.'),
        ),
      );
      expect(okRes.isOk, isTrue);

      final badSig = parseQrPayload(
        raw,
        options: ParseQrPayloadOptions(
          nowSec: 1764140100,
          verifySignature: (_, __) => false,
        ),
      );
      expect(badSig, isA<QrErr<ParsedQrPayload>>());
      expect((badSig as QrErr<ParsedQrPayload>).error.code, QrPayloadErrorCode.invalidSignature);

      final badKind = parseQrPayload(
        raw,
        options: const ParseQrPayloadOptions(
          nowSec: 1764140100,
          expectedKinds: [QrPayloadKind.table],
        ),
      );
      expect(badKind, isA<QrErr<ParsedQrPayload>>());
      expect((badKind as QrErr<ParsedQrPayload>).error.code, QrPayloadErrorCode.unexpectedKind);
    });
  });
}
