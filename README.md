# pc_qr -- PyCentric Shared QR Library (Layer 1)

Dual-platform QR code generation, versioned compact payload encoding/decoding, rotating time-bounded QR scheduling, and camera/manual scanning for Web (React 19 + TypeScript) and Flutter (Dart 3.5+).

## Packages

| Package | Path | Stack | License |
|---|---|---|---|
| `@pycentric/qr` | `web/` | React 19, TypeScript (strict), `qrcode` (MIT) | `AGPL-3.0-or-later OR LicenseRef-PyCentric-Commercial` |
| `pc_qr` | `flutter/` | Dart 3.5+, Flutter, `qr` (BSD-3-Clause) | `AGPL-3.0-or-later OR LicenseRef-PyCentric-Commercial` |
| Shared test vectors | `test_vectors/` | JSON golden vectors (`qr_payload_vectors.json`) | `AGPL-3.0-or-later OR LicenseRef-PyCentric-Commercial` |

## Payload Format

Compact versioned token:

```text
pcqr1.<base64url(json)>.<sig>
```

- Typed kinds: `table`, `invite`, `ticket`, `checkin`, `generic`.
- Timestamps: `iat` (required, integer Unix seconds), optional `exp` and `nbf`.
- `parseQrPayload` returns an explicit Result union and never throws.
- Clock skew tolerance defaults to 30 seconds (`clockSkewSec`).
- Signature verification is injected via a caller-supplied `verifySignature` port (for HMAC, Ed25519, or `pc_zkp_trust` proofs).

## Quick Start (Web)

```tsx
import { QrCode, RotatingQr, QrScanner, encodeQrPayload, parseQrPayload } from '@pycentric/qr';

const encoded = encodeQrPayload(
  { kind: 'table', id: 'tbl-12', iat: Math.floor(Date.now() / 1000), tenantId: 'oak-bistro' },
  'server_sig_base64url',
);

if (encoded.ok) {
  const parsed = parseQrPayload(encoded.value);
  console.log(parsed);
}

export function TableBadge({ token }: { token: string }) {
  return <QrCode value={token} ecLevel="M" ariaLabel="Table 12 ordering QR code" showDownloadButton />;
}
```

## Quick Start (Flutter)

```dart
import 'package:flutter/material.dart';
import 'package:pc_qr/pc_qr.dart';

class TableBadge extends StatelessWidget {
  const TableBadge({super.key, required this.token});
  final String token;

  @override
  Widget build(BuildContext context) {
    return PcQrCode(
      value: token,
      errorCorrectionLevel: PcQrErrorCorrection.m,
      semanticsLabel: 'Table 12 ordering QR code',
    );
  }
}
```

## Commands

```bash
task install      # npm install + flutter pub get
task lint         # tsc --noEmit + flutter analyze
task test:fast    # vitest run + flutter test
task audit        # zero em-dash + zero @google/genai checks
task ci           # audit + lint + test
```

## License

Dual-licensed under `AGPL-3.0-or-later OR LicenseRef-PyCentric-Commercial`. See [LICENSE](./LICENSE).
