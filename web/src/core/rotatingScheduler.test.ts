import { describe, expect, it, vi } from 'vitest';
import {
  computeCountdownState,
  computeNextRefreshDelayMs,
  computeRetryDelayMs,
  RotatingQrScheduler,
  type TimerPort,
} from './rotatingScheduler';

class FakeTimer implements TimerPort {
  currentMs = 100_000;
  private nextId = 1;
  private tasks = new Map<number, { runAt: number; fn: () => void }>();

  now = () => this.currentMs;

  setTimeout = (fn: () => void, ms: number) => {
    const id = this.nextId++;
    this.tasks.set(id, { runAt: this.currentMs + ms, fn });
    return id;
  };

  clearTimeout = (handle: unknown) => {
    this.tasks.delete(handle as number);
  };

  advance(ms: number): void {
    this.currentMs += ms;
    for (const [id, task] of [...this.tasks.entries()]) {
      if (task.runAt <= this.currentMs) {
        this.tasks.delete(id);
        task.fn();
      }
    }
  }

  get pendingCount(): number {
    return this.tasks.size;
  }
}

describe('rotatingScheduler pure math', () => {
  it('computes refresh delay before expiry and clamps to 0 when inside window', () => {
    expect(computeNextRefreshDelayMs(130_000, 100_000)).toBe(25_000);
    expect(computeNextRefreshDelayMs(104_000, 100_000)).toBe(0);
  });

  it('computes exponential retry backoff capped at maxRetryDelayMs', () => {
    expect(computeRetryDelayMs(1)).toBe(1_000);
    expect(computeRetryDelayMs(2)).toBe(2_000);
    expect(computeRetryDelayMs(3)).toBe(4_000);
    expect(computeRetryDelayMs(10)).toBe(30_000);
  });

  it('computes countdown progress and expiry', () => {
    const mid = computeCountdownState(130_000, 100_000, 115_000);
    expect(mid.remainingSeconds).toBe(15);
    expect(mid.progress).toBeCloseTo(0.5);
    expect(mid.isExpired).toBe(false);

    const expired = computeCountdownState(130_000, 100_000, 131_000);
    expect(expired.isExpired).toBe(true);
    expect(expired.progress).toBe(0);
  });
});

describe('RotatingQrScheduler lifecycle', () => {
  it('refreshes before expiry, pauses when hidden, and refreshes on resume', async () => {
    const timer = new FakeTimer();
    let seq = 0;
    const fetcher = vi.fn(async () => {
      seq += 1;
      return {
        value: `pcqr1.tok${seq}.sig`,
        issuedAtMs: timer.now(),
        expiresAtMs: timer.now() + 30_000,
      };
    });

    const scheduler = new RotatingQrScheduler(fetcher, {}, timer);
    scheduler.start();
    await Promise.resolve();

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(scheduler.getSnapshot().status).toBe('ready');
    expect(timer.pendingCount).toBe(1);

    scheduler.setVisible(false);
    expect(scheduler.getSnapshot().status).toBe('paused');
    expect(timer.pendingCount).toBe(0);

    timer.advance(40_000);
    await Promise.resolve();
    expect(fetcher).toHaveBeenCalledTimes(1);

    scheduler.setVisible(true);
    await Promise.resolve();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(scheduler.getSnapshot().token?.value).toBe('pcqr1.tok2.sig');

    timer.advance(25_000);
    await Promise.resolve();
    expect(fetcher).toHaveBeenCalledTimes(3);

    scheduler.stop();
    expect(timer.pendingCount).toBe(0);
  });

  it('backs off on consecutive failures and resets on recovery', async () => {
    const timer = new FakeTimer();
    let calls = 0;
    const fetcher = vi.fn(async () => {
      calls += 1;
      if (calls <= 2) {
        throw new Error(`network down #${calls}`);
      }
      return {
        value: 'pcqr1.recovered.sig',
        issuedAtMs: timer.now(),
        expiresAtMs: timer.now() + 30_000,
      };
    });

    const scheduler = new RotatingQrScheduler(fetcher, {}, timer);
    scheduler.start();
    await Promise.resolve();
    expect(scheduler.getSnapshot().status).toBe('error');
    expect(scheduler.getSnapshot().consecutiveFailures).toBe(1);

    timer.advance(1_000);
    await Promise.resolve();
    expect(scheduler.getSnapshot().consecutiveFailures).toBe(2);

    timer.advance(2_000);
    await Promise.resolve();
    expect(scheduler.getSnapshot().status).toBe('ready');
    expect(scheduler.getSnapshot().consecutiveFailures).toBe(0);
    expect(scheduler.getSnapshot().token?.value).toBe('pcqr1.recovered.sig');

    scheduler.stop();
  });
});
