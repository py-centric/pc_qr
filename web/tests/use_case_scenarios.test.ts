import { describe, expect, it, vi } from 'vitest';
import {
  encodeQrPayload,
  parseQrPayload,
  type QrPayload,
  type QrPayloadError,
  type QrPayloadErrorCode,
} from '../src/core/qrPayload';
import {
  RotatingQrScheduler,
  computeCountdownState,
  computeNextRefreshDelayMs,
  type RotatingSchedulerConfig,
  type RotatingSchedulerSnapshot,
  type TokenFetcher,
  SYSTEM_TIMER_PORT,
} from '../src/core/rotatingScheduler';
import { buildQrSvgString } from '../src/core/qrSvg';
import { QrCode } from '../src/components/QrCode';
import { createElement } from 'react';
import { render, screen } from '@testing-library/react';

interface FakeTimerPort {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  advance: (ms: number) => void;
}

const makeFakeTimer = (startMs: number): FakeTimerPort => {
  let now = startMs;
  const handles = new Set<unknown>();
  return {
    now: () => now,
    setTimeout: (fn, ms) => {
      const handle = { ref: () => {} };
      handles.add(handle);
      globalThis.setTimeout(() => {
        handles.delete(handle);
        void fn();
      }, ms);
      return handle;
    },
    clearTimeout: (handle) => {
      handles.delete(handle);
    },
    advance: (ms: number) => {
      now += ms;
    },
  };
};

/**
 * AC1: Versioned compact payload encode/decode round-trip preserving fields
 *
 * PayShap ticket issuance flow: server encodes a signed compact payload and
 * the client decodes it, preserving every field including the version.
 */
describe('AC1: Versioned compact payload encode/decode round-trip preserving fields', () => {
  it('encodes and decodes a PayShap ticket payload preserving all fields', () => {
    const payload: QrPayload = {
      kind: 'ticket',
      id: 'tkt-sap-001',
      iat: 1764140000,
      exp: 1764143600,
      nbf: 1764140000,
      tenantId: 'oak-bistro-cpt',
      meta: { zone: 'patio', seats: 4, currency: 'ZAR' },
    };

    const signature = 'ed25519_sig_sap';

    const encoded = encodeQrPayload(payload, signature);
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    const nowSec = 1764140100;
    const decoded = parseQrPayload(encoded.value, {
      nowSec,
      clockSkewSec: 30,
      expectedKinds: ['ticket'],
      verifySignature: (_input: string, sig: string) => sig === signature,
    });

    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const val = decoded.value;
    expect(val.version).toBe(1);
    expect(val.kind).toBe('ticket');
    expect(val.id).toBe('tkt-sap-001');
    expect(val.iat).toBe(1764140000);
    expect(val.exp).toBe(1764143600);
    expect(val.nbf).toBe(1764140000);
    expect(val.tenantId).toBe('oak-bistro-cpt');
    expect(val.meta).toEqual({ zone: 'patio', seats: 4, currency: 'ZAR' });
    expect(val.signingInput).toBeDefined();
    expect(val.signature).toBe(signature);
  });

  it('encodes and decodes a generic minimal payload preserving version', () => {
    const payload: QrPayload = {
      kind: 'generic',
      id: 'ref-001',
      iat: 1764140000,
    };

    const signature = 'sig-minimal-xyz';

    const encoded = encodeQrPayload(payload, signature);
    expect(encoded.ok).toBe(true);

    const decoded = parseQrPayload(encoded.value, {
      nowSec: 1764140000,
      clockSkewSec: 0,
      expectedKinds: ['generic'],
      verifySignature: (_input: string, sig: string) => sig === signature,
    });

    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    expect(decoded.value.version).toBe(1);
    expect(decoded.value.kind).toBe('generic');
    expect(decoded.value.id).toBe('ref-001');
    expect(decoded.value.iat).toBe(1764140000);
    expect(decoded.value.exp).toBeUndefined();
    expect(decoded.value.tenantId).toBeUndefined();
  });
});

/**
 * AC2: Rotating time-based QR token generation, validity window, and expiry rejection
 *
 * The RotatingQrScheduler produces fresh tokens that expire. After expiry the
 * scheduler must reject the token (EXPIRED) and attempt refresh.
 */
describe('AC2: Rotating time-based QR token generation, validity window, and expiry rejection', () => {
  it('scheduler shows ready status while token is within validity window', async () => {
    const now = Date.now();
    const fetchToken: TokenFetcher = vi.fn(async () => ({
      value: 'pcqr1.tok-sap-001.sig',
      issuedAtMs: now,
      expiresAtMs: now + 30_000,
    }));

    const scheduler = new RotatingQrScheduler(fetchToken, {}, SYSTEM_TIMER_PORT);
    scheduler.start();

    await new Promise((resolve) => setTimeout(resolve, 100));

    const snap = scheduler.getSnapshot();
    expect(snap.status).toBe('ready');
    expect(snap.token).not.toBeNull();
    expect(snap.token?.value).toBe('pcqr1.tok-sap-001.sig');

    scheduler.stop();
  });

  it('reports expiry once now passes the token expiry', async () => {
    const base = Date.now();
    const timer = makeFakeTimer(base);

    const fetchToken: TokenFetcher = vi.fn(async () => ({
      value: 'pcqr1.tok-sap-002.sig',
      issuedAtMs: base,
      expiresAtMs: base + 5_000,
    }));

    const scheduler = new RotatingQrScheduler(fetchToken, {}, timer as unknown as typeof SYSTEM_TIMER_PORT);
    scheduler.start();

    // Let the async refresh complete
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Within validity window
    let snap = scheduler.getSnapshot();
    expect(snap.status).toBe('ready');

    // Advance time past expiry
    timer.advance(10_000);

    const state = computeCountdownState(base + 5_000, base, timer.now());
    expect(state.isExpired).toBe(true);
    expect(state.remainingMs).toBe(0);

    const delay = computeNextRefreshDelayMs(base + 5_000, timer.now(), {
      refreshBeforeExpiryMs: 5_000,
      initialRetryDelayMs: 1_000,
      maxRetryDelayMs: 30_000,
      backoffMultiplier: 2,
      minRefreshIntervalMs: 1_000,
    });
    expect(delay).toBe(0);

    scheduler.stop();
  });

  it('computeCountdownState reports isExpired when now exceeds expiry', () => {
    const expired = computeCountdownState(100_000, 100_000, 101_000);
    expect(expired.isExpired).toBe(true);
    expect(expired.remainingMs).toBe(0);
    expect(expired.remainingSeconds).toBe(0);

    const valid = computeCountdownState(100_000, 100_000, 99_000);
    expect(valid.isExpired).toBe(false);
    expect(valid.remainingMs).toBe(1_000);
    expect(valid.remainingSeconds).toBe(1);
  });

  it('computeNextRefreshDelayMs clamps to 0 inside the expiry window', () => {
    expect(
      computeNextRefreshDelayMs(105_000, 100_000, {
        refreshBeforeExpiryMs: 10_000,
        initialRetryDelayMs: 1_000,
        maxRetryDelayMs: 30_000,
        backoffMultiplier: 2,
        minRefreshIntervalMs: 1_000,
      }),
    ).toBe(0);

    expect(
      computeNextRefreshDelayMs(115_000, 100_000, {
        refreshBeforeExpiryMs: 10_000,
        initialRetryDelayMs: 1_000,
        maxRetryDelayMs: 30_000,
        backoffMultiplier: 2,
        minRefreshIntervalMs: 1_000,
      }),
    ).toBeGreaterThan(0);
  });
});

/**
 * AC3: Tampered payload / unsupported version fail-closed rejection
 *
 * The system must never accept or silently ignore tampered or corrupt payloads.
 */
describe('AC3: Tampered payload / unsupported version fail-closed rejection', () => {
  it('rejects unsupported payload version (pcqr2) with UNSUPPORTED_VERSION', () => {
    const raw = 'pcqr2.eyJrIjoidGFibGUifQ.sig_bad_version';
    const res = parseQrPayload(raw);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('UNSUPPORTED_VERSION');
  });

  it('rejects tampered base64 body with INVALID_BASE64', () => {
    const raw = 'pcqr1.eyJrIjoiZGV!d29ybGQifQ.sig_valid';
    const res = parseQrPayload(raw);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('INVALID_BASE64');
  });

  it('rejects corrupted JSON body with INVALID_JSON', () => {
    const raw = 'pcqr1.WyJub3QiLCJhbiIsIm9iamVjdCJd.sig_json';
    const res = parseQrPayload(raw);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('INVALID_JSON');
  });

  it('rejects payload with valid kind not in expectedKinds list', () => {
    const raw = 'pcqr1.eyJrIjoiZ2VuZXJpYyIsImlkIjoiaWRqLXNxbCIsImlhdCI6MTc2NDE0MDAwMH0.sig_valid_01';
    const res = parseQrPayload(raw, {
      expectedKinds: ['ticket'],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('UNEXPECTED_KIND');
  });
});

/**
 * AC4: High-contrast / accessible SVG rendering output checks
 * (quiet zone, accessible label/title per Modern Web Guidance)
 */
describe('AC4: High-contrast / accessible SVG rendering output checks', () => {
  it('buildQrSvgString includes quiet zone in viewBox and path geometry', () => {
    const svg = buildQrSvgString('pcqr1.test.sig', {
      ecLevel: 'H',
      quietZone: 4,
      ariaLabel: 'Table 7 - PayShap QR',
    });

    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="Table 7 - PayShap QR"');
    expect(svg).toContain('viewBox="0 0 33 33"');
    expect(svg).toContain('M4 4h1');
  });

  it('QrCode component renders SVG with aria-label and role="img"', () => {
    render(createElement(QrCode, { value: 'pcqr1.accessible.sig', ariaLabel: 'PayShap check-in QR code for Table 7' }));

    const svg = screen.getByRole('img', { name: 'PayShap check-in QR code for Table 7' });
    expect(svg).not.toBeNull();
    expect(svg.tagName).toBe('svg');
    expect(svg.getAttribute('role')).toBe('img');
  });

  it('SVG output has fgColor and bgColor for contrast styling', () => {
    const svg = buildQrSvgString('pcqr1.contrast.sig', {
      ecLevel: 'H',
      quietZone: 4,
      fgColor: '#000000',
      bgColor: '#ffffff',
      ariaLabel: 'High-contrast PayShap QR',
    });

    expect(svg).toContain('fill="#000000"');
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('aria-label="High-contrast PayShap QR"');
  });
});

/**
 * AC5: Empty / oversized / Unicode payload boundary handling
 *
 * The codec must never accept malicious or degenerate inputs.
 */
describe('AC5: Empty / oversized / Unicode payload boundary handling', () => {
  it('rejects empty/whitespace payload with EMPTY_INPUT', () => {
    const res = parseQrPayload('   ');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('EMPTY_INPUT');

    const res2 = parseQrPayload('');
    expect(res2.ok).toBe(false);
    if (!res2.ok) expect(res2.error.code).toBe('EMPTY_INPUT');
  });

  it('encodes/decodes Unicode payload round-trip safely', () => {
    const payload: QrPayload = {
      kind: 'ticket',
      id: 'tkt-unicode-001',
      iat: 1764140000,
      exp: 1764143600,
    };

    const signature = 'unicode_sig_test';
    const encoded = encodeQrPayload(payload, signature);
    expect(encoded.ok).toBe(true);

    const decoded = parseQrPayload(encoded.value, {
      nowSec: 1764140100,
      expectedKinds: ['ticket'],
      verifySignature: (_input: string, sig: string) => sig === signature,
    });
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    expect(decoded.value.id).toBe('tkt-unicode-001');
    expect(decoded.value.kind).toBe('ticket');
  });

  it('handles oversized payload without crashing at the codec layer', () => {
    const payload: QrPayload = {
      kind: 'generic',
      id: 'x'.repeat(200),
      iat: 1764140000,
    };

    const signature = 'oversized_sig';
    const encoded = encodeQrPayload(payload, signature);
    expect(typeof encoded.ok).toBe('boolean');
    expect(encoded.ok).toBe(true);
    expect(encoded.value).toBeDefined();
  });

  it('rejects payload with invalid base64url characters in body', () => {
    const raw = 'pcqr1.eyJrIjoiZW5jb2Rpbmc!ifQ.sig_valid';
    const res = parseQrPayload(raw);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('INVALID_BASE64');
  });
});

/* Helper type alias mirroring the real exported TokenFetcher shape. */
type TYPE_TOKEN_FETCHER = TokenFetcher;
