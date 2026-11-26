export interface RotatingToken {
  value: string;
  issuedAtMs: number;
  expiresAtMs: number;
}

export interface RotatingSchedulerConfig {
  refreshBeforeExpiryMs: number;
  initialRetryDelayMs: number;
  maxRetryDelayMs: number;
  backoffMultiplier: number;
  minRefreshIntervalMs: number;
}

export const DEFAULT_ROTATING_CONFIG: RotatingSchedulerConfig = {
  refreshBeforeExpiryMs: 5_000,
  initialRetryDelayMs: 1_000,
  maxRetryDelayMs: 30_000,
  backoffMultiplier: 2,
  minRefreshIntervalMs: 1_000,
};

export interface CountdownState {
  remainingMs: number;
  remainingSeconds: number;
  progress: number;
  isExpired: boolean;
}

export interface RotatingSchedulerSnapshot {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'paused';
  token: RotatingToken | null;
  errorMessage: string | null;
  consecutiveFailures: number;
  visible: boolean;
}

export interface TimerPort {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

export const SYSTEM_TIMER_PORT: TimerPort = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function computeNextRefreshDelayMs(
  expiresAtMs: number,
  nowMs: number,
  config: RotatingSchedulerConfig = DEFAULT_ROTATING_CONFIG,
): number {
  const targetMs = expiresAtMs - config.refreshBeforeExpiryMs;
  const remaining = targetMs - nowMs;
  if (remaining <= 0) {
    return 0;
  }
  return Math.max(config.minRefreshIntervalMs, remaining);
}

export function computeRetryDelayMs(
  consecutiveFailures: number,
  config: RotatingSchedulerConfig = DEFAULT_ROTATING_CONFIG,
): number {
  const attempt = Math.max(1, consecutiveFailures);
  const raw = config.initialRetryDelayMs * Math.pow(config.backoffMultiplier, attempt - 1);
  return Math.min(config.maxRetryDelayMs, Math.round(raw));
}

export function computeCountdownState(
  expiresAtMs: number,
  issuedAtMs: number,
  nowMs: number,
): CountdownState {
  const totalMs = Math.max(1, expiresAtMs - issuedAtMs);
  const remainingMs = Math.max(0, expiresAtMs - nowMs);
  const progress = Math.min(1, Math.max(0, remainingMs / totalMs));
  return {
    remainingMs,
    remainingSeconds: Math.ceil(remainingMs / 1000),
    progress,
    isExpired: remainingMs <= 0,
  };
}

export type TokenFetcher = () => Promise<RotatingToken>;
export type SnapshotListener = (snapshot: RotatingSchedulerSnapshot) => void;

export class RotatingQrScheduler {
  private readonly config: RotatingSchedulerConfig;
  private readonly timer: TimerPort;
  private readonly fetcher: TokenFetcher;
  private readonly listeners = new Set<SnapshotListener>();

  private timerHandle: unknown = null;
  private running = false;
  private inFlight = false;
  private snapshot: RotatingSchedulerSnapshot = {
    status: 'idle',
    token: null,
    errorMessage: null,
    consecutiveFailures: 0,
    visible: true,
  };

  constructor(
    fetcher: TokenFetcher,
    config: Partial<RotatingSchedulerConfig> = {},
    timer: TimerPort = SYSTEM_TIMER_PORT,
  ) {
    this.fetcher = fetcher;
    this.config = { ...DEFAULT_ROTATING_CONFIG, ...config };
    this.timer = timer;
  }

  getSnapshot(): RotatingSchedulerSnapshot {
    return this.snapshot;
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    if (this.snapshot.visible) {
      void this.refreshNow();
    } else {
      this.updateSnapshot({ status: 'paused' });
    }
  }

  stop(): void {
    this.running = false;
    this.clearScheduledTimer();
  }

  setVisible(visible: boolean): void {
    if (this.snapshot.visible === visible) return;
    this.updateSnapshot({ visible });
    if (!this.running) return;

    if (!visible) {
      this.clearScheduledTimer();
      this.updateSnapshot({ status: 'paused' });
      return;
    }

    const token = this.snapshot.token;
    if (!token) {
      void this.refreshNow();
      return;
    }

    const delay = computeNextRefreshDelayMs(token.expiresAtMs, this.timer.now(), this.config);
    if (delay === 0) {
      void this.refreshNow();
    } else {
      this.updateSnapshot({ status: 'ready' });
      this.schedule(delay);
    }
  }

  async refreshNow(): Promise<void> {
    if (!this.running || this.inFlight) return;
    this.clearScheduledTimer();
    this.inFlight = true;
    this.updateSnapshot({ status: 'loading', errorMessage: null });

    try {
      const nextToken = await this.fetcher();
      if (!this.running) return;
      this.updateSnapshot({
        status: this.snapshot.visible ? 'ready' : 'paused',
        token: nextToken,
        errorMessage: null,
        consecutiveFailures: 0,
      });
      if (this.snapshot.visible) {
        const delay = computeNextRefreshDelayMs(
          nextToken.expiresAtMs,
          this.timer.now(),
          this.config,
        );
        this.schedule(Math.max(this.config.minRefreshIntervalMs, delay));
      }
    } catch (err) {
      if (!this.running) return;
      const failures = this.snapshot.consecutiveFailures + 1;
      const message = err instanceof Error ? err.message : 'Failed to refresh rotating QR token';
      this.updateSnapshot({
        status: this.snapshot.visible ? 'error' : 'paused',
        errorMessage: message,
        consecutiveFailures: failures,
      });
      if (this.snapshot.visible) {
        const retryDelay = computeRetryDelayMs(failures, this.config);
        this.schedule(retryDelay);
      }
    } finally {
      this.inFlight = false;
    }
  }

  private schedule(delayMs: number): void {
    this.clearScheduledTimer();
    this.timerHandle = this.timer.setTimeout(() => {
      this.timerHandle = null;
      void this.refreshNow();
    }, delayMs);
  }

  private clearScheduledTimer(): void {
    if (this.timerHandle !== null) {
      this.timer.clearTimeout(this.timerHandle);
      this.timerHandle = null;
    }
  }

  private updateSnapshot(patch: Partial<RotatingSchedulerSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }
}
