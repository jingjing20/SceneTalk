import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/app_config.dart';

class ApiFailure implements Exception {
  const ApiFailure({
    required this.code,
    required this.message,
    this.statusCode,
  });

  final String code;
  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

ApiFailure parseApiError(Object error) {
  if (error is ApiFailure) {
    return error;
  }
  if (error is DioException) {
    final data = error.response?.data;
    if (data is Map<String, dynamic>) {
      final code = data['code']?.toString() ?? 'REQUEST_FAILED';
      final message = data['message']?.toString() ?? '请求失败，请稍后重试';
      return ApiFailure(
        code: code,
        message: _friendlyMessage(code, message),
        statusCode: error.response?.statusCode,
      );
    }
    if (error.type == DioExceptionType.connectionTimeout ||
        error.type == DioExceptionType.receiveTimeout ||
        error.type == DioExceptionType.connectionError) {
      return const ApiFailure(
        code: 'NETWORK_ERROR',
        message: '无法连接服务端，请检查网络或服务端是否已启动',
      );
    }
  }
  return const ApiFailure(
    code: 'UNKNOWN_ERROR',
    message: '发生未知错误，请稍后重试',
  );
}

String _friendlyMessage(String code, String fallback) {
  switch (code) {
    case 'INVALID_CREDENTIALS':
      return '邮箱或密码不正确';
    case 'GENERATION_IN_PROGRESS':
      return '该场景正在生成路径中，请等待当前任务完成';
    case 'AI_QUOTA_EXCEEDED':
      return '今日 AI 调用配额已达上限，请明天再试';
    case 'VALIDATION_ERROR':
      return fallback;
    default:
      return fallback;
  }
}

class AuthTokenStore extends Notifier<String?> {
  @override
  String? build() => null;

  void setToken(String? token) {
    state = token;
  }
}

final authTokenStateProvider = NotifierProvider<AuthTokenStore, String?>(
  AuthTokenStore.new,
);

class UnauthorizedCallbackStore extends Notifier<void Function()?> {
  @override
  void Function()? build() => null;

  void setCallback(void Function()? callback) {
    state = callback;
  }
}

final unauthorizedHandlerProvider =
    NotifierProvider<UnauthorizedCallbackStore, void Function()?>(
  UnauthorizedCallbackStore.new,
);

final dioProvider = Provider<Dio>((ref) {
  final dio = Dio(
    BaseOptions(
      baseUrl: AppConfig.apiBaseUrl,
      connectTimeout: const Duration(seconds: 6),
      receiveTimeout: const Duration(seconds: 15),
      headers: const {'Content-Type': 'application/json'},
    ),
  );

  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) {
        final token = ref.read(authTokenStateProvider);
        if (token != null && token.isNotEmpty) {
          options.headers['Authorization'] = 'Bearer $token';
        }
        handler.next(options);
      },
      onError: (error, handler) {
        if (error.response?.statusCode == 401) {
          ref.read(unauthorizedHandlerProvider)?.call();
        }
        handler.next(error);
      },
    ),
  );

  return dio;
});
