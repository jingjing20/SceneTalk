class AppConfig {
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://127.0.0.1:3000/api/v1',
  );

  static bool get isLocalServer {
    final uri = Uri.tryParse(apiBaseUrl);
    if (uri == null || uri.host.isEmpty) return false;
    final host = uri.host.toLowerCase();
    return host == '127.0.0.1' ||
        host == 'localhost' ||
        host.startsWith('192.168.') ||
        host.startsWith('10.');
  }

  static String get displayServerLabel {
    final uri = Uri.tryParse(apiBaseUrl);
    if (uri == null || uri.host.isEmpty) return apiBaseUrl;
    final hostPort = uri.hasPort ? '${uri.host}:${uri.port}' : uri.host;
    return isLocalServer ? '本地服务 · $hostPort' : '云端服务 · $hostPort';
  }
}
