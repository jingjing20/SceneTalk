import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import 'review_models.dart';

class ReviewRepository {
  ReviewRepository(this._dio);

  final Dio _dio;

  int get _localTzOffsetMinutes => DateTime.now().timeZoneOffset.inMinutes;

  Future<ReviewSummaryData> fetchSummary() async {
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        '/review/summary',
        queryParameters: {'tzOffsetMinutes': _localTzOffsetMinutes},
      );
      return ReviewSummaryData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<ReviewQueueData> fetchQueue() async {
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        '/review/queue',
        queryParameters: {'tzOffsetMinutes': _localTzOffsetMinutes},
      );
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

  Future<String> transcribeAudio({
    required String knowledgeItemId,
    required String filePath,
  }) async {
    try {
      final formData = FormData.fromMap({
        'audio': await MultipartFile.fromFile(
          filePath,
          filename: 'review.m4a',
        ),
      });
      final response = await _dio.post<Map<String, dynamic>>(
        '/review/items/$knowledgeItemId/transcribe',
        data: formData,
        options: Options(
          contentType: Headers.multipartFormDataContentType,
          sendTimeout: const Duration(seconds: 25),
          receiveTimeout: const Duration(seconds: 25),
        ),
      );
      return response.data?['transcript']?.toString() ?? '';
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
    required String reviewMode,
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
          'reviewMode': reviewMode,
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

  Future<ReviewAttemptData> submitListeningAttempt({
    required String knowledgeItemId,
    required String variantId,
    required String selectedOptionId,
    required String reviewMode,
    required String assistanceLevel,
    required String idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/review/items/$knowledgeItemId/attempts',
        data: {
          'answerType': 'listening_choice',
          'variantId': variantId,
          'selectedOptionId': selectedOptionId,
          'reviewMode': reviewMode,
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
