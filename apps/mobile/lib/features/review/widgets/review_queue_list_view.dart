import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';
import '../review_models.dart';

class ReviewQueueListView extends StatelessWidget {
  const ReviewQueueListView({
    super.key,
    required this.queue,
    required this.showMasteredSection,
    required this.onRefresh,
    required this.onStartDailySession,
    required this.onStartReviewList,
    required this.onToggleMasteredSection,
  });

  final ReviewQueueData queue;
  final bool showMasteredSection;
  final Future<void> Function() onRefresh;
  final VoidCallback onStartDailySession;
  final ValueChanged<List<ReviewQueueItemData>> onStartReviewList;
  final VoidCallback onToggleMasteredSection;

  @override
  Widget build(BuildContext context) {
    final plan = queue.dailyPlan;
    final hasSessionBatch = plan.sessionItemIds.isNotEmpty;

    return RefreshIndicator(
      color: AppColors.brandPrimary,
      onRefresh: onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 36),
        children: [
          _DailyProgressBanner(plan: plan),
          const SizedBox(height: 12),
          _ReviewStatsGrid(stats: queue.stats),
          const SizedBox(height: 16),
          if (queue.dueItems.isNotEmpty && hasSessionBatch) ...[
            FilledButton.icon(
              onPressed: onStartDailySession,
              icon: const Icon(Icons.play_arrow_rounded, size: 20),
              label: Text(
                plan.goalMet
                    ? '继续加练（本批 ${plan.sessionItemIds.length} 题）'
                    : '开始今日复习（${plan.sessionItemIds.length} 题）',
              ),
            ),
            const SizedBox(height: 20),
            const Text(
              '待复习队列（按薄弱优先级排序）',
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 10),
            ...queue.dueItems.map(
              (item) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _ReviewItemCard(
                  item: item,
                  onTap: () => onStartReviewList([item]),
                ),
              ),
            ),
          ] else ...[
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: AppColors.successBg,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(
                      Icons.check_circle_outline_rounded,
                      size: 24,
                      color: AppColors.successInk,
                    ),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    '当前没有待复习表达',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    '在课程中完成主动练习或语音陪练后，答错或借助提示通过的表达会自动汇总到这里等待无提示复验。',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      color: AppColors.inkSecondary,
                      height: 1.5,
                    ),
                  ),
                ],
              ),
            ),
          ],
          if (queue.masteredItems.isNotEmpty) ...[
            const SizedBox(height: 18),
            InkWell(
              onTap: onToggleMasteredSection,
              borderRadius: BorderRadius.circular(12),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.verified_outlined,
                      size: 18,
                      color: AppColors.successInk,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '已独立掌握（可提前复验，${queue.masteredItems.length} 条）',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppColors.inkPrimary,
                        ),
                      ),
                    ),
                    Icon(
                      showMasteredSection
                          ? Icons.keyboard_arrow_up_rounded
                          : Icons.keyboard_arrow_down_rounded,
                      color: AppColors.inkMuted,
                    ),
                  ],
                ),
              ),
            ),
            if (showMasteredSection) ...[
              const SizedBox(height: 10),
              ...queue.masteredItems.map(
                (item) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: _ReviewItemCard(
                    item: item,
                    onTap: () => onStartReviewList([item]),
                  ),
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }
}

class _DailyProgressBanner extends StatelessWidget {
  const _DailyProgressBanner({required this.plan});

  final DailyReviewPlanData plan;

  @override
  Widget build(BuildContext context) {
    final badgeBg =
        plan.goalMet ? AppColors.successBg : AppColors.brandPrimarySoft;
    final badgeInk =
        plan.goalMet ? AppColors.successInk : AppColors.brandPrimary;
    final statusLabel = plan.goalMet
        ? (plan.totalDueCount == 0 ? '今日已清空' : '今日目标已达成')
        : '还差 ${plan.remainingLimit} 条达标';

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                '今日复习 ${plan.completedTodayCount} / ${plan.dailyLimit}',
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                ),
              ),
              const Spacer(),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: badgeBg,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  statusLabel,
                  style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w700,
                    color: badgeInk,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: plan.progressRatio,
              minHeight: 6,
              backgroundColor: AppColors.surfaceMuted,
              valueColor: AlwaysStoppedAnimation<Color>(
                plan.goalMet ? AppColors.successInk : AppColors.brandPrimary,
              ),
            ),
          ),
          if (plan.totalDueCount > plan.sessionItemIds.length) ...[
            const SizedBox(height: 8),
            Text(
              '当前共 ${plan.totalDueCount} 条到期，本批已按优先级与听/说交替编排 ${plan.sessionItemIds.length} 题',
              style: const TextStyle(
                fontSize: 11.5,
                color: AppColors.inkSecondary,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _ReviewStatsGrid extends StatelessWidget {
  const _ReviewStatsGrid({required this.stats});

  final ReviewQueueStats stats;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: _MiniStatTile(
            count: stats.dueCount,
            label: '待复习',
            bg: AppColors.warningBg,
            ink: AppColors.warningInk,
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: _MiniStatTile(
            count: stats.assistedCount,
            label: '辅助通过',
            bg: AppColors.brandPrimarySoft,
            ink: AppColors.brandPrimary,
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: _MiniStatTile(
            count: stats.independentCount,
            label: '独立掌握',
            bg: AppColors.successBg,
            ink: AppColors.successInk,
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: _MiniStatTile(
            count: stats.retainedCount,
            label: '长期巩固',
            bg: AppColors.brandAccentSoft,
            ink: AppColors.brandAccent,
          ),
        ),
      ],
    );
  }
}

class _MiniStatTile extends StatelessWidget {
  const _MiniStatTile({
    required this.count,
    required this.label,
    required this.bg,
    required this.ink,
  });

  final int count;
  final String label;
  final Color bg;
  final Color ink;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        children: [
          Text(
            '$count',
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w800,
              color: ink,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: ink,
            ),
          ),
        ],
      ),
    );
  }
}

class _ReviewItemCard extends StatelessWidget {
  const _ReviewItemCard({
    required this.item,
    required this.onTap,
  });

  final ReviewQueueItemData item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final (reasonBg, reasonInk) = switch (item.priorityReason) {
      'recent_error' => (AppColors.dangerBg, AppColors.dangerInk),
      'needs_independent' => (AppColors.warningBg, AppColors.warningInk),
      'mastered' => (AppColors.successBg, AppColors.successInk),
      _ => (AppColors.brandAccentSoft, AppColors.brandAccent),
    };

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(15),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  if (item.isListeningIntent) ...[
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.brandPrimarySoft,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: const Text(
                        '听懂对方',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: AppColors.brandPrimary,
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                  ],
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: reasonBg,
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      reviewPriorityLabel(item.priorityReason),
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: reasonInk,
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceMuted,
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      masteryStateLabel(item.masteryState),
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                  ),
                  const Spacer(),
                  const Icon(
                    Icons.chevron_right_rounded,
                    size: 18,
                    color: AppColors.inkMuted,
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                item.expression,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                item.meaningZh,
                style: const TextStyle(
                  fontSize: 13.5,
                  color: AppColors.inkSecondary,
                ),
              ),
              if (item.sourceLessonTitle != null &&
                  item.sourceLessonTitle!.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  '来源：${item.sourceLessonTitle}',
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: AppColors.inkMuted,
                  ),
                ),
              ],
              if (item.latestError != null) ...[
                const SizedBox(height: 8),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 7,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.canvas,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Text(
                    '上次错因：${item.latestError!.wrongText} -> ${item.latestError!.correctedText}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.inkSecondary,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
