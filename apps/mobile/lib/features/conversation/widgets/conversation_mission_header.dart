import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';
import '../conversation_models.dart';

class LockedScenarioExamView extends StatelessWidget {
  const LockedScenarioExamView({
    super.key,
    required this.scenario,
    required this.onBack,
  });

  final ScenarioExamBrief scenario;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final remaining =
        (scenario.totalLessonCount - scenario.passedLessonCount).clamp(0, 99);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  color: AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: const Icon(
                  Icons.lock_outline_rounded,
                  size: 26,
                  color: AppColors.inkSecondary,
                ),
              ),
              const SizedBox(height: 16),
              const Text(
                '场景综合大考尚未解锁',
                style: TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                '已通关 ${scenario.passedLessonCount} / ${scenario.totalLessonCount} 节小节，还差 $remaining 节小节通关考即可解锁本场景终极综合大考。',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 13.5,
                  color: AppColors.inkSecondary,
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: onBack,
                  child: const Text('返回学习路径'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class ConversationMissionHeader extends StatelessWidget {
  const ConversationMissionHeader({
    super.key,
    required this.session,
    required this.expanded,
    required this.onToggleExpanded,
    this.lesson,
    this.scenarioExam,
  });

  final ConversationSessionData session;
  final bool expanded;
  final VoidCallback onToggleExpanded;
  final ConversationLessonBrief? lesson;
  final ScenarioExamBrief? scenarioExam;

  @override
  Widget build(BuildContext context) {
    final isExam = session.isExam;
    final headerBg =
        isExam ? AppColors.brandPrimarySoft : AppColors.brandAccentSoft;
    final headerBorder =
        isExam ? const Color(0xFFD0DFEF) : const Color(0xFFCFFAFE);
    final badgeInk = isExam ? AppColors.brandPrimary : AppColors.brandAccent;
    final badgeText = session.isScenarioExam
        ? '场景综合大考 · 对方：${session.partnerRole}'
        : session.isLessonExam
            ? '小节通关考 · 对方：${session.partnerRole}'
            : '对方：${session.partnerRole}';

    return InkWell(
      onTap: onToggleExpanded,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
        decoration: BoxDecoration(
          color: headerBg,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: headerBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Flexible(
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      badgeText,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: badgeInk,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  '第 ${session.turnCount} / ${session.maxTurns} 轮',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: AppColors.inkSecondary,
                  ),
                ),
                const SizedBox(width: 4),
                Icon(
                  expanded
                      ? Icons.keyboard_arrow_up_rounded
                      : Icons.keyboard_arrow_down_rounded,
                  size: 18,
                  color: badgeInk,
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              session.sceneContextZh,
              maxLines: expanded ? 6 : 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 13,
                color: AppColors.inkPrimary,
                height: 1.4,
              ),
            ),
            if (isExam) ...[
              const SizedBox(height: 6),
              Text(
                '考场规则：禁看参考表达，整场最多 ${session.maxHints ?? 1} 次关键词提示（已用 ${session.hintCount} 次）',
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  color: AppColors.brandPrimary,
                ),
              ),
            ],
            if (expanded &&
                !session.isScenarioExam &&
                lesson?.goalDescription != null &&
                lesson!.goalDescription!.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(
                '任务目标：${lesson!.goalDescription!}',
                style: const TextStyle(
                  fontSize: 12,
                  color: AppColors.inkSecondary,
                  height: 1.4,
                ),
              ),
              if (lesson?.successCriteria != null &&
                  lesson!.successCriteria!.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  '通关标准：${lesson!.successCriteria!}',
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppColors.inkSecondary,
                    height: 1.4,
                  ),
                ),
              ],
            ],
            if (expanded &&
                session.isScenarioExam &&
                scenarioExam != null &&
                scenarioExam!.tasks.isNotEmpty) ...[
              const SizedBox(height: 8),
              const Text(
                '本场大考覆盖环节：',
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color: AppColors.brandPrimary,
                ),
              ),
              const SizedBox(height: 4),
              ...scenarioExam!.tasks.asMap().entries.map(
                    (entry) => Padding(
                      padding: const EdgeInsets.only(bottom: 3),
                      child: Text(
                        '${entry.key + 1}. ${entry.value.title}：${entry.value.goalDescription}',
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.inkSecondary,
                          height: 1.38,
                        ),
                      ),
                    ),
                  ),
            ],
          ],
        ),
      ),
    );
  }
}
