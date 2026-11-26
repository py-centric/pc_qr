import 'dart:async';
import 'dart:math' as math;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../core/rotating_scheduler.dart';
import 'pc_qr_code.dart';

class RotatingQr extends StatefulWidget {
  const RotatingQr({
    super.key,
    required this.fetchToken,
    this.size = 220,
    this.errorCorrectionLevel = PcQrErrorCorrection.m,
    this.quietZone = 4,
    this.semanticsLabel = 'Rotating verification QR code',
    this.config = const RotatingSchedulerConfig(),
    this.timerPort = const SystemQrTimerPort(),
  });

  final RotatingTokenFetcher fetchToken;
  final double size;
  final PcQrErrorCorrection errorCorrectionLevel;
  final int quietZone;
  final String semanticsLabel;
  final RotatingSchedulerConfig config;
  final QrTimerPort timerPort;

  @override
  State<RotatingQr> createState() => _RotatingQrState();
}

class _RotatingQrState extends State<RotatingQr> with WidgetsBindingObserver {
  late final RotatingQrScheduler _scheduler;
  late RotatingSchedulerSnapshot _snapshot;
  void Function()? _unsubscribe;
  Timer? _countdownTimer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scheduler = RotatingQrScheduler(
      fetcher: () => widget.fetchToken(),
      config: widget.config,
      timerPort: widget.timerPort,
    );
    _snapshot = _scheduler.snapshot;
    _unsubscribe = _scheduler.subscribe((next) {
      if (mounted) {
        setState(() => _snapshot = next);
      }
    });
    _scheduler.start();
    _countdownTimer = Timer.periodic(const Duration(milliseconds: 500), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final visible = state == AppLifecycleState.resumed;
    _scheduler.setVisible(visible);
  }

  @override
  void dispose() {
    _countdownTimer?.cancel();
    _unsubscribe?.call();
    _scheduler.stop();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final token = _snapshot.token;
    final countdown = token != null
        ? computeCountdownState(token.expiresAtMs, token.issuedAtMs, widget.timerPort.nowMs())
        : null;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (token != null)
          PcQrCode(
            value: token.value,
            size: widget.size,
            errorCorrectionLevel: widget.errorCorrectionLevel,
            quietZone: widget.quietZone,
            semanticsLabel: widget.semanticsLabel,
          )
        else
          Container(
            width: widget.size,
            height: widget.size,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: scheme.surface,
              border: Border.all(color: scheme.outlineVariant),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Text(
              _snapshot.status == RotatingSchedulerStatus.error
                  ? 'QR unavailable'
                  : 'Loading QR...',
            ),
          ),
        const SizedBox(height: 12),
        Semantics(
          liveRegion: true,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              SizedBox(
                width: 40,
                height: 40,
                child: CustomPaint(
                  painter: _CountdownRingPainter(
                    progress: countdown?.progress ?? 0.0,
                    activeColor: scheme.primary,
                    trackColor: scheme.outlineVariant,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Text(_statusText(countdown)),
            ],
          ),
        ),
        if (_snapshot.status == RotatingSchedulerStatus.error) ...[
          const SizedBox(height: 12),
          SizedBox(
            height: 48,
            child: OutlinedButton(
              onPressed: () => unawaited(_scheduler.refreshNow()),
              child: const Text('Retry refresh'),
            ),
          ),
        ],
      ],
    );
  }

  String _statusText(CountdownState? countdown) {
    if (_snapshot.status == RotatingSchedulerStatus.paused) {
      return 'Paused while hidden';
    }
    if (countdown != null) {
      return 'Refreshes in ${countdown.remainingSeconds}s';
    }
    if (_snapshot.status == RotatingSchedulerStatus.error) {
      return _snapshot.errorMessage ?? 'Refresh error';
    }
    return 'Refreshing...';
  }
}

class _CountdownRingPainter extends CustomPainter {
  const _CountdownRingPainter({
    required this.progress,
    required this.activeColor,
    required this.trackColor,
  });

  final double progress;
  final Color activeColor;
  final Color trackColor;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (size.shortestSide / 2) - 4;
    const strokeWidth = 4.0;

    final trackPaint = Paint()
      ..color = trackColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth;
    canvas.drawCircle(center, radius, trackPaint);

    final activePaint = Paint()
      ..color = activeColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round;
    final sweep = 2 * math.pi * progress.clamp(0.0, 1.0);
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      -math.pi / 2,
      sweep,
      false,
      activePaint,
    );
  }

  @override
  bool shouldRepaint(covariant _CountdownRingPainter oldDelegate) {
    return oldDelegate.progress != progress ||
        oldDelegate.activeColor != activeColor ||
        oldDelegate.trackColor != trackColor;
  }
}
