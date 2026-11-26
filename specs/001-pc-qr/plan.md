# Implementation Plan: pc_qr (001-pc-qr)

## Architecture

1. **Shared Golden Vectors (`test_vectors/qr_payload_vectors.json`)**:
   Single source of truth for `pcqr1.<base64url(json)>.<sig>` parsing and validation across TypeScript and Dart.
2. **Pure Domain Core (Hexagonal Core)**:
   - `qrPayload` (`web/src/core/qrPayload.ts`, `flutter/lib/src/core/qr_payload.dart`): base64url codec, schema validator, clock-skew checker, Result union, `SignatureVerifier` driven port.
   - `rotatingScheduler` (`web/src/core/rotatingScheduler.ts`, `flutter/lib/src/core/rotating_scheduler.dart`): pure countdown/backoff calculators + `RotatingQrScheduler` state machine with injectable `TimerPort`.
3. **UI Adapters**:
   - Web (`web/src/components/`): `QrCode.tsx`, `RotatingQr.tsx`, `QrScanner.tsx` + `src/core/qrSvg.ts` helper.
   - Flutter (`flutter/lib/src/widgets/` + `ports/`): `PcQrCode`, `RotatingQr`, `QrScanView`, `QrScannerPort`.
4. **Verification**:
   - `npx tsc --noEmit && npx vitest run`
   - `flutter pub get && flutter analyze && flutter test`
   - Zero em-dash / en-dash audit across the repo.
