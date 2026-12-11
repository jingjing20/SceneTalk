import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import '../core/theme/app_theme.dart';
import '../features/review/review_repository.dart';
import '../features/scenario/scenario_providers.dart';

class KnowledgeTabRefreshTick extends Notifier<int> {
  @override
  int build() => 0;

  void bump() => state += 1;
}

final knowledgeTabRefreshTickProvider =
    NotifierProvider<KnowledgeTabRefreshTick, int>(
  KnowledgeTabRefreshTick.new,
);

class AppShell extends ConsumerWidget {
  const AppShell({
    super.key,
    required this.navigationShell,
  });

  final StatefulNavigationShell navigationShell;

  void _onSelectTab(WidgetRef ref, int index) {
    final isSameTab = index == navigationShell.currentIndex;
    navigationShell.goBranch(
      index,
      initialLocation: isSameTab,
    );

    switch (index) {
      case 0:
        ref.invalidate(reviewSummaryProvider);
      case 1:
        ref.invalidate(scenarioListProvider);
      case 2:
        ref.read(knowledgeTabRefreshTickProvider.notifier).bump();
      case 3:
        ref.invalidate(reviewSummaryProvider);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dueCount = ref.watch(reviewSummaryProvider).asData?.value.dueCount ?? 0;

    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: DecoratedBox(
        decoration: const BoxDecoration(
          color: AppColors.surface,
          border: Border(top: BorderSide(color: AppColors.border)),
        ),
        child: NavigationBar(
          selectedIndex: navigationShell.currentIndex,
          onDestinationSelected: (index) => _onSelectTab(ref, index),
          backgroundColor: AppColors.surface,
          surfaceTintColor: Colors.transparent,
          indicatorColor: AppColors.brandPrimarySoft,
          height: 64,
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          destinations: [
            NavigationDestination(
              icon: _BadgedIcon(
                icon: Icons.today_outlined,
                badgeCount: dueCount,
              ),
              selectedIcon: _BadgedIcon(
                icon: Icons.today_rounded,
                badgeCount: dueCount,
                selected: true,
              ),
              label: '首页',
            ),
            const NavigationDestination(
              icon: Icon(
                Icons.explore_outlined,
                color: AppColors.inkSecondary,
              ),
              selectedIcon: Icon(
                Icons.explore_rounded,
                color: AppColors.brandPrimary,
              ),
              label: '场景',
            ),
            const NavigationDestination(
              icon: Icon(
                Icons.menu_book_outlined,
                color: AppColors.inkSecondary,
              ),
              selectedIcon: Icon(
                Icons.menu_book_rounded,
                color: AppColors.brandPrimary,
              ),
              label: '知识库',
            ),
            const NavigationDestination(
              icon: Icon(
                Icons.person_outline_rounded,
                color: AppColors.inkSecondary,
              ),
              selectedIcon: Icon(
                Icons.person_rounded,
                color: AppColors.brandPrimary,
              ),
              label: '我的',
            ),
          ],
        ),
      ),
    );
  }
}

class _BadgedIcon extends StatelessWidget {
  const _BadgedIcon({
    required this.icon,
    required this.badgeCount,
    this.selected = false,
  });

  final IconData icon;
  final int badgeCount;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final iconWidget = Icon(
      icon,
      color: selected ? AppColors.brandPrimary : AppColors.inkSecondary,
    );
    if (badgeCount <= 0) {
      return iconWidget;
    }
    final label = badgeCount > 99 ? '99+' : '$badgeCount';
    return Badge(
      label: Text(label),
      backgroundColor: AppColors.dangerInk,
      textColor: Colors.white,
      child: iconWidget,
    );
  }
}
