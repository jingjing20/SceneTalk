import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../auth/auth_controller.dart';
import '../profile/profile_provider.dart';
import '../profile/profile_sheet.dart';
import '../review/review_models.dart';
import '../review/review_repository.dart';
import 'scenario_models.dart';
import 'scenario_providers.dart';
import 'scenario_repository.dart';

class ScenariosHomeScreen extends ConsumerStatefulWidget {
  const ScenariosHomeScreen({super.key});

  @override
  ConsumerState<ScenariosHomeScreen> createState() =>
      _ScenariosHomeScreenState();
}

class _ScenariosHomeScreenState extends ConsumerState<ScenariosHomeScreen> {
  static const _uuid = Uuid();
  String? _openingPresetCode;

  Future<void> _openPresetDirectly(ScenarioPreset preset) async {
    if (_openingPresetCode != null) return;

    final existingScenarios =
        ref.read(scenarioListProvider).asData?.value ?? const <ScenarioSummary>[];
    ScenarioSummary? existing;
    for (final item in existingScenarios) {
      if (item.presetCode == preset.presetCode) {
        existing = item;
        break;
      }
    }

    if (existing != null) {
      await context.push('/scenarios/${existing.id}');
      if (mounted) {
        ref.invalidate(scenarioListProvider);
        ref.invalidate(reviewSummaryProvider);
      }
      return;
    }

    setState(() => _openingPresetCode = preset.presetCode);
    try {
      final created = await ref.read(scenarioRepositoryProvider).createScenario(
            rawInput: preset.defaultInput,
            presetCode: preset.presetCode,
            idempotencyKey: 'preset-${preset.presetCode}-${_uuid.v4()}',
          );
      if (!mounted) return;
      setState(() => _openingPresetCode = null);
      ref.invalidate(scenarioListProvider);
      ref.invalidate(reviewSummaryProvider);
      await context.push('/scenarios/${created.scenarioId}');
      if (mounted) {
        ref.invalidate(scenarioListProvider);
        ref.invalidate(reviewSummaryProvider);
      }
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() => _openingPresetCode = null);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final presetsAsync = ref.watch(scenarioPresetsProvider);
    final scenariosAsync = ref.watch(scenarioListProvider);
    final profileAsync = ref.watch(profileProvider);
    final reviewSummaryAsync = ref.watch(reviewSummaryProvider);

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 20,
        title: const Text(
          'SceneTalk',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.4,
          ),
        ),
        actions: [
          profileAsync.when(
            data: (profile) => Padding(
              padding: const EdgeInsets.only(right: 4),
              child: InkWell(
                onTap: () => _openProfileSheet(context, profile),
                borderRadius: BorderRadius.circular(20),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.brandPrimarySoft,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.tune_rounded,
                        size: 14,
                        color: AppColors.brandPrimary,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        profile.levelLabel,
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: AppColors.brandPrimary,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            loading: () => const SizedBox.shrink(),
            error: (_, _) => const SizedBox.shrink(),
          ),
          IconButton(
            tooltip: '退出登录',
            onPressed: () => ref.read(authControllerProvider.notifier).logout(),
            icon: const Icon(
              Icons.logout_rounded,
              size: 20,
              color: AppColors.inkSecondary,
            ),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: RefreshIndicator(
        color: AppColors.brandPrimary,
        onRefresh: () async {
          ref.invalidate(scenarioPresetsProvider);
          ref.invalidate(scenarioListProvider);
          ref.invalidate(reviewSummaryProvider);
          await Future.wait([
            ref.read(scenarioPresetsProvider.future),
            ref.read(scenarioListProvider.future),
            ref.read(reviewSummaryProvider.future),
          ]);
        },
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 108),
          children: [
            reviewSummaryAsync.when(
              data: (summary) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: _TodayReviewCard(
                      summary: summary,
                      onOpenReview: () async {
                        await context.push('/review');
                        ref.invalidate(reviewSummaryProvider);
                      },
                    ),
                  ),
                  if (summary.continueLesson != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: _ContinueLessonCard(
                        lesson: summary.continueLesson!,
                        onTap: () async {
                          await context.push(
                            '/lessons/${summary.continueLesson!.lessonId}',
                          );
                          if (mounted) {
                            ref.invalidate(scenarioListProvider);
                            ref.invalidate(reviewSummaryProvider);
                          }
                        },
                      ),
                    ),
                ],
              ),
              loading: () => const SizedBox.shrink(),
              error: (_, _) => const SizedBox.shrink(),
            ),
            Padding(
              padding: const EdgeInsets.only(bottom: 22),
              child: _KnowledgeQuickEntryRow(
                totalKnowledgeCount:
                    reviewSummaryAsync.asData?.value.totalKnowledgeCount,
                onOpenKnowledge: () async {
                  await context.push('/knowledge?tab=items');
                  ref.invalidate(reviewSummaryProvider);
                },
                onOpenErrors: () async {
                  await context.push('/knowledge?tab=errors');
                  ref.invalidate(reviewSummaryProvider);
                },
              ),
            ),
            const Text(
              '高频场景快速开始',
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 4),
            const Text(
              '内置精品路径与全课教材，点击即可秒开学习；也可自定义任意场景',
              style: TextStyle(fontSize: 13, color: AppColors.inkSecondary),
            ),
            const SizedBox(height: 14),
            presetsAsync.when(
              data: (presets) => SizedBox(
                height: 148,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: presets.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 12),
                  itemBuilder: (context, index) {
                    final preset = presets[index];
                    return _PresetCard(
                      preset: preset,
                      loading: _openingPresetCode == preset.presetCode,
                      onTap: () => _openPresetDirectly(preset),
                    );
                  },
                ),
              ),
              loading: () => const SizedBox(
                height: 148,
                child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
              ),
              error: (error, _) => _InlineErrorCard(
                message: error.toString(),
                onRetry: () => ref.invalidate(scenarioPresetsProvider),
              ),
            ),
            const SizedBox(height: 28),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text(
                  '我的学习场景',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                scenariosAsync.maybeWhen(
                  data: (list) => Text(
                    '共 ${list.length} 个',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.inkMuted,
                    ),
                  ),
                  orElse: () => const SizedBox.shrink(),
                ),
              ],
            ),
            const SizedBox(height: 12),
            scenariosAsync.when(
              data: (scenarios) {
                if (scenarios.isEmpty) {
                  return _EmptyScenarioCard(
                    onCreate: () => context.push('/scenarios/new'),
                  );
                }
                return Column(
                  children: scenarios
                      .map(
                        (item) => Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: _ScenarioCard(
                            scenario: item,
                            onTap: () async {
                              await context.push('/scenarios/${item.id}');
                              ref.invalidate(scenarioListProvider);
                              ref.invalidate(reviewSummaryProvider);
                            },
                            onDelete: () =>
                                _confirmAndDeleteScenario(context, ref, item),
                          ),
                        ),
                      )
                      .toList(),
                );
              },
              loading: () => const Padding(
                padding: EdgeInsets.symmetric(vertical: 40),
                child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
              ),
              error: (error, _) => _InlineErrorCard(
                message: error.toString(),
                onRetry: () => ref.invalidate(scenarioListProvider),
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: SafeArea(
        child: Container(
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 14),
          decoration: const BoxDecoration(
            color: AppColors.canvas,
            border: Border(top: BorderSide(color: AppColors.border)),
          ),
          child: FilledButton.icon(
            onPressed: () => context.push('/scenarios/new'),
            icon: const Icon(Icons.add_rounded, size: 20),
            label: const Text('创建自定义场景'),
          ),
        ),
      ),
    );
  }

  void _openProfileSheet(BuildContext context, UserProfileData profile) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => ProfileSheet(initial: profile),
    );
  }

  Future<void> _confirmAndDeleteScenario(
    BuildContext context,
    WidgetRef ref,
    ScenarioSummary scenario,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('删除学习场景'),
        content: Text(
          '确定删除「${scenario.title}」吗？\n\n删除后将从我的学习场景列表移除，你已学过的个人知识点和复习记录仍会保留。',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('取消'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text(
              '删除',
              style: TextStyle(
                color: AppColors.dangerInk,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );

    if (confirmed != true || !context.mounted) return;

    try {
      await ref.read(scenarioRepositoryProvider).deleteScenario(scenario.id);
      ref.invalidate(scenarioListProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('已删除「${scenario.title}」')),
        );
      }
    } on ApiFailure catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error.message)),
        );
      }
    }
  }
}

class _PresetCard extends StatelessWidget {
  const _PresetCard({
    required this.preset,
    required this.onTap,
    this.loading = false,
  });

  final ScenarioPreset preset;
  final VoidCallback onTap;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 204,
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: loading ? null : onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Container(
                      width: 34,
                      height: 34,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: AppColors.brandPrimarySoft,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: loading
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: AppColors.brandPrimary,
                              ),
                            )
                          : Icon(
                              _iconForPreset(preset.presetCode),
                              size: 18,
                              color: AppColors.brandPrimary,
                            ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: preset.hasPrebuiltBundle
                            ? AppColors.successBg
                            : AppColors.surfaceMuted,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        preset.hasPrebuiltBundle &&
                                preset.prebuiltLessonCount > 0
                            ? '秒开 · ${preset.prebuiltLessonCount} 课'
                            : preset.category,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: preset.hasPrebuiltBundle
                              ? AppColors.successInk
                              : AppColors.inkSecondary,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Text(
                  preset.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  preset.defaultInput,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppColors.inkSecondary,
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  IconData _iconForPreset(String code) {
    switch (code) {
      case 'restaurant_ordering':
        return Icons.restaurant_rounded;
      case 'hotel_checkin':
        return Icons.hotel_rounded;
      case 'attraction_and_transit_tickets':
        return Icons.confirmation_number_rounded;
      default:
        return Icons.chat_bubble_outline_rounded;
    }
  }
}

class _ScenarioCard extends StatelessWidget {
  const _ScenarioCard({
    required this.scenario,
    required this.onTap,
    required this.onDelete,
  });

  final ScenarioSummary scenario;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final isReady = scenario.latestPathStatus == 'succeeded';
    final isCleared = scenario.isScenarioCleared;
    final isReadyForExam = scenario.isReadyForCapstoneExam;
    final progressColor = isCleared
        ? AppColors.successInk
        : isReadyForExam
            ? AppColors.warningInk
            : AppColors.brandPrimary;

    final String subtitleText;
    if (isReady && scenario.lessonCount > 0) {
      if (isCleared) {
        subtitleText = '全部小节与场景综合大考均已通关';
      } else if (isReadyForExam) {
        subtitleText = '全部小节已通关，点击参加场景综合大考';
      } else if (scenario.nextLessonTitle != null &&
          scenario.nextLessonTitle!.isNotEmpty) {
        subtitleText = '下一课：${scenario.nextLessonTitle}';
      } else {
        subtitleText = '共 ${scenario.lessonCount} 节课程，点击开始学习';
      }
    } else if (scenario.latestPathStatus == 'pending') {
      subtitleText = '正在为你规划学习路径，点进可查看进度';
    } else {
      subtitleText = '路径生成未完成，点击进入重新生成';
    }

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 18, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(
                    child: Text(
                      scenario.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 16.5,
                        fontWeight: FontWeight.w700,
                        color: AppColors.inkPrimary,
                        letterSpacing: -0.2,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  _StatusBadge(
                    status: scenario.latestPathStatus,
                    isScenarioCleared: isCleared,
                    isReadyForCapstoneExam: isReadyForExam,
                  ),
                  const SizedBox(width: 2),
                  PopupMenuButton<String>(
                    tooltip: '更多操作',
                    padding: EdgeInsets.zero,
                    iconSize: 18,
                    constraints: const BoxConstraints(
                      minWidth: 28,
                      minHeight: 28,
                    ),
                    icon: const Icon(
                      Icons.more_horiz_rounded,
                      color: AppColors.inkMuted,
                    ),
                    onSelected: (value) {
                      if (value == 'delete') {
                        onDelete();
                      }
                    },
                    itemBuilder: (_) => const [
                      PopupMenuItem<String>(
                        value: 'delete',
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.delete_outline_rounded,
                              size: 18,
                              color: AppColors.dangerInk,
                            ),
                            SizedBox(width: 8),
                            Text(
                              '删除场景',
                              style: TextStyle(
                                color: AppColors.dangerInk,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              if (isReady && scenario.lessonCount > 0) ...[
                const SizedBox(height: 14),
                Row(
                  children: [
                    Icon(
                      isCleared
                          ? Icons.workspace_premium_rounded
                          : isReadyForExam
                              ? Icons.flag_rounded
                              : Icons.menu_book_rounded,
                      size: 14,
                      color: progressColor,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      '已通关 ${scenario.completedLessonCount} / ${scenario.lessonCount} 课',
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkPrimary,
                      ),
                    ),
                    const Spacer(),
                    Text(
                      '${scenario.progressPercent}%',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: progressColor,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(999),
                  child: LinearProgressIndicator(
                    value: scenario.progressRatio,
                    minHeight: 7,
                    backgroundColor: AppColors.border,
                    valueColor: AlwaysStoppedAnimation<Color>(progressColor),
                  ),
                ),
              ],
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      subtitleText,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: AppColors.inkSecondary,
                        height: 1.35,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Text(
                    _formatTime(scenario.updatedAt),
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.inkMuted,
                    ),
                  ),
                  const SizedBox(width: 2),
                  const Icon(
                    Icons.chevron_right_rounded,
                    color: AppColors.inkMuted,
                    size: 18,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  String _formatTime(DateTime dateTime) {
    final local = dateTime.toLocal();
    final diff = DateTime.now().difference(local);
    if (diff.inMinutes < 1) return '刚刚更新';
    if (diff.inHours < 1) return '${diff.inMinutes} 分钟前';
    if (diff.inDays < 1) return '${diff.inHours} 小时前';
    return '${local.month}月${local.day}日';
  }
}

class _StatusBadge extends StatelessWidget {
  const _StatusBadge({
    required this.status,
    this.isScenarioCleared = false,
    this.isReadyForCapstoneExam = false,
  });

  final String? status;
  final bool isScenarioCleared;
  final bool isReadyForCapstoneExam;

  @override
  Widget build(BuildContext context) {
    final (label, bg, fg) = isScenarioCleared
        ? ('已通关', AppColors.successBg, AppColors.successInk)
        : isReadyForCapstoneExam
            ? ('待大考', AppColors.warningBg, AppColors.warningInk)
            : switch (status) {
                'succeeded' => (
                    '学习中',
                    AppColors.brandPrimarySoft,
                    AppColors.brandPrimary,
                  ),
                'pending' => ('生成中', AppColors.warningBg, AppColors.warningInk),
                'failed' => ('生成失败', AppColors.dangerBg, AppColors.dangerInk),
                _ => ('待规划', AppColors.surfaceMuted, AppColors.inkSecondary),
              };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: fg,
        ),
      ),
    );
  }
}

class _EmptyScenarioCard extends StatelessWidget {
  const _EmptyScenarioCard({required this.onCreate});

  final VoidCallback onCreate;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 32),
        child: Column(
          children: [
            Container(
              width: 48,
              height: 48,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: AppColors.surfaceMuted,
                borderRadius: BorderRadius.circular(14),
              ),
              child: const Icon(
                Icons.route_rounded,
                color: AppColors.brandPrimary,
                size: 24,
              ),
            ),
            const SizedBox(height: 14),
            const Text(
              '还没有学习场景',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 6),
            const Text(
              '选一个上方高频预设，或者用自然语言描述你即将面对的英文沟通场景，AI 会拆解成可实战的课程路径。',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 13,
                color: AppColors.inkSecondary,
                height: 1.5,
              ),
            ),
            const SizedBox(height: 18),
            OutlinedButton(
              onPressed: onCreate,
              child: const Text('立即创建第一个场景'),
            ),
          ],
        ),
      ),
    );
  }
}

class _InlineErrorCard extends StatelessWidget {
  const _InlineErrorCard({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            Expanded(
              child: Text(
                message,
                style: const TextStyle(
                  fontSize: 13,
                  color: AppColors.dangerInk,
                ),
              ),
            ),
            TextButton(
              onPressed: onRetry,
              child: const Text('重试'),
            ),
          ],
        ),
      ),
    );
  }
}

class _TodayReviewCard extends StatelessWidget {
  const _TodayReviewCard({
    required this.summary,
    required this.onOpenReview,
  });

  final ReviewSummaryData summary;
  final VoidCallback onOpenReview;

  @override
  Widget build(BuildContext context) {
    final progress = summary.dailyProgress;
    final hasDue = summary.dueCount > 0;
    final goalMet = progress.dailyReviewGoalMet;
    final remainingForToday = progress.remainingReviewCountToday < summary.dueCount
        ? progress.remainingReviewCountToday
        : summary.dueCount;

    final String title;
    final String actionLabel;
    final bool primaryAction;
    if (!goalMet) {
      title =
          '今日复习 ${progress.completedReviewCountToday} / ${progress.dailyReviewLimit}';
      actionLabel = '开始今日复习（剩余 $remainingForToday 条）';
      primaryAction = true;
    } else if (!hasDue) {
      title = '今日复习已全部清空';
      actionLabel = '查看掌握概况';
      primaryAction = false;
    } else {
      title = '今日复习目标已达成';
      actionLabel = '继续加练（还有 ${summary.dueCount} 条到期）';
      primaryAction = false;
    }

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onOpenReview,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 34,
                    height: 34,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: goalMet
                          ? AppColors.successBg
                          : AppColors.warningBg,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(
                      goalMet
                          ? Icons.verified_outlined
                          : Icons.refresh_rounded,
                      size: 19,
                      color: goalMet
                          ? AppColors.successInk
                          : AppColors.warningInk,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '独立掌握 ${summary.masteredCount} · 辅助待验证 ${summary.assistedCount} · 总计 ${summary.totalKnowledgeCount}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.inkSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (progress.streakDays > 0)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.brandAccentSoft,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Text(
                        '连续 ${progress.streakDays} 天',
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: AppColors.brandAccent,
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(
                  value: progress.progressRatio,
                  minHeight: 6,
                  backgroundColor: AppColors.surfaceMuted,
                  valueColor: AlwaysStoppedAnimation<Color>(
                    goalMet ? AppColors.successInk : AppColors.brandPrimary,
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      goalMet
                          ? '今日已完成 ${progress.completedReviewCountToday} / ${progress.dailyReviewLimit} 条复习'
                          : '待复习共 ${summary.dueCount} 条，今日目标 ${progress.dailyReviewLimit} 条',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 11,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: primaryAction
                          ? AppColors.brandPrimary
                          : AppColors.surfaceMuted,
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: Text(
                      actionLabel,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: primaryAction
                            ? Colors.white
                            : AppColors.inkPrimary,
                      ),
                    ),
                  ),
                ],
              ),
              if (summary.topDueItems.isNotEmpty) ...[
                const SizedBox(height: 12),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: summary.topDueItems.take(2).map((item) {
                    return Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.canvas,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppColors.border),
                      ),
                      child: Text(
                        '${item.expression} · ${reviewPriorityLabel(item.priorityReason)}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11.5,
                          color: AppColors.inkSecondary,
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _ContinueLessonCard extends StatelessWidget {
  const _ContinueLessonCard({
    required this.lesson,
    required this.onTap,
  });

  final ContinueLessonData lesson;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final statusSubtitle = lesson.isInProgress
        ? '进行中 · ${lessonSectionLabel(lesson.lastSection)}'
        : '下一节待开始';

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(15),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppColors.brandPrimarySoft,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(
                  Icons.play_lesson_rounded,
                  size: 20,
                  color: AppColors.brandPrimary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            lesson.scenarioTitle,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w600,
                              color: AppColors.brandPrimary,
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          '第 ${lesson.lessonOrder}/${lesson.totalLessons} 课',
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: AppColors.inkMuted,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      lesson.lessonTitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: AppColors.inkPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      statusSubtitle,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 11,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: AppColors.brandPrimarySoft,
                  borderRadius: BorderRadius.circular(18),
                ),
                child: const Text(
                  '继续学习',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: AppColors.brandPrimary,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _KnowledgeQuickEntryRow extends StatelessWidget {
  const _KnowledgeQuickEntryRow({
    required this.totalKnowledgeCount,
    required this.onOpenKnowledge,
    required this.onOpenErrors,
  });

  final int? totalKnowledgeCount;
  final VoidCallback onOpenKnowledge;
  final VoidCallback onOpenErrors;

  @override
  Widget build(BuildContext context) {
    final knowledgeSubtitle = totalKnowledgeCount != null && totalKnowledgeCount! > 0
        ? '已沉淀 $totalKnowledgeCount 条表达'
        : '查看已学表达与证据';

    return Row(
      children: [
        Expanded(
          child: _QuickEntryTile(
            icon: Icons.menu_book_rounded,
            iconBg: AppColors.brandPrimarySoft,
            iconColor: AppColors.brandPrimary,
            title: '个人知识库',
            subtitle: knowledgeSubtitle,
            onTap: onOpenKnowledge,
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _QuickEntryTile(
            icon: Icons.edit_note_rounded,
            iconBg: AppColors.dangerBg,
            iconColor: AppColors.dangerInk,
            title: '错题本',
            subtitle: '错因对照与语音复验',
            onTap: onOpenErrors,
          ),
        ),
      ],
    );
  }
}

class _QuickEntryTile extends StatelessWidget {
  const _QuickEntryTile({
    required this.icon,
    required this.iconBg,
    required this.iconColor,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final Color iconBg;
  final Color iconColor;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
          child: Row(
            children: [
              Container(
                width: 34,
                height: 34,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 19, color: iconColor),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: AppColors.inkPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
