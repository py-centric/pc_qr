import React, { useMemo } from 'react';
import {
  buildQrSvgPath,
  buildQrSvgString,
  createQrMatrix,
  downloadQrSvg,
  type QrErrorCorrectionLevel,
} from '../core/qrSvg';

export interface QrCodeProps {
  value: string;
  size?: number;
  ecLevel?: QrErrorCorrectionLevel;
  quietZone?: number;
  fgColor?: string;
  bgColor?: string;
  ariaLabel?: string;
  className?: string;
  showDownloadButton?: boolean;
  downloadFilename?: string;
  downloadLabel?: string;
  onDownload?: (svgMarkup: string) => void;
}

export const QrCode: React.FC<QrCodeProps> = ({
  value,
  size = 240,
  ecLevel = 'M',
  quietZone = 4,
  fgColor = 'var(--pc-text-primary, currentColor)',
  bgColor = 'var(--pc-bg-surface, transparent)',
  ariaLabel = 'QR Code',
  className,
  showDownloadButton = false,
  downloadFilename = 'qr-code.svg',
  downloadLabel = 'Download SVG',
  onDownload,
}) => {
  const safeQuiet = Math.max(0, Math.floor(quietZone));
  const { totalUnits, pathData } = useMemo(() => {
    const matrix = createQrMatrix(value, ecLevel);
    return {
      totalUnits: matrix.size + safeQuiet * 2,
      pathData: buildQrSvgPath(matrix, safeQuiet),
    };
  }, [value, ecLevel, safeQuiet]);

  const handleDownload = () => {
    const markup = buildQrSvgString(value, {
      ecLevel,
      quietZone: safeQuiet,
      size,
      fgColor,
      bgColor,
      ariaLabel,
    });
    if (onDownload) {
      onDownload(markup);
    } else {
      downloadQrSvg(markup, downloadFilename);
    }
  };

  return (
    <div
      className={className}
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '12px',
        padding: '12px',
        borderRadius: 'var(--m3e-shape-md, 12px)',
        backgroundColor: bgColor,
        border: '1px solid var(--pc-border, currentColor)',
      }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${totalUnits} ${totalUnits}`}
        width={size}
        height={size}
        role="img"
        aria-label={ariaLabel}
        shapeRendering="crispEdges"
      >
        <rect width={totalUnits} height={totalUnits} fill={bgColor} />
        <path d={pathData} fill={fgColor} />
      </svg>
      {showDownloadButton ? (
        <button
          type="button"
          onClick={handleDownload}
          style={{
            minHeight: '44px',
            padding: '0 16px',
            borderRadius: 'var(--m3e-shape-sm, 8px)',
            border: '1px solid var(--pc-border, currentColor)',
            backgroundColor: 'var(--pc-bg-surface, transparent)',
            color: 'var(--pc-text-primary, currentColor)',
            cursor: 'pointer',
          }}
        >
          {downloadLabel}
        </button>
      ) : null}
    </div>
  );
};
