import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QrCode } from './QrCode';

describe('QrCode component', () => {
  it('renders an accessible SVG with role="img", aria-label, and token colors', () => {
    render(<QrCode value="pcqr1.test.sig" ecLevel="H" quietZone={4} ariaLabel="Table 7 QR" />);
    const svg = screen.getByRole('img', { name: 'Table 7 QR' });
    expect(svg.tagName.toLowerCase()).toBe('svg');
    const path = svg.querySelector('path');
    expect(path).not.toBeNull();
    expect(path?.getAttribute('fill')).toBe('var(--pc-text-primary, currentColor)');
  });

  it('supports SVG download callback via button', () => {
    const onDownload = vi.fn();
    render(
      <QrCode
        value="pcqr1.download.sig"
        ariaLabel="Downloadable QR"
        showDownloadButton
        onDownload={onDownload}
      />,
    );
    const btn = screen.getByRole('button', { name: 'Download SVG' });
    fireEvent.click(btn);
    expect(onDownload).toHaveBeenCalledTimes(1);
    const svgMarkup = onDownload.mock.calls[0]?.[0] as string;
    expect(svgMarkup).toContain('<svg');
    expect(svgMarkup).toContain('aria-label="Downloadable QR"');
  });
});
