import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RotatingQr } from './RotatingQr';

describe('RotatingQr component', () => {
  it('fetches initial token and displays countdown', async () => {
    const now = Date.now();
    const fetchToken = vi.fn(async () => ({
      value: 'pcqr1.live.sig',
      issuedAtMs: now,
      expiresAtMs: now + 30_000,
    }));

    render(<RotatingQr fetchToken={fetchToken} ariaLabel="Check-in rotating QR" reducedMotion />);

    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'Check-in rotating QR' })).toBeInTheDocument();
    });
    expect(screen.getByText(/Refreshes in/i)).toBeInTheDocument();
  });

  it('shows retry button when token fetch fails', async () => {
    const fetchToken = vi.fn(async () => {
      throw new Error('Gateway offline');
    });

    render(<RotatingQr fetchToken={fetchToken} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Retry refresh' })).toBeInTheDocument();
    });
    expect(screen.getByText('Gateway offline')).toBeInTheDocument();
  });
});
