import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/network/api_client.dart';

enum AuthStatus { loading, authenticated, unauthenticated }

class AuthState {
  const AuthState({
    required this.status,
    this.token,
    this.email,
  });

  final AuthStatus status;
  final String? token;
  final String? email;

  bool get isAuthenticated =>
      status == AuthStatus.authenticated && token != null;
}

const _tokenKey = 'scenetalk_access_token';
const _emailKey = 'scenetalk_user_email';

class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() {
    Future.microtask(() {
      ref.read(unauthorizedHandlerProvider.notifier).setCallback(logout);
      _restoreSession();
    });
    return const AuthState(status: AuthStatus.loading);
  }

  Future<void> _restoreSession() async {
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString(_tokenKey);
    final email = prefs.getString(_emailKey);

    if (token != null && token.isNotEmpty) {
      ref.read(authTokenStateProvider.notifier).setToken(token);
      state = AuthState(
        status: AuthStatus.authenticated,
        token: token,
        email: email,
      );
      return;
    }

    ref.read(authTokenStateProvider.notifier).setToken(null);
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  Future<void> login({required String email, required String password}) async {
    final dio = ref.read(dioProvider);
    try {
      final response = await dio.post<Map<String, dynamic>>(
        '/auth/login',
        data: {'email': email.trim(), 'password': password},
      );
      final data = response.data ?? const <String, dynamic>{};
      final token = data['accessToken']?.toString();
      final user = data['user'] as Map<String, dynamic>?;
      final userEmail = user?['email']?.toString() ?? email.trim();

      if (token == null || token.isEmpty) {
        throw const ApiFailure(code: 'LOGIN_FAILED', message: '登录响应缺少凭证');
      }

      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_tokenKey, token);
      await prefs.setString(_emailKey, userEmail);

      ref.read(authTokenStateProvider.notifier).setToken(token);
      state = AuthState(
        status: AuthStatus.authenticated,
        token: token,
        email: userEmail,
      );
    } catch (error) {
      throw parseApiError(error);
    }
  }

  Future<void> logout() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    await prefs.remove(_emailKey);
    ref.read(authTokenStateProvider.notifier).setToken(null);
    state = const AuthState(status: AuthStatus.unauthenticated);
  }
}

final authControllerProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);
