import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';
import '../conversation_models.dart';

class ConversationTurnBubble extends StatelessWidget {
  const ConversationTurnBubble({
    super.key,
    required this.turn,
    required this.partnerRole,
    required this.isSpeaking,
    required this.showTranslation,
    required this.onSpeak,
    required this.onToggleTranslation,
    this.hideEnglishByDefault = false,
    this.englishRevealed = true,
    this.onToggleEnglish,
  });

  final ConversationTurnData turn;
  final String partnerRole;
  final bool isSpeaking;
  final bool showTranslation;
  final VoidCallback onSpeak;
  final VoidCallback onToggleTranslation;
  final bool hideEnglishByDefault;
  final bool englishRevealed;
  final VoidCallback? onToggleEnglish;

  @override
  Widget build(BuildContext context) {
    if (turn.isUser) {
      final modeLabel = turn.inputMode == 'voice' ? '语音' : '文字';
      final assistLabel = switch (turn.assistanceLevel) {
        'hint' => '借助提示',
        'full_reference' => '参考表达',
        _ => null,
      };

      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Align(
          alignment: Alignment.centerRight,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: MediaQuery.of(context).size.width * 0.82,
            ),
            child: Container(
              padding: const EdgeInsets.all(14),
              decoration: const BoxDecoration(
                color: AppColors.brandPrimary,
                borderRadius: BorderRadius.only(
                  topLeft: Radius.circular(16),
                  topRight: Radius.circular(16),
                  bottomLeft: Radius.circular(16),
                  bottomRight: Radius.circular(4),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    turn.textEn,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w500,
                      color: Colors.white,
                      height: 1.42,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        modeLabel,
                        style: const TextStyle(
                          fontSize: 11,
                          color: Color(0xFFBBD0E8),
                        ),
                      ),
                      if (assistLabel != null) ...[
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 1,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            assistLabel,
                            style: const TextStyle(
                              fontSize: 10.5,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Align(
        alignment: Alignment.centerLeft,
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: MediaQuery.of(context).size.width * 0.86,
          ),
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: const BorderRadius.only(
                topLeft: Radius.circular(16),
                topRight: Radius.circular(16),
                bottomRight: Radius.circular(16),
                bottomLeft: Radius.circular(4),
              ),
              border: Border.all(
                color: isSpeaking ? AppColors.brandAccent : AppColors.border,
                width: isSpeaking ? 1.5 : 1,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text(
                      partnerRole,
                      style: const TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: AppColors.brandAccent,
                      ),
                    ),
                    const Spacer(),
                    InkWell(
                      onTap: onSpeak,
                      borderRadius: BorderRadius.circular(16),
                      child: Padding(
                        padding: const EdgeInsets.all(4),
                        child: Icon(
                          isSpeaking
                              ? Icons.volume_up_rounded
                              : Icons.volume_up_outlined,
                          size: 18,
                          color: isSpeaking
                              ? AppColors.brandAccent
                              : AppColors.inkSecondary,
                        ),
                      ),
                    ),
                    if (turn.translationZh != null &&
                        turn.translationZh!.isNotEmpty &&
                        (!hideEnglishByDefault || englishRevealed)) ...[
                      const SizedBox(width: 6),
                      InkWell(
                        onTap: onToggleTranslation,
                        borderRadius: BorderRadius.circular(12),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 3,
                          ),
                          decoration: BoxDecoration(
                            color: showTranslation
                                ? AppColors.brandPrimarySoft
                                : AppColors.surfaceMuted,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Text(
                            showTranslation ? '隐藏译文' : '译文',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: showTranslation
                                  ? AppColors.brandPrimary
                                  : AppColors.inkSecondary,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 6),
                if (hideEnglishByDefault && !englishRevealed)
                  Row(
                    children: [
                      Expanded(
                        child: InkWell(
                          onTap: onSpeak,
                          borderRadius: BorderRadius.circular(10),
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 9,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.surfaceMuted,
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Row(
                              children: [
                                Icon(
                                  isSpeaking
                                      ? Icons.graphic_eq_rounded
                                      : Icons.play_arrow_rounded,
                                  size: 18,
                                  color: AppColors.brandPrimary,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  isSpeaking ? '正在播放语音...' : '点击重听对方语音',
                                  style: const TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w600,
                                    color: AppColors.inkPrimary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      OutlinedButton(
                        onPressed: onToggleEnglish,
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 8,
                          ),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        child: const Text(
                          '查看原文',
                          style: TextStyle(fontSize: 12),
                        ),
                      ),
                    ],
                  )
                else
                  InkWell(
                    onTap: onSpeak,
                    borderRadius: BorderRadius.circular(6),
                    child: Text(
                      turn.textEn,
                      style: const TextStyle(
                        fontSize: 15.5,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkPrimary,
                        height: 1.42,
                      ),
                    ),
                  ),
                if (showTranslation &&
                    turn.translationZh != null &&
                    (!hideEnglishByDefault || englishRevealed)) ...[
                  const SizedBox(height: 8),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.only(top: 8),
                    decoration: const BoxDecoration(
                      border: Border(top: BorderSide(color: AppColors.border)),
                    ),
                    child: Text(
                      turn.translationZh!,
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.inkSecondary,
                        height: 1.4,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
