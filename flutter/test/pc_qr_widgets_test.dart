import 'dart:async';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pc_qr/pc_qr.dart';

class _FakeScannerPort implements QrScannerPort {
  _FakeScannerPort({this.permissionResult = QrCameraPermission.granted});

  final QrCameraPermission permissionResult;
  final StreamController<String> _controller = StreamController<String>.broadcast();
  bool started = false;

  @override
  Stream<String> get scans => _controller.stream;

  @override
  Future<QrCameraPermission> requestPermission() async => permissionResult;

  @override
  Future<void> start() async {
    started = true;
  }

  @override
  Future<void> stop() async {
    started = false;
  }

  void emitScan(String value) => _controller.add(value);

  @override
  void dispose() {
    unawaited(_controller.close());
  }
}

void main() {
  testWidgets('PcQrCode renders with semantics label', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: PcQrCode(
            value: 'pcqr1.demo.sig',
            semanticsLabel: 'Table 4 QR',
          ),
        ),
      ),
    );

    expect(find.bySemanticsLabel('Table 4 QR'), findsOneWidget);
  });

  testWidgets('RotatingQr fetches token and displays countdown', (tester) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RotatingQr(
            semanticsLabel: 'Rotating ticket QR',
            fetchToken: () async => RotatingToken(
              value: 'pcqr1.live.sig',
              issuedAtMs: now,
              expiresAtMs: now + 30000,
            ),
          ),
        ),
      ),
    );

    await tester.pump();
    expect(find.bySemanticsLabel('Rotating ticket QR'), findsOneWidget);
    expect(find.textContaining('Refreshes in'), findsOneWidget);
  });

  testWidgets('QrScanView handles camera stream, permission denied, and manual fallback', (
    tester,
  ) async {
    final encoded = encodeQrPayload(
      QrPayload(
        kind: QrPayloadKind.table,
        id: 'tbl-9',
        iat: DateTime.now().millisecondsSinceEpoch ~/ 1000,
      ),
      'sig_flutter_1',
    );
    final rawToken = (encoded as QrOk<String>).value;

    final port = _FakeScannerPort(permissionResult: QrCameraPermission.denied);
    String? lastRaw;
    QrResult<ParsedQrPayload>? lastParsed;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: QrScanView(
            scannerPort: port,
            onScan: (raw, parsed) {
              lastRaw = raw;
              lastParsed = parsed;
            },
          ),
        ),
      ),
    );

    await tester.tap(find.text('Start camera scan'));
    await tester.pumpAndSettle();
    expect(find.text('Camera permission denied. Use manual entry.'), findsOneWidget);

    await tester.enterText(find.byType(TextField), rawToken);
    await tester.tap(find.text('Submit code'));
    await tester.pump();

    expect(lastRaw, rawToken);
    expect(lastParsed?.isOk, isTrue);

    port.dispose();
  });
}
