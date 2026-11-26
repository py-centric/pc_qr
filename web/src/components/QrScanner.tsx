import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  parseQrPayload,
  type ParsedQrPayload,
  type ParseQrPayloadOptions,
  type QrResult,
} from '../core/qrPayload';

export type CameraPermissionState =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'denied'
  | 'unsupported'
  | 'error';

export interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

export interface QrScannerProps {
  onScan: (rawValue: string, parsed?: QrResult<ParsedQrPayload>) => void;
  parsePayload?: boolean;
  parseOptions?: ParseQrPayloadOptions;
  autoStartCamera?: boolean;
  detectorFactory?: () => BarcodeDetectorLike | null;
  streamFactory?: () => Promise<MediaStream>;
  manualLabel?: string;
  manualPlaceholder?: string;
  className?: string;
}

function defaultDetectorFactory(): BarcodeDetectorLike | null {
  const ctor = (
    globalThis as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
    }
  ).BarcodeDetector;
  if (!ctor) return null;
  return new ctor({ formats: ['qr_code'] });
}

function defaultStreamFactory(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error('Camera API unavailable'));
  }
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
}

export const QrScanner: React.FC<QrScannerProps> = ({
  onScan,
  parsePayload = true,
  parseOptions,
  autoStartCamera = false,
  detectorFactory = defaultDetectorFactory,
  streamFactory = defaultStreamFactory,
  manualLabel = 'Enter QR code manually',
  manualPlaceholder = 'pcqr1....',
  className,
}) => {
  const [cameraState, setCameraState] = useState<CameraPermissionState>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('Camera idle');
  const [manualValue, setManualValue] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const emitScan = useCallback(
    (raw: string) => {
      const cleaned = raw.trim();
      if (!cleaned) return;
      if (parsePayload) {
        onScan(cleaned, parseQrPayload(cleaned, parseOptions));
      } else {
        onScan(cleaned);
      }
    },
    [onScan, parseOptions, parsePayload],
  );

  const stopCamera = useCallback(() => {
    if (pollRef.current !== null) {
      globalThis.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraState('idle');
    setStatusMessage('Camera stopped');
  }, []);

  const startCamera = useCallback(async () => {
    const detector = detectorFactory();
    if (!detector) {
      setCameraState('unsupported');
      setStatusMessage('BarcodeDetector is not supported in this browser. Use manual entry.');
      return;
    }
    setCameraState('requesting');
    setStatusMessage('Requesting camera permission...');
    try {
      const stream = await streamFactory();
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraState('active');
      setStatusMessage('Camera active. Point at a QR code.');

      pollRef.current = globalThis.setInterval(async () => {
        if (!videoRef.current) return;
        try {
          const hits = await detector.detect(videoRef.current);
          const first = hits[0]?.rawValue;
          if (first) {
            emitScan(first);
          }
        } catch {
          // Ignore transient frame decode errors
        }
      }, 300);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraState('denied');
        setStatusMessage('Camera permission denied. Use manual entry below.');
      } else {
        setCameraState('error');
        setStatusMessage(err instanceof Error ? err.message : 'Unable to start camera');
      }
    }
  }, [detectorFactory, emitScan, streamFactory]);

  useEffect(() => {
    if (autoStartCamera) {
      void startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [autoStartCamera, startCamera, stopCamera]);

  const handleManualSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!manualValue.trim()) return;
    emitScan(manualValue);
    setManualValue('');
  };

  return (
    <section
      aria-label="QR Scanner"
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '16px',
        borderRadius: 'var(--m3e-shape-md, 12px)',
        border: '1px solid var(--pc-border, currentColor)',
        backgroundColor: 'var(--pc-bg-surface, transparent)',
        color: 'var(--pc-text-primary, currentColor)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {cameraState === 'active' ? (
          <button
            type="button"
            onClick={stopCamera}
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
            Stop camera
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void startCamera()}
            disabled={cameraState === 'requesting'}
            style={{
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: 'var(--m3e-shape-sm, 8px)',
              border: '1px solid var(--pc-accent, currentColor)',
              backgroundColor: 'var(--pc-bg-surface, transparent)',
              color: 'var(--pc-text-primary, currentColor)',
              cursor: 'pointer',
            }}
          >
            Start camera scan
          </button>
        )}
        <span role="status" aria-live="polite" data-camera-state={cameraState}>
          {statusMessage}
        </span>
      </div>

      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-hidden={cameraState !== 'active'}
        style={{
          display: cameraState === 'active' ? 'block' : 'none',
          width: '100%',
          maxWidth: '360px',
          borderRadius: 'var(--m3e-shape-sm, 8px)',
        }}
      />

      <form
        onSubmit={handleManualSubmit}
        style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}
      >
        <label htmlFor="pc-qr-manual-input">{manualLabel}</label>
        <input
          id="pc-qr-manual-input"
          type="text"
          value={manualValue}
          onChange={(e) => setManualValue(e.target.value)}
          placeholder={manualPlaceholder}
          style={{
            minHeight: '44px',
            padding: '0 12px',
            flex: '1 1 200px',
            borderRadius: 'var(--m3e-shape-sm, 8px)',
            border: '1px solid var(--pc-border, currentColor)',
            backgroundColor: 'var(--pc-bg-surface, transparent)',
            color: 'var(--pc-text-primary, currentColor)',
          }}
        />
        <button
          type="submit"
          style={{
            minHeight: '44px',
            padding: '0 16px',
            borderRadius: 'var(--m3e-shape-sm, 8px)',
            border: '1px solid var(--pc-accent, currentColor)',
            backgroundColor: 'var(--pc-bg-surface, transparent)',
            color: 'var(--pc-text-primary, currentColor)',
            cursor: 'pointer',
          }}
        >
          Submit code
        </button>
      </form>
    </section>
  );
};
