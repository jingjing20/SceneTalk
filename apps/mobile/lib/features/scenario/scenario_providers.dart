import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'scenario_models.dart';
import 'scenario_repository.dart';

final scenarioPresetsProvider = FutureProvider<List<ScenarioPreset>>((ref) {
  return ref.watch(scenarioRepositoryProvider).fetchPresets();
});

final scenarioListProvider = FutureProvider<List<ScenarioSummary>>((ref) {
  return ref.watch(scenarioRepositoryProvider).fetchScenarios();
});
