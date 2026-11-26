import QRCode from 'qrcode';

export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

export interface QrMatrix {
  size: number;
  modules: boolean[][];
}

export interface QrSvgOptions {
  ecLevel?: QrErrorCorrectionLevel;
  quietZone?: number;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  ariaLabel?: string;
}

export function createQrMatrix(
  value: string,
  ecLevel: QrErrorCorrectionLevel = 'M',
): QrMatrix {
  const safeValue = value.length > 0 ? value : ' ';
  const qr = QRCode.create(safeValue, { errorCorrectionLevel: ecLevel });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const modules: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      row.push(Boolean(data[r * size + c]));
    }
    modules.push(row);
  }
  return { size, modules };
}

function escapeXmlAttr(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildQrSvgPath(matrix: QrMatrix, quietZone: number): string {
  const parts: string[] = [];
  for (let r = 0; r < matrix.size; r++) {
    const row = matrix.modules[r];
    if (!row) continue;
    for (let c = 0; c < matrix.size; c++) {
      if (row[c]) {
        parts.push(`M${c + quietZone} ${r + quietZone}h1v1h-1z`);
      }
    }
  }
  return parts.join('');
}

export function buildQrSvgString(value: string, options: QrSvgOptions = {}): string {
  const ecLevel = options.ecLevel ?? 'M';
  const quietZone = Math.max(0, Math.floor(options.quietZone ?? 4));
  const pixelSize = Math.max(64, Math.floor(options.size ?? 240));
  const fgColor = options.fgColor ?? 'var(--pc-text-primary, currentColor)';
  const bgColor = options.bgColor ?? 'var(--pc-bg-surface, transparent)';
  const ariaLabel = escapeXmlAttr(options.ariaLabel ?? 'QR Code');

  const matrix = createQrMatrix(value, ecLevel);
  const totalUnits = matrix.size + quietZone * 2;
  const pathData = buildQrSvgPath(matrix, quietZone);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalUnits} ${totalUnits}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="${ariaLabel}" shape-rendering="crispEdges">`,
    `<rect width="${totalUnits}" height="${totalUnits}" fill="${escapeXmlAttr(bgColor)}" />`,
    `<path d="${pathData}" fill="${escapeXmlAttr(fgColor)}" />`,
    `</svg>`,
  ].join('');
}

export function downloadQrSvg(svgMarkup: string, filename = 'qr-code.svg'): void {
  const safeName = filename.endsWith('.svg') ? filename : `${filename}.svg`;
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
