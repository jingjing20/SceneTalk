import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import 'conversation_models.dart';

class ConversationRepository {
  ConversationRepository(this._dio);

  final Dio _dio;

  Future<LatestConversationResponse> fetchLatestConversation(
    String lessonId, {
    String mode = 'practice',
  }) async {
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        '/lessons/$lessonId/conversations/latest',
        queryParameters: {'mode': mode},
      );
      return LatestConversationResponse.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<ConversationSessionData> startConversation({
    required String lessonId,
    required String idempotencyKey,
    bool forceNew = false,
    String mode = 'practice',
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/lessons/$lessonId/conversations',
        data: {
          'idempotencyKey': idempotencyKey,
          'forceNew': forceNew,
          'mode': mode,
        },
        options: Options(receiveTimeout: const Duration(seconds: 30)),
      );
      return ConversationSessionData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<LatestScenarioExamResponse> fetchLatestScenarioExam(
    String scenarioId,
  ) async {
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        '/scenarios/$scenarioId/exam/latest',
      );
      return LatestScenarioExamResponse.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<ConversationSessionData> startScenarioExam({
    required String scenarioId,
    required String idempotencyKey,
    bool forceNew = false,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/scenarios/$scenarioId/exam',
        data: {
          'idempotencyKey': idempotencyKey,
          'forceNew': forceNew,
        },
        options: Options(receiveTimeout: const Duration(seconds: 30)),
      );
      return ConversationSessionData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<TranscribeAudioResult> transcribeAudio({
    required String sessionId,
    required String filePath,
  }) async {
    try {
      final formData = FormData.fromMap({
        'audio': await MultipartFile.fromFile(
          filePath,
          filename: 'recording.m4a',
        ),
      });
      final response = await _dio.post<Map<String, dynamic>>(
        '/conversations/$sessionId/transcribe',
        data: formData,
        options: Options(
          contentType: Headers.multipartFormDataContentType,
          sendTimeout: const Duration(seconds: 25),
          receiveTimeout: const Duration(seconds: 25),
        ),
      );
      return TranscribeAudioResult.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<SubmitTurnResult> submitTurn({
    required String sessionId,
    required String textEn,
    required String inputMode,
    required String assistanceLevel,
    int? sttDurationMs,
    required String idempotencyKey,
    List<String> revealedTranscriptTurnIds = const [],
    List<String> revealedTranslationTurnIds = const [],
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/conversations/$sessionId/turns',
        data: {
          'textEn': textEn.trim(),
          'inputMode': inputMode,
          'assistanceLevel': assistanceLevel,
          'sttDurationMs': ?sttDurationMs,
          'idempotencyKey': idempotencyKey,
          if (revealedTranscriptTurnIds.isNotEmpty)
            'revealedTranscriptTurnIds': revealedTranscriptTurnIds,
          if (revealedTranslationTurnIds.isNotEmpty)
            'revealedTranslationTurnIds': revealedTranslationTurnIds,
        },
        options: Options(receiveTimeout: const Duration(seconds: 30)),
      );
      return SubmitTurnResult.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<FinishConversationResult> finishConversation({
    required String sessionId,
    required String idempotencyKey,
    List<String> revealedTranscriptTurnIds = const [],
    List<String> revealedTranslationTurnIds = const [],
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/conversations/$sessionId/finish',
        data: {
          'idempotencyKey': idempotencyKey,
          if (revealedTranscriptTurnIds.isNotEmpty)
            'revealedTranscriptTurnIds': revealedTranscriptTurnIds,
          if (revealedTranslationTurnIds.isNotEmpty)
            'revealedTranslationTurnIds': revealedTranslationTurnIds,
        },
        options: Options(receiveTimeout: const Duration(seconds: 30)),
      );
      return FinishConversationResult.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }
}

final conversationRepositoryProvider = Provider<ConversationRepository>((ref) {
  return ConversationRepository(ref.watch(dioProvider));
});
