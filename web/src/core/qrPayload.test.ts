import { describe, expect, it } from 'vitest';
import vectors from '../../../test_vectors/qr_payload_vectors.json';
import { encodeQrPayload, parseQrPayload, type QrPayloadKind } from './qrPayload';

describe('qrPayload golden test vectors', () => {
  for (const vec of vectors.valid) {
    it(`parses valid vector: ${vec.name}`, () => {
      const res = parseQrPayload(vec.raw, {
        nowSec: vec.nowSec,
        clockSkewSec: vec.clockSkewSec,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.version).toBe(vec.expected.version);
      expect(res.value.kind).toBe(vec.expected.kind);
      expect(res.value.id).toBe(vec.expected.id);
      expect(res.value.iat).toBe(vec.expected.iat);
      expect(res.value.exp).toBe(vec.expected.exp);
      expect(res.value.nbf).toBe(vec.expected.nbf);
      expect(res.value.tenantId).toBe(vec.expected.tenantId);
      expect(res.value.meta).toEqual(vec.expected.meta);
      expect(res.value.signingInput).toBe(vec.signingInput);
      expect(res.value.signature).toBe(vec.signature);
    });
  }

  for (const vec of vectors.invalid) {
    it(`rejects invalid vector: ${vec.name}`, () => {
      const res = parseQrPayload(vec.raw, {
        nowSec: vec.nowSec,
        clockSkewSec: vec.clockSkewSec,
      });
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.error.code).toBe(vec.expectedError);
    });
  }
});

describe('qrPayload encode/parse helpers', () => {
  it('round-trips a full payload and verifies signature', () => {
    const encoded = encodeQrPayload(
      {
        kind: 'ticket',
        id: 'tkt-900',
        iat: 1764140000,
        nbf: 1764140000,
        exp: 1764143600,
        tenantId: 'oak-bistro',
        meta: { vip: true, seat: 7 },
      },
      'ed25519_sig_xyz',
    );
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    const okRes = parseQrPayload(encoded.value, {
      nowSec: 1764140100,
      expectedKinds: ['ticket'],
      verifySignature: (_input, sig) => sig === 'ed25519_sig_xyz',
    });
    expect(okRes.ok).toBe(true);

    const badSig = parseQrPayload(encoded.value, {
      nowSec: 1764140100,
      verifySignature: () => false,
    });
    expect(badSig.ok).toBe(false);
    if (!badSig.ok) expect(badSig.error.code).toBe('INVALID_SIGNATURE');

    const badKind = parseQrPayload(encoded.value, {
      nowSec: 1764140100,
      expectedKinds: ['table' as QrPayloadKind],
    });
    expect(badKind.ok).toBe(false);
    if (!badKind.ok) expect(badKind.error.code).toBe('UNEXPECTED_KIND');
  });

  it('rejects invalid signature format during encode', () => {
    const res = encodeQrPayload({ kind: 'generic', id: 'g1', iat: 100 }, 'invalid sig!');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('INVALID_SIGNATURE_FORMAT');
  });
});
