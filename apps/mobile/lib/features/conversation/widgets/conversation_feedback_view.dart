import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';
import '../conversation_models.dart';
import 'conversation_turn_bubble.dart';

class ConversationFeedbackView extends StatelessWidget {
  const ConversationFeedbackView({
    super.key,
    required this.session,
    required this.lesson,
    required this.lessonId,
    required this.speakingKey,
    required this.showTranscript,
    required this.revealedTranslationIds,
    required this.onToggleTranscript,
    required this.onSpeakLine,
    required this.onToggleTranslation,
    required this.onRestart,
    required this.onOpenNextLesson,
    required this.onSwitchToPractice,
    required this.onSwitchToLessonExam,
    required this.onBack,
  });

  final ConversationSessionData session;
  final ConversationLessonBrief? lesson;
  final String? lessonId;
  final String? speakingKey;
  final bool showTranscript;
  final Set<String> revealedTranslationIds;
  final VoidCallback onToggleTranscript;
  final void Function(String key, String text) onSpeakLine;
  final ValueChanged<String> onToggleTranslation;
  final VoidCallback onRestart;
  final ValueChanged<String> onOpenNextLesson;
  final VoidCallback onSwitchToPractice;
  final VoidCallback onSwitchToLessonExam;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final feedback = session.summaryFeedback!;
    final isExam = session.isExam;
    final examPassed = session.passed == true;

    final (bannerBg, bannerBorder, bannerInk, bannerTitle) = isExam
        ? (examPassed
            ? (
                AppColors.successBg,
                const Color(0xFFA6F4C5),
                AppColors.successInk,
                session.isScenarioExam ? '场景综合大考通关' : '小节通关考通过',
              )
            : (
                AppColors.dangerBg,
                const Color(0xFFFECDCA),
                AppColors.dangerInk,
                session.isScenarioExam ? '综合大考暂未通过' : '小节通关考暂未通过',
              ))
        : switch (feedback.outcome) {
            'pass' => (
                AppColors.successBg,
                const Color(0xFFA6F4C5),
                AppColors.successInk,
                '沟通任务达成',
              ),
            'fail' => (
                AppColors.dangerBg,
                const Color(0xFFFECDCA),
                AppColors.dangerInk,
                '任务尚未达成，建议再练一次',
              ),
            _ => (
                AppColors.warningBg,
                const Color(0xFFFED7AA),
                AppColors.warningInk,
                '基本达成，有重点改进点',
              ),
          };

    final metrics = session.interactionMetrics;
    final assistTag = isExam
        ? (examPassed
            ? (session.isPureAudioExamPass ? '纯听说独立通关' : '已通关（含辅助）')
            : (session.hintCount == 0
                ? '零提示作答'
                : '已用 ${session.hintCount} 次提示'))
        : switch (session.highestAssistanceLevel) {
            'none' => '全程独立完成',
            'hint' => '借助提示完成',
            _ => '借助完整参考完成',
          };

    final metricChips = <String>[
      if (metrics.voiceTurnCount > 0) '语音 ${metrics.voiceTurnCount} 轮',
      if (metrics.textTurnCount > 0) '文字 ${metrics.textTurnCount} 轮',
      if (isExam && metrics.transcriptRevealCount > 0)
        '查看原文 ${metrics.transcriptRevealCount} 次',
      if (metrics.translationRevealCount > 0)
        '查看译文 ${metrics.translationRevealCount} 次',
      if (isExam && session.hintCount > 0) '提示 ${session.hintCount} 次',
    ];

    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
            children: [
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: bannerBg,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: bannerBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        if (isExam) ...[
                          Icon(
                            examPassed
                                ? Icons.workspace_premium_rounded
                                : Icons.replay_circle_filled_rounded,
                            size: 22,
                            color: bannerInk,
                          ),
                          const SizedBox(width: 8),
                        ],
                        Expanded(
                          child: Text(
                            bannerTitle,
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                              color: bannerInk,
                            ),
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: AppColors.surface,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Text(
                            assistTag,
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w600,
                              color: bannerInk,
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (isExam && examPassed) ...[
                      const SizedBox(height: 6),
                      Text(
                        session.isScenarioExam
                            ? '恭喜！你已完成该场景全部核心沟通目标的实战验收。'
                            : '本课已自动标记为「已通关」，继续推进下一节吧。',
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          color: bannerInk,
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Text(
                      feedback.overallFeedback,
                      style: const TextStyle(
                        fontSize: 14,
                        color: AppColors.inkPrimary,
                        height: 1.5,
                      ),
                    ),
                    if (metricChips.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: metricChips
                            .map(
                              (label) => Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 9,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: AppColors.surface.withValues(alpha: 0.85),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  label,
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w600,
                                    color: AppColors.inkSecondary,
                                  ),
                                ),
                              ),
                            )
                            .toList(),
                      ),
                    ],
                  ],
                ),
              ),
              if (feedback.checklist.isNotEmpty) ...[
                const SizedBox(height: 18),
                Text(
                  session.isScenarioExam ? '分小节大考成绩单' : '逐项通关验收清单',
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 10),
                ...feedback.checklist.map(
                  (item) => Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: item.passed
                            ? const Color(0xFFA6F4C5)
                            : const Color(0xFFFECDCA),
                      ),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(top: 1),
                          child: Icon(
                            item.passed
                                ? Icons.check_circle_rounded
                                : Icons.cancel_rounded,
                            size: 18,
                            color: item.passed
                                ? AppColors.successInk
                                : AppColors.dangerInk,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      item.label,
                                      style: const TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w700,
                                        color: AppColors.inkPrimary,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    item.passed ? '通过' : '未达标',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                      color: item.passed
                                          ? AppColors.successInk
                                          : AppColors.dangerInk,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                item.evidenceZh,
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  color: AppColors.inkSecondary,
                                  height: 1.45,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
              if (feedback.strengths.isNotEmpty) ...[
                const SizedBox(height: 18),
                const Text(
                  '本次沟通亮点',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppColors.surface,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: feedback.strengths
                        .map(
                          (item) => Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Padding(
                                  padding: EdgeInsets.only(top: 3),
                                  child: Icon(
                                    Icons.check_circle_outline_rounded,
                                    size: 16,
                                    color: AppColors.successInk,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    item,
                                    style: const TextStyle(
                                      fontSize: 13.5,
                                      color: AppColors.inkPrimary,
                                      height: 1.45,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ),
              ],
              const SizedBox(height: 18),
              Text(
                '捕捉到的语言改进点（${feedback.corrections.length}）',
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                ),
              ),
              const SizedBox(height: 10),
              if (feedback.corrections.isEmpty)
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppColors.surface,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: const Text(
                    '本轮表达整体自然清晰，未记录需要重点纠正的错误。',
                    style: TextStyle(
                      fontSize: 13.5,
                      color: AppColors.inkSecondary,
                    ),
                  ),
                )
              else
                ...feedback.corrections.asMap().entries.map((entry) {
                  final idx = entry.key;
                  final corr = entry.value;
                  final speakKey = 'corr_$idx';
                  final speaking = speakingKey == speakKey;

                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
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
                                corr.categoryLabel,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.inkSecondary,
                                ),
                              ),
                            ),
                            const Spacer(),
                            IconButton(
                              tooltip: '朗读推荐说法',
                              visualDensity: VisualDensity.compact,
                              onPressed: () =>
                                  onSpeakLine(speakKey, corr.suggestedSegment),
                              icon: Icon(
                                speaking
                                    ? Icons.volume_up_rounded
                                    : Icons.volume_up_outlined,
                                size: 18,
                                color: speaking
                                    ? AppColors.brandAccent
                                    : AppColors.inkSecondary,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text.rich(
                          TextSpan(
                            children: [
                              TextSpan(
                                text: corr.originalSegment,
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  color: AppColors.dangerInk,
                                  decoration: TextDecoration.lineThrough,
                                ),
                              ),
                              const TextSpan(
                                text: '  ->  ',
                                style: TextStyle(
                                  fontSize: 13,
                                  color: AppColors.inkMuted,
                                ),
                              ),
                              TextSpan(
                                text: corr.suggestedSegment,
                                style: const TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.successInk,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          corr.reasonZh,
                          style: const TextStyle(
                            fontSize: 13,
                            color: AppColors.inkSecondary,
                            height: 1.45,
                          ),
                        ),
                      ],
                    ),
                  );
                }),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: onToggleTranscript,
                icon: Icon(
                  showTranscript
                      ? Icons.expand_less_rounded
                      : Icons.forum_outlined,
                  size: 18,
                ),
                label: Text(
                  showTranscript
                      ? '收起本次对话记录'
                      : '查看本次对话记录（${session.turnCount} 轮）',
                ),
              ),
              if (showTranscript) ...[
                const SizedBox(height: 12),
                ...session.turns.map(
                  (turn) => ConversationTurnBubble(
                    turn: turn,
                    partnerRole: session.partnerRole,
                    isSpeaking: speakingKey == 'turn_${turn.id}',
                    showTranslation: revealedTranslationIds.contains(turn.id),
                    onSpeak: () => onSpeakLine('turn_${turn.id}', turn.textEn),
                    onToggleTranslation: () => onToggleTranslation(turn.id),
                  ),
                ),
              ],
            ],
          ),
        ),
        Container(
          decoration: const BoxDecoration(
            color: AppColors.canvas,
            border: Border(top: BorderSide(color: AppColors.border)),
          ),
          child: SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
              child: _buildBottomActions(),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildBottomActions() {
    if (session.isLessonExam) {
      final passed = session.passed == true;
      final nextLessonId = lesson?.nextLessonId;
      if (passed) {
        return Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: onRestart,
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                child: const Text('再考一次'),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: FilledButton(
                onPressed: () {
                  if (nextLessonId != null && nextLessonId.isNotEmpty) {
                    onOpenNextLesson(nextLessonId);
                  } else {
                    onBack();
                  }
                },
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                child: Text(
                  nextLessonId != null && nextLessonId.isNotEmpty
                      ? '继续下一课'
                      : '返回路径查看大考',
                ),
              ),
            ),
          ],
        );
      }

      return Row(
        children: [
          Expanded(
            child: OutlinedButton(
              onPressed:
                  (lessonId != null && lessonId!.isNotEmpty)
                      ? onSwitchToPractice
                      : onBack,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
              child: const Text('去语音陪练'),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: FilledButton(
              onPressed: onRestart,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
              child: const Text('重新挑战通关考'),
            ),
          ),
        ],
      );
    }

    if (session.isScenarioExam) {
      return Row(
        children: [
          Expanded(
            child: OutlinedButton(
              onPressed: onBack,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
              child: const Text('返回学习路径'),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: FilledButton(
              onPressed: onRestart,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
              child: const Text('再次挑战大考'),
            ),
          ),
        ],
      );
    }

    return Row(
      children: [
        Expanded(
          child: OutlinedButton(
            onPressed: onRestart,
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
            child: const Text('再来一轮陪练'),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: FilledButton(
            onPressed:
                (lessonId != null && lessonId!.isNotEmpty)
                    ? onSwitchToLessonExam
                    : onBack,
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
            child: const Text('进入小节通关考'),
          ),
        ),
      ],
    );
  }
}
