import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { encodeQrPayload } from '../core/qrPayload';
import { QrScanner } from './QrScanner';

describe('QrScanner component', () => {
  it('submits manual QR code via accessible form and parses payload', () => {
    const encoded = encodeQrPayload(
      { kind: 'checkin', id: 'chk-1', iat: Math.floor(Date.now() / 1000) },
      'sig_manual_1',
    );
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    const onScan = vi.fn();
    render(<QrScanner onScan={onScan} detectorFactory={() => null} />);

    const input = screen.getByLabelText('Enter QR code manually');
    fireEvent.change(input, { target: { value: encoded.value } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit code' }));

    expect(onScan).toHaveBeenCalledTimes(1);
    const [raw, parsed] = onScan.mock.calls[0] as [string, { ok: boolean }];
    expect(raw).toBe(encoded.value);
    expect(parsed.ok).toBe(true);
  });

  it('transitions to unsupported when BarcodeDetector is unavailable', async () => {
    render(<QrScanner onScan={vi.fn()} detectorFactory={() => null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start camera scan' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveAttribute('data-camera-state', 'unsupported');
    });
  });

  it('transitions to denied when camera permission is rejected', async () => {
    const deniedErr = new Error('Permission denied');
    deniedErr.name = 'NotAllowedError';

    render(
      <QrScanner
        onScan={vi.fn()}
        detectorFactory={() => ({ detect: async () => [] })}
        streamFactory={() => Promise.reject(deniedErr)}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start camera scan' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveAttribute('data-camera-state', 'denied');
    });
  });
});
