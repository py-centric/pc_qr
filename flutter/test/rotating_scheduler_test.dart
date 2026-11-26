import 'package:flutter_test/flutter_test.dart';
import 'package:pc_qr/pc_qr.dart';

class _FakeCancel implements QrTimerCancel {
  _FakeCancel(this._onCancel);
  final void Function() _onCancel;

  @override
  void cancel() => _onCancel();
}

class _FakeTimerPort implements QrTimerPort {
  int currentMs = 100000;
  int _nextId = 1;
  final Map<int, ({int runAt, void Function() cb})> _tasks = {};

  @override
  int nowMs() => currentMs;

  @override
  QrTimerCancel schedule(Duration delay, void Function() callback) {
    final id = _nextId++;
    _tasks[id] = (runAt: currentMs + delay.inMilliseconds, cb: callback);
    return _FakeCancel(() => _tasks.remove(id));
  }

  void advance(int ms) {
    currentMs += ms;
    final due = _tasks.entries.where((e) => e.value.runAt <= currentMs).toList();
    for (final entry in due) {
      _tasks.remove(entry.key);
      entry.value.cb();
    }
  }

  int get pendingCount => _tasks.length;
}

void main() {
  test('pure math helpers compute delay, backoff, and countdown', () {
    expect(computeNextRefreshDelayMs(130000, 100000), 25000);
    expect(computeNextRefreshDelayMs(104000, 100000), 0);
    expect(computeRetryDelayMs(1), 1000);
    expect(computeRetryDelayMs(3), 4000);
    expect(computeRetryDelayMs(10), 30000);

    final state = computeCountdownState(130000, 100000, 115000);
    expect(state.remainingSeconds, 15);
    expect(state.progress, closeTo(0.5, 0.001));
    expect(state.isExpired, isFalse);
  });

  test('scheduler refreshes before expiry, pauses when hidden, and backs off on error', () async {
    final timer = _FakeTimerPort();
    var calls = 0;

    final scheduler = RotatingQrScheduler(
      timerPort: timer,
      fetcher: () async {
        calls += 1;
        if (calls == 2) {
          throw Exception('offline');
        }
        return RotatingToken(
          value: 'pcqr1.tok$calls.sig',
          issuedAtMs: timer.nowMs(),
          expiresAtMs: timer.nowMs() + 30000,
        );
      },
    );

    scheduler.start();
    await Future<void>.delayed(Duration.zero);
    expect(scheduler.snapshot.status, RotatingSchedulerStatus.ready);
    expect(scheduler.snapshot.token?.value, 'pcqr1.tok1.sig');

    scheduler.setVisible(false);
    expect(scheduler.snapshot.status, RotatingSchedulerStatus.paused);
    expect(timer.pendingCount, 0);

    timer.advance(35000);
    await Future<void>.delayed(Duration.zero);
    expect(calls, 1);

    scheduler.setVisible(true);
    await Future<void>.delayed(Duration.zero);
    expect(scheduler.snapshot.status, RotatingSchedulerStatus.error);
    expect(scheduler.snapshot.consecutiveFailures, 1);

    timer.advance(1000);
    await Future<void>.delayed(Duration.zero);
    expect(scheduler.snapshot.status, RotatingSchedulerStatus.ready);
    expect(scheduler.snapshot.consecutiveFailures, 0);
    expect(scheduler.snapshot.token?.value, 'pcqr1.tok3.sig');

    scheduler.stop();
    expect(timer.pendingCount, 0);
  });
}
