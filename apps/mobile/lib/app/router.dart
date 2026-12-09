import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import '../features/auth/auth_controller.dart';
import '../features/auth/login_screen.dart';
import '../features/conversation/voice_roleplay_screen.dart';
import '../features/health/health_screen.dart';
import '../features/knowledge/knowledge_detail_screen.dart';
import '../features/knowledge/knowledge_hub_screen.dart';
import '../features/learning/lesson_learning_screen.dart';
import '../features/review/review_queue_screen.dart';
import '../features/scenario/create_scenario_screen.dart';
import '../features/scenario/scenario_detail_screen.dart';
import '../features/scenario/scenario_models.dart';
import '../features/scenario/scenarios_home_screen.dart';

class _RouterRefreshNotifier extends ChangeNotifier {
  void refresh() => notifyListeners();
}

final routerProvider = Provider<GoRouter>((ref) {
  final refreshNotifier = _RouterRefreshNotifier();
  ref.listen<AuthState>(authControllerProvider, (_, _) {
    refreshNotifier.refresh();
  });
  ref.onDispose(refreshNotifier.dispose);

  return GoRouter(
    initialLocation: '/',
    refreshListenable: refreshNotifier,
    redirect: (context, state) {
      final authState = ref.read(authControllerProvider);
      final location = state.matchedLocation;

      if (authState.status == AuthStatus.loading) {
        return location == '/splash' ? null : '/splash';
      }

      if (!authState.isAuthenticated) {
        return location == '/login' ? null : '/login';
      }

      if (location == '/login' || location == '/splash') {
        return '/';
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/splash',
        builder: (context, state) => const Scaffold(
          body: Center(child: CircularProgressIndicator(strokeWidth: 2)),
        ),
      ),
      GoRoute(
        path: '/login',
        builder: (context, state) => const LoginScreen(),
      ),
      GoRoute(
        path: '/',
        builder: (context, state) => const ScenariosHomeScreen(),
      ),
      GoRoute(
        path: '/scenarios/new',
        builder: (context, state) {
          final preset = state.extra is ScenarioPreset
              ? state.extra as ScenarioPreset
              : null;
          return CreateScenarioScreen(initialPreset: preset);
        },
      ),
      GoRoute(
        path: '/scenarios/:scenarioId',
        builder: (context, state) {
          final scenarioId = state.pathParameters['scenarioId'] ?? '';
          return ScenarioDetailScreen(scenarioId: scenarioId);
        },
      ),
      GoRoute(
        path: '/scenarios/:scenarioId/exam',
        builder: (context, state) {
          final scenarioId = state.pathParameters['scenarioId'] ?? '';
          return VoiceRoleplayScreen(
            scenarioId: scenarioId,
            mode: 'scenario_exam',
          );
        },
      ),
      GoRoute(
        path: '/lessons/:lessonId',
        builder: (context, state) {
          final lessonId = state.pathParameters['lessonId'] ?? '';
          return LessonLearningScreen(lessonId: lessonId);
        },
      ),
      GoRoute(
        path: '/lessons/:lessonId/conversation',
        builder: (context, state) {
          final lessonId = state.pathParameters['lessonId'] ?? '';
          final mode = state.uri.queryParameters['mode'] == 'lesson_exam'
              ? 'lesson_exam'
              : 'practice';
          return VoiceRoleplayScreen(lessonId: lessonId, mode: mode);
        },
      ),
      GoRoute(
        path: '/review',
        builder: (context, state) {
          final itemId = state.uri.queryParameters['itemId'];
          return ReviewQueueScreen(initialKnowledgeItemId: itemId);
        },
      ),
      GoRoute(
        path: '/knowledge',
        builder: (context, state) {
          final tab = state.uri.queryParameters['tab'] ?? 'items';
          return KnowledgeHubScreen(initialTab: tab);
        },
      ),
      GoRoute(
        path: '/knowledge/items/:knowledgeItemId',
        builder: (context, state) {
          final knowledgeItemId = state.pathParameters['knowledgeItemId'] ?? '';
          return KnowledgeDetailScreen(knowledgeItemId: knowledgeItemId);
        },
      ),
      GoRoute(
        path: '/health',
        builder: (context, state) => const HealthScreen(),
      ),
    ],
  );
});
