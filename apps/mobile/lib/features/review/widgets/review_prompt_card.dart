import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';
import '../review_models.dart';

class ReviewPromptCard extends StatelessWidget {
  const ReviewPromptCard({
    super.key,
    required this.prompt,
    required this.isDrill,
    required this.speakingKey,
    required this.revealPartnerLine,
    required this.onSpeakPartnerLine,
    required this.onToggleRevealPartnerLine,
  });

  final ReviewPromptData prompt;
  final bool isDrill;
  final String? speakingKey;
  final bool revealPartnerLine;
  final VoidCallback onSpeakPartnerLine;
  final VoidCallback onToggleRevealPartnerLine;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!isDrill) ...[
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            decoration: BoxDecoration(
              color: AppColors.brandAccentSoft,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFCFFAFE)),
            ),
            child: Row(
              children: [
                const Icon(
                  Icons.verified_user_outlined,
                  size: 16,
                  color: AppColors.brandAccent,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '当前状态：${masteryStateLabel(prompt.masteryState)}。尽量无提示作答以升级至独立掌握或长期巩固。',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: AppColors.brandAccent,
                      height: 1.35,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
        ],
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: prompt.isListening
                      ? AppColors.brandAccentSoft
                      : AppColors.brandPrimarySoft,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  prompt.isListening ? '听辨复验' : '主动回忆',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: prompt.isListening
                        ? AppColors.brandAccent
                        : AppColors.brandPrimary,
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Text(
                prompt.promptZh,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                  height: 1.48,
                ),
              ),
              if (prompt.isListening &&
                  prompt.partnerLineEn != null &&
                  prompt.partnerLineEn!.isNotEmpty) ...[
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.canvas,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          OutlinedButton.icon(
                            onPressed: onSpeakPartnerLine,
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(0, 36),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                              ),
                            ),
                            icon: Icon(
                              speakingKey == 'partner'
                                  ? Icons.volume_up_rounded
                                  : Icons.play_arrow_rounded,
                              size: 18,
                              color: AppColors.brandAccent,
                            ),
                            label: const Text(
                              '播放对方问句',
                              style: TextStyle(fontSize: 12.5),
                            ),
                          ),
                          const Spacer(),
                          TextButton(
                            onPressed: onToggleRevealPartnerLine,
                            child: Text(
                              revealPartnerLine ? '隐藏原句' : '查看原句',
                              style: const TextStyle(fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                      if (revealPartnerLine) ...[
                        const SizedBox(height: 8),
                        Text(
                          prompt.partnerLineEn!,
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class ReviewAssistancePanel extends StatelessWidget {
  const ReviewAssistancePanel({
    super.key,
    required this.prompt,
    required this.showHint,
    required this.showReference,
    required this.onShowHint,
    required this.onShowReference,
  });

  final ReviewPromptData prompt;
  final bool showHint;
  final bool showReference;
  final VoidCallback onShowHint;
  final VoidCallback onShowReference;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            OutlinedButton(
              onPressed: onShowHint,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(0, 36),
                padding: const EdgeInsets.symmetric(horizontal: 12),
                backgroundColor:
                    showHint ? AppColors.brandPrimarySoft : AppColors.surface,
              ),
              child: const Text('关键词提示', style: TextStyle(fontSize: 12.5)),
            ),
            const SizedBox(width: 8),
            OutlinedButton(
              onPressed: onShowReference,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(0, 36),
                padding: const EdgeInsets.symmetric(horizontal: 12),
                backgroundColor:
                    showReference ? AppColors.warningBg : AppColors.surface,
              ),
              child: const Text('看参考表达', style: TextStyle(fontSize: 12.5)),
            ),
          ],
        ),
        if (showHint) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(13),
            decoration: BoxDecoration(
              color: showReference
                  ? AppColors.warningBg
                  : AppColors.brandPrimarySoft,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: showReference
                    ? const Color(0xFFFED7AA)
                    : const Color(0xFFD0DFEF),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: prompt.hintKeywords
                      .map(
                        (kw) => Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 3,
                          ),
                          decoration: BoxDecoration(
                            color: AppColors.surface,
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            kw,
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: AppColors.inkPrimary,
                            ),
                          ),
                        ),
                      )
                      .toList(),
                ),
                const SizedBox(height: 8),
                Text(
                  '句型骨架：${prompt.hintPattern}',
                  style: const TextStyle(
                    fontSize: 13,
                    color: AppColors.inkSecondary,
                  ),
                ),
                if (showReference) ...[
                  const SizedBox(height: 8),
                  Text(
                    '参考表达（使用后本次最高记为辅助通过）：${prompt.referenceAnswerEn}',
                    style: const TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.warningInk,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}
