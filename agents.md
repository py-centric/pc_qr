# agents.md -- pc_qr Governance

## Repository Identity

- **Name**: `pc_qr`
- **Layer**: Layer 1 (`layer1_core_platform`)
- **Kind**: Shared dual-platform SDK (`@pycentric/qr` web + `pc_qr` Flutter)
- **License**: `AGPL-3.0-or-later OR LicenseRef-PyCentric-Commercial`
- **Platform Spec**: `pycentric_platform_docs/docs/subsystems/layer1_core_platform/pc_qr.md` (`PYC-SPEC-L1-QR-01`)

## Constitutional Invariants

- `[INV-NO-EM-DASH]`: Zero Unicode em-dash (U+2014) or en-dash (U+2013) in any source, spec, or config file.
- `[INV-NO-RAW-COLOR]`: No raw hex or RGB color literals in web or Flutter UI components. Web uses CSS custom properties (`var(--pc-*)`); Flutter uses `Theme.of(context).colorScheme`.
- `[INV-NO-AI-SDK]`: Zero AI/LLM SDK imports (`@google/genai`, OpenAI, Anthropic) or API keys in shared library code.
- `[INV-OSI-PERMISSIVE]`: Third-party dependencies must be OSI-permissive (MIT, BSD, Apache-2.0, ISC).
- `[INV-MODULE-SIZE]`: Keep every source file at 400 lines or fewer and cyclomatic complexity at 10 or below per function.
- `[INV-CROSS-PARITY]`: `web/src/core/` and `flutter/lib/src/core/` must both pass `test_vectors/qr_payload_vectors.json` with identical semantics.
- `[INV-A11Y-WCAG-AA]`: WCAG 2.2 AA minimum, 44px touch targets, visible focus, ARIA/Semantics roles, `prefers-reduced-motion` / `MediaQuery.disableAnimationsOf`.
- `[INV-NO-THROW-PARSE]`: `parseQrPayload` and `encodeQrPayload` never throw; they always return an explicit Result type.

## Canonical Commands

- `task install` -- install npm and Flutter dependencies
- `task lint` -- `cd web && npx tsc --noEmit` and `cd flutter && flutter analyze`
- `task test:fast` -- `cd web && npx vitest run` and `cd flutter && flutter test`
- `task audit` -- check zero em-dash and zero forbidden SDK imports
- `task ci` -- full verification gate

## File Ownership

- `test_vectors/` -- cross-language golden payload vectors
- `web/` -- `@pycentric/qr` React 19 + TypeScript package
- `flutter/` -- `pc_qr` Dart/Flutter package
- `specs/001-pc-qr/` -- Speckit specification, plan, and tasks
