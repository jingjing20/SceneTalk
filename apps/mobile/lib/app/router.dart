import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import '../features/auth/auth_controller.dart';
import '../features/auth/login_screen.dart';
import '../features/conversation/voice_roleplay_screen.dart';
import '../features/health/health_screen.dart';
import '../features/home/home_screen.dart';
import '../features/knowledge/knowledge_detail_screen.dart';
import '../features/knowledge/knowledge_hub_screen.dart';
import '../features/learning/lesson_learning_screen.dart';
import '../features/profile/profile_screen.dart';
import '../features/review/review_queue_screen.dart';
import '../features/scenario/create_scenario_screen.dart';
import '../features/scenario/scenario_detail_screen.dart';
import '../features/scenario/scenario_models.dart';
import '../features/scenario/scenarios_home_screen.dart';
import 'app_shell.dart';

class _RouterRefreshNotifier extends ChangeNotifier {
  void refresh() => notifyListeners();
}

final _rootNavigatorKey = GlobalKey<NavigatorState>(debugLabel: 'root');

final routerProvider = Provider<GoRouter>((ref) {
  final refreshNotifier = _RouterRefreshNotifier();
  ref.listen<AuthState>(authControllerProvider, (_, _) {
    refreshNotifier.refresh();
  });
  ref.onDispose(refreshNotifier.dispose);

  return GoRouter(
    navigatorKey: _rootNavigatorKey,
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
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) => const Scaffold(
          body: Center(child: CircularProgressIndicator(strokeWidth: 2)),
        ),
      ),
      GoRoute(
        path: '/login',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) => const LoginScreen(),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) {
          return AppShell(navigationShell: navigationShell);
        },
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/',
                builder: (context, state) => const HomeScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/scenarios',
                builder: (context, state) => const ScenariosHomeScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/knowledge',
                builder: (context, state) {
                  final tab = state.uri.queryParameters['tab'] ?? 'items';
                  return KnowledgeHubScreen(initialTab: tab);
                },
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/profile',
                builder: (context, state) => const ProfileScreen(),
              ),
            ],
          ),
        ],
      ),
      GoRoute(
        path: '/scenarios/new',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) {
          final preset = state.extra is ScenarioPreset
              ? state.extra as ScenarioPreset
              : null;
          return CreateScenarioScreen(initialPreset: preset);
        },
      ),
      GoRoute(
        path: '/scenarios/:scenarioId',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) {
          final scenarioId = state.pathParameters['scenarioId'] ?? '';
          return ScenarioDetailScreen(scenarioId: scenarioId);
        },
      ),
      GoRoute(
        path: '/scenarios/:scenarioId/exam',
        parentNavigatorKey: _rootNavigatorKey,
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
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) {
          final lessonId = state.pathParameters['lessonId'] ?? '';
          return LessonLearningScreen(lessonId: lessonId);
        },
      ),
      GoRoute(
        path: '/lessons/:lessonId/conversation',
        parentNavigatorKey: _rootNavigatorKey,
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
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) {
          final itemId = state.uri.queryParameters['itemId'];
          return ReviewQueueScreen(initialKnowledgeItemId: itemId);
        },
      ),
      GoRoute(
        path: '/knowledge/items/:knowledgeItemId',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) {
          final knowledgeItemId =
              state.pathParameters['knowledgeItemId'] ?? '';
          return KnowledgeDetailScreen(knowledgeItemId: knowledgeItemId);
        },
      ),
      GoRoute(
        path: '/health',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) => const HealthScreen(),
      ),
    ],
  );
});
