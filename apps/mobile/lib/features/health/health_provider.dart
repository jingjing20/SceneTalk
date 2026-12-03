import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';

class HealthStatus {
  const HealthStatus({
    required this.status,
    required this.database,
    required this.redis,
    required this.timestamp,
  });

  factory HealthStatus.fromJson(Map<String, dynamic> json) {
    final dependencies = (json['dependencies'] as Map<String, dynamic>?) ?? const {};
    return HealthStatus(
      status: json['status'] as String? ?? 'unknown',
      database: dependencies['database'] as String? ?? 'unknown',
      redis: dependencies['redis'] as String? ?? 'unknown',
      timestamp: json['timestamp'] as String? ?? '',
    );
  }

  final String status;
  final String database;
  final String redis;
  final String timestamp;
}

final healthStatusProvider = FutureProvider<HealthStatus>((ref) async {
  final dio = ref.watch(dioProvider);
  final response = await dio.get<Map<String, dynamic>>('/health');
  final data = response.data;
  if (data == null) {
    throw StateError('Empty health response from server');
  }
  return HealthStatus.fromJson(data);
});
