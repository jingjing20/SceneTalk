import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/config/app_config.dart';
import 'health_provider.dart';

class HealthScreen extends ConsumerWidget {
  const HealthScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final healthAsync = ref.watch(healthStatusProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('SceneTalk')),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Server Connectivity (I0)',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            Text('API: ${AppConfig.apiBaseUrl}'),
            const SizedBox(height: 20),
            healthAsync.when(
              data: (health) => Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Status: ${health.status}'),
                  Text('Database: ${health.database}'),
                  Text('Redis: ${health.redis}'),
                  Text('Timestamp: ${health.timestamp}'),
                ],
              ),
              loading: () => const CircularProgressIndicator(),
              error: (error, _) => Text('Connection failed: $error'),
            ),
            const SizedBox(height: 24),
            ElevatedButton(
              onPressed: () => ref.invalidate(healthStatusProvider),
              child: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }
}
