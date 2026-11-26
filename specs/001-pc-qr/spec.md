# Speckit Specification: pc_qr (001-pc-qr)

- **Feature ID**: `001-pc-qr`
- **Subsystem Spec**: `pycentric_platform_docs/docs/subsystems/layer1_core_platform/pc_qr.md` (`PYC-SPEC-L1-QR-01`)
- **Layer**: Layer 1 (`layer1_core_platform`)
- **Status**: ACTIVE

## User Stories

1. **US-01 (Table & Invite QR Rendering)**: As a product developer (e.g., `oak_bistro`, `pc_events_rsvp`), I want to render an accessible, theme-tokenized SVG/Canvas QR code with configurable error correction and quiet zone so guests can scan reliably on any device.
2. **US-02 (Versioned Compact Payload Codec)**: As a backend/client integrator, I want a deterministic `pcqr1.<base64url(json)>.<sig>` codec in both TypeScript and Dart that validates kind, timestamps, and clock skew without throwing exceptions.
3. **US-03 (Rotating Anti-Forgery QR)**: As an event organizer or security engineer integrating `pc_zkp_trust`, I want a `RotatingQr` component with a visual countdown ring that refreshes before expiry, retries with exponential backoff, and pauses when the tab/app is backgrounded.
4. **US-04 (Accessible QR Scanner with Manual Fallback)**: As a venue staff member checking in guests or scanning tables, I want a camera scanner behind a clean port with explicit permission states and a keyboard-accessible manual code input fallback.

## Acceptance Criteria

- **AC1**: `test_vectors/qr_payload_vectors.json` contains valid vectors for all 5 kinds (`table`, `invite`, `ticket`, `checkin`, `generic`) plus expiry/nbf clock-skew and malformed error vectors; both TS and Dart test suites pass 100% of vectors.
- **AC2**: `parseQrPayload` never throws on arbitrary input and returns explicit typed `Result` errors (`EMPTY_INPUT`, `INVALID_FORMAT`, `UNSUPPORTED_VERSION`, `INVALID_BASE64`, `INVALID_JSON`, `INVALID_KIND`, `MISSING_ID`, `INVALID_TIMESTAMPS`, `INVALID_METADATA`, `INVALID_SIGNATURE_FORMAT`, `INVALID_SIGNATURE`, `EXPIRED`, `NOT_YET_VALID`, `UNEXPECTED_KIND`).
- **AC3**: `RotatingQrScheduler` refreshes `refreshBeforeExpiryMs` prior to expiry, backs off exponentially on failure up to `maxRetryDelayMs`, and pauses/resumes cleanly on visibility transitions.
- **AC4**: Web `QrCode` renders SVG with `role="img"`, `aria-label`, configurable EC level (`L`/`M`/`Q`/`H`), quiet zone, token-based colors, and an SVG download helper.
- **AC5**: Web `QrScanner` supports `BarcodeDetector` progressive enhancement, explicit camera permission states, and an accessible manual code submission form.
- **AC6**: Flutter `PcQrCode`, `RotatingQr`, and `QrScanView` (behind `QrScannerPort`) pass `flutter analyze` with zero issues and `flutter test` with zero failures.

## Constitutional Invariants

- `[INV-NO-EM-DASH]` Zero U+2014 / U+2013 across all files.
- `[INV-NO-RAW-COLOR]` Token-only colors in Web (`var(--pc-*)`) and Flutter (`Theme.of(context).colorScheme`).
- `[INV-NO-AI-SDK]` Zero LLM/AI SDK imports.
- `[INV-OSI-PERMISSIVE]` Only MIT/BSD/Apache-2.0/ISC dependencies (`qrcode` MIT, `qr` BSD-3-Clause).
- `[INV-NO-THROW-PARSE]` Explicit Result return types for all encode/decode operations.

## Out of Scope

- Server-side cryptographic key management or HMAC/Ed25519 signing (handled by `pc_auth_lib` / `pc_zkp_trust` and injected via `SignatureVerifier` port).
- Native camera plugin bundling (`mobile_scanner` / `camera` adapters live in consumer apps implementing `QrScannerPort`).
- Consolidating `pc_media_export_web/src/qrSvg.ts` (tracked in `OP-QR-01`).

## Tea E2E Verification Sketch

```yaml
# specs/001-pc-qr/pc_qr.tea (sketch for consumer integration)
name: pc_qr_roundtrip_contract
steps:
  - name: verify_web_tsc_and_vitest
    run: "cd web && npx tsc --noEmit && npx vitest run"
    expect_exit: 0
  - name: verify_flutter_analyze_and_test
    run: "cd flutter && flutter analyze && flutter test"
    expect_exit: 0
```
