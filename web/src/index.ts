export {
  DEFAULT_CLOCK_SKEW_SEC,
  QR_PAYLOAD_KINDS,
  QR_PAYLOAD_PREFIX,
  QR_PAYLOAD_VERSION,
  encodeQrPayload,
  parseQrPayload,
  type ParseQrPayloadOptions,
  type ParsedQrPayload,
  type QrMetaMap,
  type QrMetaPrimitive,
  type QrPayload,
  type QrPayloadError,
  type QrPayloadErrorCode,
  type QrPayloadKind,
  type QrResult,
  type SignatureVerifier,
} from './core/qrPayload';

export {
  DEFAULT_ROTATING_CONFIG,
  RotatingQrScheduler,
  SYSTEM_TIMER_PORT,
  computeCountdownState,
  computeNextRefreshDelayMs,
  computeRetryDelayMs,
  type CountdownState,
  type RotatingSchedulerConfig,
  type RotatingSchedulerSnapshot,
  type RotatingToken,
  type SnapshotListener,
  type TimerPort,
  type TokenFetcher,
} from './core/rotatingScheduler';

export {
  buildQrSvgPath,
  buildQrSvgString,
  createQrMatrix,
  downloadQrSvg,
  type QrErrorCorrectionLevel,
  type QrMatrix,
  type QrSvgOptions,
} from './core/qrSvg';

export { QrCode, type QrCodeProps } from './components/QrCode';
export { RotatingQr, type RotatingQrProps } from './components/RotatingQr';
export {
  QrScanner,
  type BarcodeDetectorLike,
  type CameraPermissionState,
  type QrScannerProps,
} from './components/QrScanner';
