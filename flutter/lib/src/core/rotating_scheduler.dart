import 'dart:async';
import 'dart:math' as math;

class RotatingToken {
  const RotatingToken({
    required this.value,
    required this.issuedAtMs,
    required this.expiresAtMs,
  });

  final String value;
  final int issuedAtMs;
  final int expiresAtMs;
}

class RotatingSchedulerConfig {
  const RotatingSchedulerConfig({
    this.refreshBeforeExpiryMs = 5000,
    this.initialRetryDelayMs = 1000,
    this.maxRetryDelayMs = 30000,
    this.backoffMultiplier = 2.0,
    this.minRefreshIntervalMs = 1000,
  });

  final int refreshBeforeExpiryMs;
  final int initialRetryDelayMs;
  final int maxRetryDelayMs;
  final double backoffMultiplier;
  final int minRefreshIntervalMs;
}

class CountdownState {
  const CountdownState({
    required this.remainingMs,
    required this.remainingSeconds,
    required this.progress,
    required this.isExpired,
  });

  final int remainingMs;
  final int remainingSeconds;
  final double progress;
  final bool isExpired;
}

enum RotatingSchedulerStatus { idle, loading, ready, error, paused }

class RotatingSchedulerSnapshot {
  const RotatingSchedulerSnapshot({
    required this.status,
    this.token,
    this.errorMessage,
    required this.consecutiveFailures,
    required this.visible,
  });

  final RotatingSchedulerStatus status;
  final RotatingToken? token;
  final String? errorMessage;
  final int consecutiveFailures;
  final bool visible;

  RotatingSchedulerSnapshot copyWith({
    RotatingSchedulerStatus? status,
    RotatingToken? token,
    String? errorMessage,
    bool clearError = false,
    int? consecutiveFailures,
    bool? visible,
  }) {
    return RotatingSchedulerSnapshot(
      status: status ?? this.status,
      token: token ?? this.token,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      consecutiveFailures: consecutiveFailures ?? this.consecutiveFailures,
      visible: visible ?? this.visible,
    );
  }
}

abstract interface class QrTimerCancel {
  void cancel();
}

abstract interface class QrTimerPort {
  int nowMs();
  QrTimerCancel schedule(Duration delay, void Function() callback);
}

class _SystemCancel implements QrTimerCancel {
  _SystemCancel(this._timer);
  final Timer _timer;

  @override
  void cancel() => _timer.cancel();
}

class SystemQrTimerPort implements QrTimerPort {
  const SystemQrTimerPort();

  @override
  int nowMs() => DateTime.now().millisecondsSinceEpoch;

  @override
  QrTimerCancel schedule(Duration delay, void Function() callback) {
    return _SystemCancel(Timer(delay, callback));
  }
}

int computeNextRefreshDelayMs(
  int expiresAtMs,
  int nowMs, {
  RotatingSchedulerConfig config = const RotatingSchedulerConfig(),
}) {
  final targetMs = expiresAtMs - config.refreshBeforeExpiryMs;
  final remaining = targetMs - nowMs;
  if (remaining <= 0) return 0;
  return math.max(config.minRefreshIntervalMs, remaining);
}

int computeRetryDelayMs(
  int consecutiveFailures, {
  RotatingSchedulerConfig config = const RotatingSchedulerConfig(),
}) {
  final attempt = math.max(1, consecutiveFailures);
  final raw = config.initialRetryDelayMs * math.pow(config.backoffMultiplier, attempt - 1);
  return math.min(config.maxRetryDelayMs, raw.round());
}

CountdownState computeCountdownState(int expiresAtMs, int issuedAtMs, int nowMs) {
  final totalMs = math.max(1, expiresAtMs - issuedAtMs);
  final remainingMs = math.max(0, expiresAtMs - nowMs);
  final progress = (remainingMs / totalMs).clamp(0.0, 1.0);
  return CountdownState(
    remainingMs: remainingMs,
    remainingSeconds: (remainingMs / 1000).ceil(),
    progress: progress,
    isExpired: remainingMs <= 0,
  );
}

typedef RotatingTokenFetcher = Future<RotatingToken> Function();
typedef RotatingSnapshotListener = void Function(RotatingSchedulerSnapshot snapshot);

class RotatingQrScheduler {
  RotatingQrScheduler({
    required RotatingTokenFetcher fetcher,
    this.config = const RotatingSchedulerConfig(),
    QrTimerPort timerPort = const SystemQrTimerPort(),
  })  : _fetcher = fetcher,
        _timerPort = timerPort;

  final RotatingTokenFetcher _fetcher;
  final RotatingSchedulerConfig config;
  final QrTimerPort _timerPort;

  final Set<RotatingSnapshotListener> _listeners = <RotatingSnapshotListener>{};
  QrTimerCancel? _scheduled;
  bool _running = false;
  bool _inFlight = false;

  RotatingSchedulerSnapshot _snapshot = const RotatingSchedulerSnapshot(
    status: RotatingSchedulerStatus.idle,
    consecutiveFailures: 0,
    visible: true,
  );

  RotatingSchedulerSnapshot get snapshot => _snapshot;

  void Function() subscribe(RotatingSnapshotListener listener) {
    _listeners.add(listener);
    return () => _listeners.remove(listener);
  }

  void start() {
    if (_running) return;
    _running = true;
    if (_snapshot.visible) {
      unawaited(refreshNow());
    } else {
      _emit(_snapshot.copyWith(status: RotatingSchedulerStatus.paused));
    }
  }

  void stop() {
    _running = false;
    _cancelScheduled();
  }

  void setVisible(bool visible) {
    if (_snapshot.visible == visible) return;
    _emit(_snapshot.copyWith(visible: visible));
    if (!_running) return;

    if (!visible) {
      _cancelScheduled();
      _emit(_snapshot.copyWith(status: RotatingSchedulerStatus.paused));
      return;
    }

    final token = _snapshot.token;
    if (token == null) {
      unawaited(refreshNow());
      return;
    }

    final delay = computeNextRefreshDelayMs(token.expiresAtMs, _timerPort.nowMs(), config: config);
    if (delay == 0) {
      unawaited(refreshNow());
    } else {
      _emit(_snapshot.copyWith(status: RotatingSchedulerStatus.ready));
      _schedule(delay);
    }
  }

  Future<void> refreshNow() async {
    if (!_running || _inFlight) return;
    _cancelScheduled();
    _inFlight = true;
    _emit(_snapshot.copyWith(status: RotatingSchedulerStatus.loading, clearError: true));

    try {
      final token = await _fetcher();
      if (!_running) return;
      _emit(
        _snapshot.copyWith(
          status: _snapshot.visible
              ? RotatingSchedulerStatus.ready
              : RotatingSchedulerStatus.paused,
          token: token,
          clearError: true,
          consecutiveFailures: 0,
        ),
      );
      if (_snapshot.visible) {
        final delay = computeNextRefreshDelayMs(
          token.expiresAtMs,
          _timerPort.nowMs(),
          config: config,
        );
        _schedule(math.max(config.minRefreshIntervalMs, delay));
      }
    } catch (err) {
      if (!_running) return;
      final failures = _snapshot.consecutiveFailures + 1;
      _emit(
        _snapshot.copyWith(
          status: _snapshot.visible
              ? RotatingSchedulerStatus.error
              : RotatingSchedulerStatus.paused,
          errorMessage: err.toString(),
          consecutiveFailures: failures,
        ),
      );
      if (_snapshot.visible) {
        final retryDelay = computeRetryDelayMs(failures, config: config);
        _schedule(retryDelay);
      }
    } finally {
      _inFlight = false;
    }
  }

  void _schedule(int delayMs) {
    _cancelScheduled();
    _scheduled = _timerPort.schedule(Duration(milliseconds: delayMs), () {
      _scheduled = null;
      unawaited(refreshNow());
    });
  }

  void _cancelScheduled() {
    _scheduled?.cancel();
    _scheduled = null;
  }

  void _emit(RotatingSchedulerSnapshot next) {
    _snapshot = next;
    for (final listener in _listeners.toList()) {
      listener(next);
    }
  }
}
