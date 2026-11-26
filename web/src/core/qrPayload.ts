export const QR_PAYLOAD_VERSION = 1 as const;
export const QR_PAYLOAD_PREFIX = 'pcqr1' as const;
export const DEFAULT_CLOCK_SKEW_SEC = 30;

export const QR_PAYLOAD_KINDS = [
  'table',
  'invite',
  'ticket',
  'checkin',
  'generic',
] as const;

export type QrPayloadKind = (typeof QR_PAYLOAD_KINDS)[number];
export type QrMetaPrimitive = string | number | boolean;
export type QrMetaMap = Record<string, QrMetaPrimitive>;

export interface QrPayload {
  kind: QrPayloadKind;
  id: string;
  iat: number;
  exp?: number;
  nbf?: number;
  tenantId?: string;
  meta?: QrMetaMap;
}

export interface ParsedQrPayload extends QrPayload {
  version: typeof QR_PAYLOAD_VERSION;
  signature: string;
  signingInput: string;
}

export type QrPayloadErrorCode =
  | 'EMPTY_INPUT'
  | 'INVALID_FORMAT'
  | 'UNSUPPORTED_VERSION'
  | 'INVALID_BASE64'
  | 'INVALID_JSON'
  | 'INVALID_KIND'
  | 'MISSING_ID'
  | 'INVALID_TIMESTAMPS'
  | 'INVALID_METADATA'
  | 'INVALID_SIGNATURE_FORMAT'
  | 'INVALID_SIGNATURE'
  | 'EXPIRED'
  | 'NOT_YET_VALID'
  | 'UNEXPECTED_KIND';

export interface QrPayloadError {
  code: QrPayloadErrorCode;
  message: string;
}

export type QrResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: QrPayloadError };

export type SignatureVerifier = (signingInput: string, signature: string) => boolean;

export interface ParseQrPayloadOptions {
  nowSec?: number;
  clockSkewSec?: number;
  expectedKinds?: readonly QrPayloadKind[];
  verifySignature?: SignatureVerifier;
}

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const SIG_RE = /^[A-Za-z0-9_-]{1,256}$/;

function ok<T>(value: T): QrResult<T> {
  return { ok: true, value };
}

function err<T>(code: QrPayloadErrorCode, message: string): QrResult<T> {
  return { ok: false, error: { code, message } };
}

function isValidKind(value: unknown): value is QrPayloadKind {
  return typeof value === 'string' && (QR_PAYLOAD_KINDS as readonly string[]).includes(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPlainMetaMap(value: unknown): value is QrMetaMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  for (const val of Object.values(value as Record<string, unknown>)) {
    const t = typeof val;
    if (t !== 'string' && t !== 'boolean' && !(t === 'number' && Number.isFinite(val))) {
      return false;
    }
  }
  return true;
}

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(input: string): QrResult<string> {
  if (!input || !BASE64URL_RE.test(input)) {
    return err('INVALID_BASE64', 'Payload body is not valid base64url');
  }
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  try {
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return ok(decoded);
  } catch {
    return err('INVALID_BASE64', 'Failed to decode base64url UTF-8 body');
  }
}

function validatePayloadFields(payload: QrPayload): QrPayloadError | null {
  if (!isValidKind(payload.kind)) {
    return { code: 'INVALID_KIND', message: `Unsupported kind: ${String(payload.kind)}` };
  }
  if (typeof payload.id !== 'string' || payload.id.trim().length === 0) {
    return { code: 'MISSING_ID', message: 'Payload id must be a non-empty string' };
  }
  if (!isNonNegativeInt(payload.iat)) {
    return { code: 'INVALID_TIMESTAMPS', message: 'iat must be a non-negative integer' };
  }
  if (payload.exp !== undefined && (!isNonNegativeInt(payload.exp) || payload.exp < payload.iat)) {
    return { code: 'INVALID_TIMESTAMPS', message: 'exp must be an integer >= iat' };
  }
  if (payload.nbf !== undefined && !isNonNegativeInt(payload.nbf)) {
    return { code: 'INVALID_TIMESTAMPS', message: 'nbf must be a non-negative integer' };
  }
  if (payload.meta !== undefined && !isPlainMetaMap(payload.meta)) {
    return { code: 'INVALID_METADATA', message: 'meta must contain only primitive values' };
  }
  return null;
}

export function encodeQrPayload(payload: QrPayload, signature: string): QrResult<string> {
  const fieldErr = validatePayloadFields(payload);
  if (fieldErr) {
    return { ok: false, error: fieldErr };
  }
  if (!SIG_RE.test(signature)) {
    return err('INVALID_SIGNATURE_FORMAT', 'Signature must be 1..256 base64url characters');
  }
  const wire: Record<string, unknown> = {
    k: payload.kind,
    id: payload.id.trim(),
    iat: payload.iat,
  };
  if (payload.nbf !== undefined) wire.nbf = payload.nbf;
  if (payload.exp !== undefined) wire.exp = payload.exp;
  if (payload.tenantId !== undefined && payload.tenantId.length > 0) wire.t = payload.tenantId;
  if (payload.meta !== undefined) wire.m = payload.meta;

  const encodedBody = encodeBase64Url(JSON.stringify(wire));
  return ok(`${QR_PAYLOAD_PREFIX}.${encodedBody}.${signature}`);
}

function parseWireObject(rawObj: unknown): QrResult<QrPayload> {
  if (typeof rawObj !== 'object' || rawObj === null || Array.isArray(rawObj)) {
    return err('INVALID_JSON', 'Decoded payload must be a JSON object');
  }
  const rec = rawObj as Record<string, unknown>;
  const candidate: QrPayload = {
    kind: rec.k as QrPayloadKind,
    id: typeof rec.id === 'string' ? rec.id.trim() : '',
    iat: rec.iat as number,
    ...(rec.exp !== undefined ? { exp: rec.exp as number } : {}),
    ...(rec.nbf !== undefined ? { nbf: rec.nbf as number } : {}),
    ...(typeof rec.t === 'string' && rec.t.length > 0 ? { tenantId: rec.t } : {}),
    ...(rec.m !== undefined ? { meta: rec.m as QrMetaMap } : {}),
  };
  const fieldErr = validatePayloadFields(candidate);
  if (fieldErr) {
    return { ok: false, error: fieldErr };
  }
  return ok(candidate);
}

function checkTemporalBounds(
  payload: QrPayload,
  nowSec: number,
  clockSkewSec: number,
): QrPayloadError | null {
  if (payload.nbf !== undefined && nowSec + clockSkewSec < payload.nbf) {
    return { code: 'NOT_YET_VALID', message: 'QR payload is not yet valid (nbf)' };
  }
  if (payload.exp !== undefined && nowSec - clockSkewSec > payload.exp) {
    return { code: 'EXPIRED', message: 'QR payload has expired (exp)' };
  }
  return null;
}

export function parseQrPayload(
  raw: string,
  options: ParseQrPayloadOptions = {},
): QrResult<ParsedQrPayload> {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed.length === 0) {
    return err('EMPTY_INPUT', 'QR payload input is empty');
  }
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return err('INVALID_FORMAT', 'QR payload must have 3 dot-separated segments');
  }
  const [prefix, encodedBody, signature] = parts as [string, string, string];
  if (prefix !== QR_PAYLOAD_PREFIX) {
    return err('UNSUPPORTED_VERSION', `Unsupported QR payload prefix: ${prefix}`);
  }
  if (!SIG_RE.test(signature)) {
    return err('INVALID_SIGNATURE_FORMAT', 'Invalid signature segment format');
  }

  const signingInput = `${prefix}.${encodedBody}`;
  if (options.verifySignature && !options.verifySignature(signingInput, signature)) {
    return err('INVALID_SIGNATURE', 'Signature verification failed');
  }

  const decoded = decodeBase64Url(encodedBody);
  if (!decoded.ok) return decoded;

  let jsonVal: unknown;
  try {
    jsonVal = JSON.parse(decoded.value);
  } catch {
    return err('INVALID_JSON', 'Decoded payload is not valid JSON');
  }

  const parsed = parseWireObject(jsonVal);
  if (!parsed.ok) return parsed;

  if (options.expectedKinds && !options.expectedKinds.includes(parsed.value.kind)) {
    return err('UNEXPECTED_KIND', `Kind ${parsed.value.kind} is not allowed`);
  }

  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const clockSkewSec = Math.max(0, options.clockSkewSec ?? DEFAULT_CLOCK_SKEW_SEC);
  const timeErr = checkTemporalBounds(parsed.value, nowSec, clockSkewSec);
  if (timeErr) {
    return { ok: false, error: timeErr };
  }

  return ok({
    ...parsed.value,
    version: QR_PAYLOAD_VERSION,
    signature,
    signingInput,
  });
}
