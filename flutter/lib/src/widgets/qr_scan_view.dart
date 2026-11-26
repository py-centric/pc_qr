import 'dart:async';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../core/qr_payload.dart';
import '../ports/qr_scanner_port.dart';

class QrScanView extends StatefulWidget {
  const QrScanView({
    super.key,
    required this.scannerPort,
    required this.onScan,
    this.parsePayload = true,
    this.parseOptions = const ParseQrPayloadOptions(),
    this.manualLabel = 'Enter QR code manually',
    this.cameraPreview,
  });

  final QrScannerPort scannerPort;
  final void Function(String rawValue, QrResult<ParsedQrPayload>? parsed) onScan;
  final bool parsePayload;
  final ParseQrPayloadOptions parseOptions;
  final String manualLabel;
  final Widget? cameraPreview;

  @override
  State<QrScanView> createState() => _QrScanViewState();
}

class _QrScanViewState extends State<QrScanView> {
  final TextEditingController _manualController = TextEditingController();
  StreamSubscription<String>? _subscription;
  QrCameraPermission _permission = QrCameraPermission.idle;
  bool _scanning = false;

  @override
  void initState() {
    super.initState();
    _subscription = widget.scannerPort.scans.listen(_handleRawScan);
  }

  @override
  void dispose() {
    unawaited(_subscription?.cancel());
    _manualController.dispose();
    super.dispose();
  }

  void _handleRawScan(String raw) {
    final cleaned = raw.trim();
    if (cleaned.isEmpty) return;
    final parsed = widget.parsePayload
        ? parseQrPayload(cleaned, options: widget.parseOptions)
        : null;
    widget.onScan(cleaned, parsed);
  }

  Future<void> _startScan() async {
    setState(() => _permission = QrCameraPermission.requesting);
    try {
      final result = await widget.scannerPort.requestPermission();
      if (!mounted) return;
      setState(() => _permission = result);
      if (result == QrCameraPermission.granted) {
        await widget.scannerPort.start();
        if (mounted) setState(() => _scanning = true);
      }
    } catch (_) {
      if (mounted) {
        setState(() => _permission = QrCameraPermission.error);
      }
    }
  }

  Future<void> _stopScan() async {
    await widget.scannerPort.stop();
    if (mounted) {
      setState(() {
        _scanning = false;
        _permission = QrCameraPermission.idle;
      });
    }
  }

  void _submitManual() {
    final text = _manualController.text.trim();
    if (text.isEmpty) return;
    _handleRawScan(text);
    _manualController.clear();
  }

  String _statusLabel() {
    return switch (_permission) {
      QrCameraPermission.idle => 'Camera idle',
      QrCameraPermission.requesting => 'Requesting camera permission...',
      QrCameraPermission.granted => _scanning ? 'Camera active' : 'Camera ready',
      QrCameraPermission.denied => 'Camera permission denied. Use manual entry.',
      QrCameraPermission.unsupported => 'Camera scanning unsupported. Use manual entry.',
      QrCameraPermission.error => 'Camera error. Use manual entry.',
    };
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: scheme.surface,
        border: Border.all(color: scheme.outlineVariant),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              SizedBox(
                height: 48,
                child: FilledButton(
                  onPressed: _scanning ? _stopScan : _startScan,
                  child: Text(_scanning ? 'Stop camera' : 'Start camera scan'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Semantics(
                  liveRegion: true,
                  child: Text(_statusLabel()),
                ),
              ),
            ],
          ),
          if (_scanning && widget.cameraPreview != null) ...[
            const SizedBox(height: 12),
            widget.cameraPreview!,
          ],
          const SizedBox(height: 12),
          TextField(
            controller: _manualController,
            decoration: InputDecoration(
              labelText: widget.manualLabel,
              hintText: 'pcqr1....',
              border: const OutlineInputBorder(),
            ),
            onSubmitted: (_) => _submitManual(),
          ),
          const SizedBox(height: 8),
          SizedBox(
            height: 48,
            child: OutlinedButton(
              onPressed: _submitManual,
              child: const Text('Submit code'),
            ),
          ),
        ],
      ),
    );
  }
}
