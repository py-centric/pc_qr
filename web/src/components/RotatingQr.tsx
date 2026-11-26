import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeCountdownState,
  RotatingQrScheduler,
  type RotatingSchedulerConfig,
  type RotatingSchedulerSnapshot,
  type TimerPort,
  type TokenFetcher,
} from '../core/rotatingScheduler';
import type { QrErrorCorrectionLevel } from '../core/qrSvg';
import { QrCode } from './QrCode';

export interface RotatingQrProps {
  fetchToken: TokenFetcher;
  size?: number;
  ecLevel?: QrErrorCorrectionLevel;
  quietZone?: number;
  ariaLabel?: string;
  config?: Partial<RotatingSchedulerConfig>;
  timerPort?: TimerPort;
  reducedMotion?: boolean;
  className?: string;
}

export const RotatingQr: React.FC<RotatingQrProps> = ({
  fetchToken,
  size = 220,
  ecLevel = 'M',
  quietZone = 4,
  ariaLabel = 'Rotating verification QR code',
  config,
  timerPort,
  reducedMotion = false,
  className,
}) => {
  const fetcherRef = useRef(fetchToken);
  fetcherRef.current = fetchToken;

  const scheduler = useMemo(
    () => new RotatingQrScheduler(() => fetcherRef.current(), config, timerPort),
    [config, timerPort],
  );

  const [snapshot, setSnapshot] = useState<RotatingSchedulerSnapshot>(() =>
    scheduler.getSnapshot(),
  );
  const [nowMs, setNowMs] = useState<number>(() => (timerPort ? timerPort.now() : Date.now()));

  useEffect(() => {
    const unsub = scheduler.subscribe(setSnapshot);
    scheduler.start();

    const handleVisibility = () => {
      scheduler.setVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const tick = globalThis.setInterval(() => {
      setNowMs(timerPort ? timerPort.now() : Date.now());
    }, 500);

    return () => {
      globalThis.clearInterval(tick);
      document.removeEventListener('visibilitychange', handleVisibility);
      unsub();
      scheduler.stop();
    };
  }, [scheduler, timerPort]);

  const countdown = snapshot.token
    ? computeCountdownState(snapshot.token.expiresAtMs, snapshot.token.issuedAtMs, nowMs)
    : null;

  const ringRadius = 18;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = countdown ? circumference * (1 - countdown.progress) : circumference;

  return (
    <div
      className={className}
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '12px',
        color: 'var(--pc-text-primary, currentColor)',
      }}
    >
      {snapshot.token ? (
        <QrCode
          value={snapshot.token.value}
          size={size}
          ecLevel={ecLevel}
          quietZone={quietZone}
          ariaLabel={ariaLabel}
        />
      ) : (
        <div
          role="status"
          aria-live="polite"
          style={{
            width: `${size}px`,
            height: `${size}px`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 'var(--m3e-shape-md, 12px)',
            border: '1px solid var(--pc-border, currentColor)',
            backgroundColor: 'var(--pc-bg-surface, transparent)',
          }}
        >
          {snapshot.status === 'error' ? 'QR unavailable' : 'Loading QR...'}
        </div>
      )}

      <div
        role="status"
        aria-live="polite"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}
      >
        <svg width={44} height={44} viewBox="0 0 44 44" aria-hidden="true">
          <circle
            cx={22}
            cy={22}
            r={ringRadius}
            fill="none"
            stroke="var(--pc-border, currentColor)"
            strokeWidth={4}
            opacity={0.35}
          />
          <circle
            cx={22}
            cy={22}
            r={ringRadius}
            fill="none"
            stroke="var(--pc-accent, currentColor)"
            strokeWidth={4}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            transform="rotate(-90 22 22)"
            style={{
              transition: reducedMotion ? 'none' : 'stroke-dashoffset 250ms linear',
            }}
          />
        </svg>
        <span>
          {snapshot.status === 'paused'
            ? 'Paused while hidden'
            : countdown
              ? `Refreshes in ${countdown.remainingSeconds}s`
              : snapshot.status === 'error'
                ? snapshot.errorMessage ?? 'Refresh error'
                : 'Refreshing...'}
        </span>
      </div>

      {snapshot.status === 'error' ? (
        <button
          type="button"
          onClick={() => void scheduler.refreshNow()}
          style={{
            minHeight: '44px',
            padding: '0 16px',
            borderRadius: 'var(--m3e-shape-sm, 8px)',
            border: '1px solid var(--md-sys-color-error, currentColor)',
            backgroundColor: 'var(--pc-bg-surface, transparent)',
            color: 'var(--md-sys-color-error, currentColor)',
            cursor: 'pointer',
          }}
        >
          Retry refresh
        </button>
      ) : null}
    </div>
  );
};
