enum QrCameraPermission {
  idle,
  requesting,
  granted,
  denied,
  unsupported,
  error,
}

abstract interface class QrScannerPort {
  Stream<String> get scans;
  Future<QrCameraPermission> requestPermission();
  Future<void> start();
  Future<void> stop();
  void dispose();
}
