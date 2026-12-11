import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/theme/app_theme.dart';
import '../review/review_models.dart';
import '../review/review_repository.dart';
import '../scenario/scenario_providers.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final reviewSummaryAsync = ref.watch(reviewSummaryProvider);
    final streakDays =
        reviewSummaryAsync.asData?.value.dailyProgress.streakDays ?? 0;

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
          if (streakDays > 0)
            Padding(
              padding: const EdgeInsets.only(right: 16),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 5,
                ),
                decoration: BoxDecoration(
                  color: AppColors.brandAccentSoft,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Text(
                  '连续学习 $streakDays 天',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: AppColors.brandAccent,
                  ),
                ),
              ),
            ),
        ],
      ),
      body: RefreshIndicator(
        color: AppColors.brandPrimary,
        onRefresh: () async {
          ref.invalidate(reviewSummaryProvider);
          ref.invalidate(scenarioListProvider);
          await ref.read(reviewSummaryProvider.future);
        },
        child: reviewSummaryAsync.when(
          data: (summary) => _HomeContent(
            summary: summary,
            onOpenReview: () async {
              await context.push('/review');
              ref.invalidate(reviewSummaryProvider);
            },
            onContinueLesson: (lessonId) async {
              await context.push('/lessons/$lessonId');
              ref.invalidate(reviewSummaryProvider);
              ref.invalidate(scenarioListProvider);
            },
            onGoScenarios: () => context.go('/scenarios'),
            onGoKnowledge: () => context.go('/knowledge'),
          ),
          loading: () => ListView(
            padding: const EdgeInsets.fromLTRB(20, 48, 20, 32),
            children: const [
              Center(
                child: CircularProgressIndicator(
                  strokeWidth: 2.2,
                  color: AppColors.brandPrimary,
                ),
              ),
            ],
          ),
          error: (error, _) => ListView(
            padding: const EdgeInsets.fromLTRB(20, 24, 20, 32),
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        error.toString(),
                        style: const TextStyle(
                          fontSize: 13.5,
                          color: AppColors.dangerInk,
                        ),
                      ),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: () => ref.invalidate(reviewSummaryProvider),
                        child: const Text('重试加载'),
                      ),
                    ],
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

class _HomeContent extends StatelessWidget {
  const _HomeContent({
    required this.summary,
    required this.onOpenReview,
    required this.onContinueLesson,
    required this.onGoScenarios,
    required this.onGoKnowledge,
  });

  final ReviewSummaryData summary;
  final VoidCallback onOpenReview;
  final ValueChanged<String> onContinueLesson;
  final VoidCallback onGoScenarios;
  final VoidCallback onGoKnowledge;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
      children: [
        const Text(
          '今日任务',
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: AppColors.inkPrimary,
          ),
        ),
        const SizedBox(height: 10),
        _TodayReviewCard(
          summary: summary,
          onOpenReview: onOpenReview,
        ),
        const SizedBox(height: 14),
        if (summary.continueLesson != null)
          _ContinueLessonCard(
            lesson: summary.continueLesson!,
            onTap: () => onContinueLesson(summary.continueLesson!.lessonId),
          )
        else
          _StartScenarioPromptCard(onTap: onGoScenarios),
        const SizedBox(height: 24),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              '掌握概况',
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: AppColors.inkPrimary,
              ),
            ),
            TextButton(
              onPressed: onGoKnowledge,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                minimumSize: Size.zero,
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: const Text(
                '查看知识库',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppColors.brandPrimary,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        _MasteryOverviewGrid(
          summary: summary,
          onTapDue: onOpenReview,
          onTapKnowledge: onGoKnowledge,
        ),
      ],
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
    final remainingForToday =
        progress.remainingReviewCountToday < summary.dueCount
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
      actionLabel = '查看复习队列';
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
                    width: 36,
                    height: 36,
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
                      size: 20,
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
                            fontSize: 15.5,
                            fontWeight: FontWeight.w700,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          goalMet
                              ? '今日已完成 ${progress.completedReviewCountToday} / ${progress.dailyReviewLimit} 条复习'
                              : '待复习共 ${summary.dueCount} 条，今日目标 ${progress.dailyReviewLimit} 条',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.inkSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(
                  value: progress.progressRatio,
                  minHeight: 7,
                  backgroundColor: AppColors.surfaceMuted,
                  valueColor: AlwaysStoppedAnimation<Color>(
                    goalMet ? AppColors.successInk : AppColors.brandPrimary,
                  ),
                ),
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
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: primaryAction
                    ? FilledButton(
                        onPressed: onOpenReview,
                        child: Text(actionLabel),
                      )
                    : OutlinedButton(
                        onPressed: onOpenReview,
                        child: Text(actionLabel),
                      ),
              ),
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
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppColors.brandPrimarySoft,
                  borderRadius: BorderRadius.circular(11),
                ),
                child: const Icon(
                  Icons.play_lesson_rounded,
                  size: 21,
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
                  horizontal: 12,
                  vertical: 7,
                ),
                decoration: BoxDecoration(
                  color: AppColors.brandPrimarySoft,
                  borderRadius: BorderRadius.circular(18),
                ),
                child: const Text(
                  '继续学习',
                  style: TextStyle(
                    fontSize: 12.5,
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

class _StartScenarioPromptCard extends StatelessWidget {
  const _StartScenarioPromptCard({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppColors.brandPrimarySoft,
                  borderRadius: BorderRadius.circular(11),
                ),
                child: const Icon(
                  Icons.explore_rounded,
                  size: 21,
                  color: AppColors.brandPrimary,
                ),
              ),
              const SizedBox(width: 12),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '开启下一个学习场景',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: AppColors.inkPrimary,
                      ),
                    ),
                    SizedBox(height: 2),
                    Text(
                      '前往场景页秒开预置课程，或创建自定义场景',
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const Icon(
                Icons.chevron_right_rounded,
                color: AppColors.inkMuted,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MasteryOverviewGrid extends StatelessWidget {
  const _MasteryOverviewGrid({
    required this.summary,
    required this.onTapDue,
    required this.onTapKnowledge,
  });

  final ReviewSummaryData summary;
  final VoidCallback onTapDue;
  final VoidCallback onTapKnowledge;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: _OverviewStatCard(
                label: '到期复习',
                value: summary.dueCount,
                bg: AppColors.warningBg,
                ink: AppColors.warningInk,
                onTap: onTapDue,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _OverviewStatCard(
                label: '辅助待验证',
                value: summary.assistedCount,
                bg: AppColors.brandPrimarySoft,
                ink: AppColors.brandPrimary,
                onTap: onTapDue,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: _OverviewStatCard(
                label: '独立掌握',
                value: summary.independentCount,
                bg: AppColors.successBg,
                ink: AppColors.successInk,
                onTap: onTapKnowledge,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _OverviewStatCard(
                label: '长期巩固',
                value: summary.retainedCount,
                bg: AppColors.brandAccentSoft,
                ink: AppColors.brandAccent,
                onTap: onTapKnowledge,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _OverviewStatCard extends StatelessWidget {
  const _OverviewStatCard({
    required this.label,
    required this.value,
    required this.bg,
    required this.ink,
    required this.onTap,
  });

  final String label;
  final int value;
  final Color bg;
  final Color ink;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Row(
          children: [
            Expanded(
              child: Text(
                label,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: ink,
                ),
              ),
            ),
            Text(
              '$value',
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: ink,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
