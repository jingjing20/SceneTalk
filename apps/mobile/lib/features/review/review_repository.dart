import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import 'review_models.dart';

class ReviewRepository {
  ReviewRepository(this._dio);

  final Dio _dio;

  Future<ReviewSummaryData> fetchSummary() async {
    try {
      final response = await _dio.get<Map<String, dynamic>>('/review/summary');
      return ReviewSummaryData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<ReviewQueueData> fetchQueue() async {
    try {
      final response = await _dio.get<Map<String, dynamic>>('/review/queue');
      return ReviewQueueData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<ReviewPromptData> generatePrompt(String knowledgeItemId) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/review/items/$knowledgeItemId/prompt',
        data: const <String, dynamic>{},
        options: Options(receiveTimeout: const Duration(seconds: 25)),
      );
      return ReviewPromptData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<ReviewAttemptData> submitAttempt({
    required String knowledgeItemId,
    required String itemType,
    required String promptZh,
    String? partnerLineEn,
    required String referenceAnswerEn,
    required String userAnswer,
    required String assistanceLevel,
    required String idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/review/items/$knowledgeItemId/attempts',
        data: {
          'itemType': itemType,
          'promptZh': promptZh,
          'partnerLineEn': partnerLineEn,
          'referenceAnswerEn': referenceAnswerEn,
          'userAnswer': userAnswer.trim(),
          'assistanceLevel': assistanceLevel,
          'idempotencyKey': idempotencyKey,
        },
        options: Options(receiveTimeout: const Duration(seconds: 25)),
      );
      return ReviewAttemptData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }
}

final reviewRepositoryProvider = Provider<ReviewRepository>((ref) {
  return ReviewRepository(ref.watch(dioProvider));
});

final reviewSummaryProvider = FutureProvider.autoDispose<ReviewSummaryData>(
  (ref) => ref.watch(reviewRepositoryProvider).fetchSummary(),
);
