import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import 'scenario_models.dart';

class LessonPatchItem {
  const LessonPatchItem({
    required this.id,
    required this.title,
    required this.sortOrder,
    this.archived,
  });

  final String id;
  final String title;
  final int sortOrder;
  final bool? archived;

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'title': title,
      'sortOrder': sortOrder,
      if (archived != null) 'archived': archived,
    };
  }
}

class ScenarioRepository {
  ScenarioRepository(this._dio);

  final Dio _dio;

  Future<List<ScenarioPreset>> fetchPresets() async {
    try {
      final response = await _dio.get<List<dynamic>>('/scenarios/presets');
      final list = response.data ?? const [];
      return list
          .whereType<Map<String, dynamic>>()
          .map(ScenarioPreset.fromJson)
          .toList();
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<List<ScenarioSummary>> fetchScenarios() async {
    try {
      final response = await _dio.get<List<dynamic>>('/scenarios');
      final list = response.data ?? const [];
      return list
          .whereType<Map<String, dynamic>>()
          .map(ScenarioSummary.fromJson)
          .toList();
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<CreateScenarioResponse> createScenario({
    required String rawInput,
    String? presetCode,
    required String idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/scenarios',
        data: {
          'rawInput': rawInput.trim(),
          if (presetCode != null && presetCode.isNotEmpty)
            'presetCode': presetCode,
          'idempotencyKey': idempotencyKey,
        },
      );
      return CreateScenarioResponse.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<ScenarioDetail> fetchScenarioDetail(String scenarioId) async {
    try {
      final response =
          await _dio.get<Map<String, dynamic>>('/scenarios/$scenarioId');
      return ScenarioDetail.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<void> regeneratePath({
    required String scenarioId,
    String? userFeedback,
    required String idempotencyKey,
  }) async {
    try {
      await _dio.post<Map<String, dynamic>>(
        '/scenarios/$scenarioId/paths/regenerate',
        data: {
          if (userFeedback != null && userFeedback.trim().isNotEmpty)
            'userFeedback': userFeedback.trim(),
          'idempotencyKey': idempotencyKey,
        },
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<LearningPathDetail> patchPath({
    required String scenarioId,
    required String pathId,
    required List<LessonPatchItem> lessons,
  }) async {
    try {
      final response = await _dio.patch<Map<String, dynamic>>(
        '/scenarios/$scenarioId/paths/$pathId',
        data: {
          'lessons': lessons.map((e) => e.toJson()).toList(),
        },
      );
      return LearningPathDetail.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<void> deleteScenario(String scenarioId) async {
    try {
      await _dio.delete<void>('/scenarios/$scenarioId');
    } catch (error) {
      throw parseApiError(error);
    }
  }
}

final scenarioRepositoryProvider = Provider<ScenarioRepository>((ref) {
  return ScenarioRepository(ref.watch(dioProvider));
});
