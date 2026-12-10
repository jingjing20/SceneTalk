import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import 'knowledge_models.dart';

class KnowledgeRepository {
  KnowledgeRepository(this._dio);

  final Dio _dio;

  Future<KnowledgeListPageData> fetchItems({
    String? query,
    String? scenarioId,
    String? kind,
    String? masteryState,
    int limit = 30,
    int offset = 0,
  }) async {
    try {
      final params = <String, dynamic>{
        'limit': limit,
        'offset': offset,
      };
      final trimmed = query?.trim();
      if (trimmed != null && trimmed.isNotEmpty) {
        params['q'] = trimmed;
      }
      if (scenarioId != null && scenarioId.isNotEmpty) {
        params['scenarioId'] = scenarioId;
      }
      if (kind != null && kind.isNotEmpty) {
        params['kind'] = kind;
      }
      if (masteryState != null && masteryState.isNotEmpty) {
        params['masteryState'] = masteryState;
      }

      final response = await _dio.get<Map<String, dynamic>>(
        '/knowledge/items',
        queryParameters: params,
      );
      return KnowledgeListPageData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<KnowledgeDetailData> fetchItemDetail(String knowledgeItemId) async {
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        '/knowledge/items/$knowledgeItemId',
      );
      return KnowledgeDetailData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<KnowledgeErrorListPageData> fetchErrors({
    String? scenarioId,
    String? category,
    String? query,
    int limit = 30,
    int offset = 0,
  }) async {
    try {
      final params = <String, dynamic>{
        'limit': limit,
        'offset': offset,
      };
      if (scenarioId != null && scenarioId.isNotEmpty) {
        params['scenarioId'] = scenarioId;
      }
      if (category != null && category.isNotEmpty) {
        params['category'] = category;
      }
      final trimmed = query?.trim();
      if (trimmed != null && trimmed.isNotEmpty) {
        params['q'] = trimmed;
      }

      final response = await _dio.get<Map<String, dynamic>>(
        '/knowledge/errors',
        queryParameters: params,
      );
      return KnowledgeErrorListPageData.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }
}

final knowledgeRepositoryProvider = Provider<KnowledgeRepository>((ref) {
  return KnowledgeRepository(ref.watch(dioProvider));
});
