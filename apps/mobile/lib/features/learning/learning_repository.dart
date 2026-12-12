import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import 'learning_models.dart';

class LearningRepository {
  LearningRepository(this._dio);

  final Dio _dio;

  Future<LessonMaterialResponse> fetchLessonMaterial(String lessonId) async {
    try {
      final response =
          await _dio.get<Map<String, dynamic>>('/lessons/$lessonId/material');
      return LessonMaterialResponse.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<void> generateMaterial({
    required String lessonId,
    required String idempotencyKey,
    bool forceRegenerate = false,
  }) async {
    try {
      await _dio.post<Map<String, dynamic>>(
        '/lessons/$lessonId/material/generate',
        data: {
          'idempotencyKey': idempotencyKey,
          'forceRegenerate': forceRegenerate,
        },
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<LessonProgressData> updateProgress({
    required String lessonId,
    String? status,
    String? lastSection,
    List<String>? checkedItemIds,
  }) async {
    try {
      final response = await _dio.patch<Map<String, dynamic>>(
        '/lessons/$lessonId/progress',
        data: {
          'status': ?status,
          'lastSection': ?lastSection,
          'checkedItemIds': ?checkedItemIds,
        },
      );
      return LessonProgressData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<ListeningCheckResult> submitListeningCheck({
    required String lessonId,
    required String knowledgeItemId,
    required String variantId,
    required String selectedOptionId,
    required String assistanceLevel,
    required String idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/lessons/$lessonId/listening-checks',
        data: {
          'knowledgeItemId': knowledgeItemId,
          'variantId': variantId,
          'selectedOptionId': selectedOptionId,
          'assistanceLevel': assistanceLevel,
          'idempotencyKey': idempotencyKey,
        },
      );
      return ListeningCheckResult.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<ShadowingCheckResult> checkShadowing({
    required String lessonId,
    required String targetText,
    required String filePath,
  }) async {
    try {
      final formData = FormData.fromMap({
        'targetText': targetText,
        'audio': await MultipartFile.fromFile(
          filePath,
          filename: 'shadowing.m4a',
        ),
      });
      final response = await _dio.post<Map<String, dynamic>>(
        '/lessons/$lessonId/shadowing/check',
        data: formData,
        options: Options(
          contentType: Headers.multipartFormDataContentType,
          sendTimeout: const Duration(seconds: 25),
          receiveTimeout: const Duration(seconds: 25),
        ),
      );
      return ShadowingCheckResult.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }
}

final learningRepositoryProvider = Provider<LearningRepository>((ref) {
  return LearningRepository(ref.watch(dioProvider));
});
