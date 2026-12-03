import 'package:flutter_test/flutter_test.dart';
import 'package:scenetalk_mobile/features/health/health_provider.dart';

void main() {
  test('HealthStatus parses server response', () {
    final status = HealthStatus.fromJson({
      'status': 'ok',
      'timestamp': '2026-12-03T07:00:00.000Z',
      'dependencies': {'database': 'up', 'redis': 'up'},
    });

    expect(status.status, 'ok');
    expect(status.database, 'up');
    expect(status.redis, 'up');
  });
}
