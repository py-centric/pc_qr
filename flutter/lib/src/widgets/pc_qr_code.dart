// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:qr/qr.dart';

enum PcQrErrorCorrection {
  l(QrErrorCorrectLevel.L),
  m(QrErrorCorrectLevel.M),
  q(QrErrorCorrectLevel.Q),
  h(QrErrorCorrectLevel.H);

  const PcQrErrorCorrection(this.level);
  final int level;
}

class PcQrCode extends StatelessWidget {
  const PcQrCode({
    super.key,
    required this.value,
    this.size = 240,
    this.errorCorrectionLevel = PcQrErrorCorrection.m,
    this.quietZone = 4,
    this.semanticsLabel = 'QR Code',
    this.foregroundColor,
    this.backgroundColor,
  });

  final String value;
  final double size;
  final PcQrErrorCorrection errorCorrectionLevel;
  final int quietZone;
  final String semanticsLabel;
  final Color? foregroundColor;
  final Color? backgroundColor;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final fg = foregroundColor ?? scheme.onSurface;
    final bg = backgroundColor ?? scheme.surface;

    final qrCode = QrCode.fromData(
      data: value.isEmpty ? ' ' : value,
      errorCorrectLevel: errorCorrectionLevel.level,
    );
    final qrImage = QrImage(qrCode);

    return Semantics(
      image: true,
      label: semanticsLabel,
      child: SizedBox(
        width: size,
        height: size,
        child: CustomPaint(
          painter: _PcQrPainter(
            qrImage: qrImage,
            quietZone: quietZone < 0 ? 0 : quietZone,
            foregroundColor: fg,
            backgroundColor: bg,
          ),
        ),
      ),
    );
  }
}

class _PcQrPainter extends CustomPainter {
  const _PcQrPainter({
    required this.qrImage,
    required this.quietZone,
    required this.foregroundColor,
    required this.backgroundColor,
  });

  final QrImage qrImage;
  final int quietZone;
  final Color foregroundColor;
  final Color backgroundColor;

  @override
  void paint(Canvas canvas, Size size) {
    final bgPaint = Paint()..color = backgroundColor;
    canvas.drawRect(Offset.zero & size, bgPaint);

    final moduleCount = qrImage.moduleCount;
    final totalUnits = moduleCount + quietZone * 2;
    final unitSize = size.shortestSide / totalUnits;
    final fgPaint = Paint()..color = foregroundColor;

    for (var row = 0; row < moduleCount; row++) {
      for (var col = 0; col < moduleCount; col++) {
        if (qrImage.isDark(row, col)) {
          final rect = Rect.fromLTWH(
            (col + quietZone) * unitSize,
            (row + quietZone) * unitSize,
            unitSize,
            unitSize,
          );
          canvas.drawRect(rect, fgPaint);
        }
      }
    }
  }

  @override
  bool shouldRepaint(covariant _PcQrPainter oldDelegate) {
    return oldDelegate.qrImage != qrImage ||
        oldDelegate.quietZone != quietZone ||
        oldDelegate.foregroundColor != foregroundColor ||
        oldDelegate.backgroundColor != backgroundColor;
  }
}
