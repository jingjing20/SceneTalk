import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import 'practice_models.dart';

class PracticeRepository {
  PracticeRepository(this._dio);

  final Dio _dio;

  Future<LessonPracticeResponse> fetchLessonPractice(String lessonId) async {
    try {
      final response =
          await _dio.get<Map<String, dynamic>>('/lessons/$lessonId/practice');
      return LessonPracticeResponse.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<void> generatePracticeSet({
    required String lessonId,
    required String idempotencyKey,
    bool forceRegenerate = false,
  }) async {
    try {
      await _dio.post<Map<String, dynamic>>(
        '/lessons/$lessonId/practice/generate',
        data: {
          'idempotencyKey': idempotencyKey,
          'forceRegenerate': forceRegenerate,
        },
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<PracticeAttemptData> submitAttempt({
    required String itemId,
    required String userAnswer,
    required String assistanceLevel,
    required String idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/practice-items/$itemId/attempts',
        data: {
          'userAnswer': userAnswer.trim(),
          'assistanceLevel': assistanceLevel,
          'idempotencyKey': idempotencyKey,
        },
        options: Options(receiveTimeout: const Duration(seconds: 25)),
      );
      return PracticeAttemptData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }
}

final practiceRepositoryProvider = Provider<PracticeRepository>((ref) {
  return PracticeRepository(ref.watch(dioProvider));
});
