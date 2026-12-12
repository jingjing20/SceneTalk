import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';
import '../../learning/learning_models.dart';
import '../../learning/tts_service.dart';
import '../review_models.dart';

class ReviewListeningPanel extends StatefulWidget {
  const ReviewListeningPanel({
    super.key,
    required this.prompt,
    required this.result,
    required this.selectedOptionId,
    required this.usedAssistance,
    required this.showTranscript,
    required this.submitting,
    required this.errorMessage,
    required this.speakingKey,
    required this.hasNextItem,
    required this.isSingleItemLaunch,
    required this.onPlayNormal,
    required this.onPlaySlow,
    required this.onRevealTranscript,
    required this.onSelectOption,
    required this.onSubmit,
    required this.onSpeakText,
    required this.onNextOrFinish,
  });

  final ReviewPromptData prompt;
  final ReviewAttemptData? result;
  final String? selectedOptionId;
  final bool usedAssistance;
  final bool showTranscript;
  final bool submitting;
  final String? errorMessage;
  final String? speakingKey;
  final bool hasNextItem;
  final bool isSingleItemLaunch;
  final VoidCallback onPlayNormal;
  final VoidCallback onPlaySlow;
  final VoidCallback onRevealTranscript;
  final ValueChanged<String> onSelectOption;
  final VoidCallback onSubmit;
  final void Function(String key, String text, SpeechSpeed speed) onSpeakText;
  final VoidCallback onNextOrFinish;

  @override
  State<ReviewListeningPanel> createState() => _ReviewListeningPanelState();
}

class _ReviewListeningPanelState extends State<ReviewListeningPanel> {
  SpeechSpeed _revealSpeed = SpeechSpeed.normal;

  @override
  Widget build(BuildContext context) {
    final result = widget.result;
    if (result == null) {
      return _buildBlindView();
    }
    return _buildRevealView(result);
  }

  Widget _buildBlindView() {
    final isPlayingNormal = widget.speakingKey == 'listen_normal';
    final isPlayingSlow = widget.speakingKey == 'listen_slow';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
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
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: AppColors.brandPrimary,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      masteryStateLabel(widget.prompt.masteryState),
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.inkMuted,
                      ),
                    ),
                    const Spacer(),
                    if (widget.usedAssistance)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 7,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.warningBg,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          widget.showTranscript ? '原文 · 完整参考' : '已使用提示',
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: AppColors.warningInk,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                const Text(
                  '换一种说法听听，判断对方想表达的意思',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  '常速重播不计辅助。慢速播放记为提示，显示英文原文记为完整参考。',
                  style: TextStyle(
                    fontSize: 12,
                    color: AppColors.inkMuted,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: widget.onPlayNormal,
                  icon: Icon(
                    isPlayingNormal
                        ? Icons.stop_circle_outlined
                        : Icons.volume_up_rounded,
                    size: 22,
                  ),
                  label: Text(isPlayingNormal ? '停止播放' : '常速播放 / 重听'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: widget.onPlaySlow,
                        icon: Icon(
                          isPlayingSlow
                              ? Icons.stop_rounded
                              : Icons.slow_motion_video_rounded,
                          size: 18,
                        ),
                        label: const Text('慢速播放'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed:
                            widget.showTranscript ? null : widget.onRevealTranscript,
                        icon: const Icon(Icons.visibility_outlined, size: 18),
                        label: Text(widget.showTranscript ? '已显示原文' : '显示原文'),
                      ),
                    ),
                  ],
                ),
                if (widget.showTranscript &&
                    (widget.prompt.variantText?.isNotEmpty ?? false)) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceMuted,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: Text(
                      widget.prompt.variantText!,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkPrimary,
                        height: 1.4,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        const Text(
          '请选择最符合的中文意图',
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w700,
            color: AppColors.inkPrimary,
          ),
        ),
        const SizedBox(height: 8),
        for (final option in widget.prompt.options) ...[
          _OptionCard(
            option: option,
            selected: widget.selectedOptionId == option.id,
            onTap: () => widget.onSelectOption(option.id),
          ),
          const SizedBox(height: 8),
        ],
        if (widget.errorMessage != null) ...[
          const SizedBox(height: 6),
          Text(
            widget.errorMessage!,
            style: const TextStyle(fontSize: 13, color: AppColors.dangerInk),
          ),
        ],
        const SizedBox(height: 10),
        FilledButton(
          onPressed: widget.selectedOptionId == null || widget.submitting
              ? null
              : widget.onSubmit,
          child: widget.submitting
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: Colors.white,
                  ),
                )
              : const Text('确认提交'),
        ),
      ],
    );
  }

  Widget _buildRevealView(ReviewAttemptData result) {
    final isPass = result.outcome == 'pass';
    final bannerBg = isPass ? AppColors.successBg : AppColors.dangerBg;
    final bannerInk = isPass ? AppColors.successInk : AppColors.dangerInk;
    final correctText = result.meaningZh ??
        widget.prompt.options
            .where((o) => o.id == result.correctOptionId)
            .map((o) => o.textZh)
            .firstOrNull ??
        '';
    final playedText = widget.prompt.variantText ?? '';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: bannerBg,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(
                    isPass
                        ? Icons.check_circle_rounded
                        : Icons.highlight_off_rounded,
                    color: bannerInk,
                    size: 20,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      switch (result.outcome) {
                        'pass' when result.reviewMode == 'drill' => '强化练习答对了',
                        'pass' when result.assistanceLevel != 'none' => '复验通过（借助辅助）',
                        'pass' => '听力作答正确',
                        _ => '本次未答对',
                      },
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w700,
                        color: bannerInk,
                      ),
                    ),
                  ),
                ],
              ),
              if (result.overallFeedback.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  result.overallFeedback,
                  style: TextStyle(color: bannerInk, height: 1.4),
                ),
              ],
              if (correctText.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  '正确意图：$correctText',
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.inkPrimary,
                  ),
                ),
              ],
              const SizedBox(height: 4),
              Text(
                '掌握状态：${masteryStateLabel(result.previousMasteryState)} -> ${masteryStateLabel(result.newMasteryState)}'
                '${result.intervalLabel != null ? ' · ${result.intervalLabel}' : ''}',
                style: const TextStyle(
                  fontSize: 12.5,
                  color: AppColors.inkSecondary,
                ),
              ),
            ],
          ),
        ),
        if (playedText.isNotEmpty) ...[
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    '刚才播放的原文',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkMuted,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          playedText,
                          style: const TextStyle(
                            fontSize: 15.5,
                            fontWeight: FontWeight.w700,
                            color: AppColors.inkPrimary,
                            height: 1.4,
                          ),
                        ),
                      ),
                      IconButton(
                        onPressed: () => widget.onSpeakText(
                          'played_review_variant',
                          playedText,
                          _revealSpeed,
                        ),
                        icon: Icon(
                          widget.speakingKey == 'played_review_variant'
                              ? Icons.stop_circle_outlined
                              : Icons.volume_up_rounded,
                          color: AppColors.brandPrimary,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
        if (result.variants.isNotEmpty) ...[
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Expanded(
                        child: Text(
                          '全部说法变体',
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w700,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                      ),
                      InkWell(
                        onTap: () => setState(() {
                          _revealSpeed = _revealSpeed == SpeechSpeed.normal
                              ? SpeechSpeed.slow
                              : SpeechSpeed.normal;
                        }),
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 9,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: _revealSpeed == SpeechSpeed.slow
                                ? AppColors.brandAccentSoft
                                : AppColors.surfaceMuted,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Text(
                            _revealSpeed == SpeechSpeed.slow
                                ? '0.75x 慢速'
                                : '1.0x 常速',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w600,
                              color: _revealSpeed == SpeechSpeed.slow
                                  ? AppColors.brandAccent
                                  : AppColors.inkSecondary,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  for (var i = 0; i < result.variants.length; i++) ...[
                    if (i > 0) const Divider(height: 14),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                result.variants[i].styleLabel,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.inkMuted,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                result.variants[i].text,
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.inkPrimary,
                                  height: 1.4,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed: () => widget.onSpeakText(
                            'rev_var_${result.variants[i].id}',
                            result.variants[i].text,
                            _revealSpeed,
                          ),
                          icon: Icon(
                            widget.speakingKey ==
                                    'rev_var_${result.variants[i].id}'
                                ? Icons.stop_circle_outlined
                                : Icons.volume_up_outlined,
                            size: 20,
                            color: AppColors.brandPrimary,
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
        if ((result.usageNote?.isNotEmpty ?? false) ||
            result.suggestedResponses.isNotEmpty) ...[
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    '应对建议',
                    style: TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  if (result.usageNote?.isNotEmpty ?? false) ...[
                    const SizedBox(height: 6),
                    Text(
                      result.usageNote!,
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.inkSecondary,
                        height: 1.45,
                      ),
                    ),
                  ],
                  for (var i = 0; i < result.suggestedResponses.length; i++) ...[
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                result.suggestedResponses[i].en,
                                style: const TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.inkPrimary,
                                ),
                              ),
                              Text(
                                result.suggestedResponses[i].zh,
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  color: AppColors.inkSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed: () => widget.onSpeakText(
                            'rev_resp_$i',
                            result.suggestedResponses[i].en,
                            _revealSpeed,
                          ),
                          icon: Icon(
                            widget.speakingKey == 'rev_resp_$i'
                                ? Icons.stop_circle_outlined
                                : Icons.volume_up_outlined,
                            size: 20,
                            color: AppColors.brandPrimary,
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: widget.onNextOrFinish,
          child: Text(
            widget.hasNextItem
                ? '下一条复习'
                : (widget.isSingleItemLaunch ? '完成并返回' : '完成本轮复习'),
          ),
        ),
      ],
    );
  }
}

class _OptionCard extends StatelessWidget {
  const _OptionCard({
    required this.option,
    required this.selected,
    required this.onTap,
  });

  final ListeningOptionItem option;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        decoration: BoxDecoration(
          color: selected ? AppColors.brandPrimarySoft : AppColors.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: selected ? AppColors.brandPrimary : AppColors.border,
            width: selected ? 1.5 : 1,
          ),
        ),
        child: Row(
          children: [
            Container(
              width: 24,
              height: 24,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: selected ? AppColors.brandPrimary : AppColors.surfaceMuted,
                shape: BoxShape.circle,
              ),
              child: Text(
                option.id.toUpperCase(),
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: selected ? Colors.white : AppColors.inkSecondary,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                option.textZh,
                style: TextStyle(
                  fontSize: 14.5,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                  color: AppColors.inkPrimary,
                  height: 1.35,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
