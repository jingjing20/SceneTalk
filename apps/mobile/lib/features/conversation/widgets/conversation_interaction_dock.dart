import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';
import '../conversation_models.dart';

class ConversationWrapUpBanner extends StatelessWidget {
  const ConversationWrapUpBanner({
    super.key,
    required this.turnLimitReached,
    required this.isExam,
    required this.finishing,
    required this.onFinish,
  });

  final bool turnLimitReached;
  final bool isExam;
  final bool finishing;
  final VoidCallback onFinish;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(top: 6),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.successBg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFA6F4C5)),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.task_alt_rounded,
            size: 20,
            color: AppColors.successInk,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              turnLimitReached
                  ? (isExam
                      ? '已达到本场最大对话轮次，点击交卷评分查看是否通关。'
                      : '已达到本轮最大对话次数，点击查看沟通任务反馈。')
                  : (isExam
                      ? '本场考察环节已基本覆盖，可以交卷评分查看成绩单。'
                      : '本次沟通目标已基本达成，可以收尾查看任务反馈。'),
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.successInk,
                height: 1.35,
              ),
            ),
          ),
          const SizedBox(width: 10),
          FilledButton(
            onPressed: finishing ? null : onFinish,
            style: FilledButton.styleFrom(
              backgroundColor: AppColors.successInk,
              minimumSize: const Size(0, 36),
              padding: const EdgeInsets.symmetric(horizontal: 12),
            ),
            child: Text(
              isExam ? '交卷评分' : '查看反馈',
              style: const TextStyle(fontSize: 12.5),
            ),
          ),
        ],
      ),
    );
  }
}

class ConversationAssistPanel extends StatelessWidget {
  const ConversationAssistPanel({
    super.key,
    required this.assist,
    required this.visibleAssistTier,
    required this.speakingKey,
    required this.onClose,
    required this.onSpeakReference,
  });

  final NextTurnAssistData assist;
  final String visibleAssistTier;
  final String? speakingKey;
  final VoidCallback onClose;
  final VoidCallback onSpeakReference;

  @override
  Widget build(BuildContext context) {
    final isFullRef = visibleAssistTier == 'full_reference';

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      padding: const EdgeInsets.all(13),
      decoration: BoxDecoration(
        color: isFullRef ? AppColors.warningBg : AppColors.brandPrimarySoft,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: isFullRef
              ? const Color(0xFFFED7AA)
              : const Color(0xFFD0DFEF),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                isFullRef ? '完整参考表达（将计为借助参考）' : '关键词与句型提示（将计为借助提示）',
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color: isFullRef
                      ? AppColors.warningInk
                      : AppColors.brandPrimary,
                ),
              ),
              const Spacer(),
              InkWell(
                onTap: onClose,
                child: const Icon(
                  Icons.close_rounded,
                  size: 16,
                  color: AppColors.inkMuted,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (!isFullRef) ...[
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: assist.hintKeywords
                  .map(
                    (word) => Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.surface,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppColors.border),
                      ),
                      child: Text(
                        word,
                        style: const TextStyle(
                          fontSize: 12.5,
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
              '句型骨架：${assist.hintPattern}',
              style: const TextStyle(
                fontSize: 13,
                color: AppColors.inkSecondary,
                height: 1.4,
              ),
            ),
          ] else ...[
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Text(
                    assist.fullReferenceEn,
                    style: const TextStyle(
                      fontSize: 14.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.inkPrimary,
                      height: 1.4,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: '听参考表达',
                  visualDensity: VisualDensity.compact,
                  onPressed: onSpeakReference,
                  icon: Icon(
                    speakingKey == 'assist_ref'
                        ? Icons.volume_up_rounded
                        : Icons.volume_up_outlined,
                    size: 20,
                    color: AppColors.brandAccent,
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class ConversationInlineErrorBanner extends StatelessWidget {
  const ConversationInlineErrorBanner({
    super.key,
    required this.message,
    required this.canRetryStt,
    required this.onRetryStt,
  });

  final String message;
  final bool canRetryStt;
  final VoidCallback onRetryStt;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: AppColors.dangerBg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFFECDCA)),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.error_outline_rounded,
            size: 18,
            color: AppColors.dangerInk,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(
                fontSize: 12.5,
                color: AppColors.dangerInk,
                height: 1.35,
              ),
            ),
          ),
          if (canRetryStt)
            TextButton(
              onPressed: onRetryStt,
              style: TextButton.styleFrom(
                visualDensity: VisualDensity.compact,
                foregroundColor: AppColors.dangerInk,
              ),
              child: const Text('重试识别', style: TextStyle(fontSize: 12)),
            ),
        ],
      ),
    );
  }
}

class ConversationInteractionDock extends StatelessWidget {
  const ConversationInteractionDock({
    super.key,
    required this.session,
    required this.latestHint,
    required this.turnLimitReached,
    required this.isExam,
    required this.currentAssistanceLevel,
    required this.visibleAssistTier,
    required this.pendingTranscript,
    required this.textInputMode,
    required this.isRecording,
    required this.recordSeconds,
    required this.transcribing,
    required this.sendingTurn,
    required this.finishing,
    required this.textController,
    required this.onOpenAssistTier,
    required this.onFinish,
    required this.onDiscardPendingTranscript,
    required this.onSendPendingVoiceTurn,
    required this.onToggleRecording,
    required this.onSetTextInputMode,
    required this.onSendTextFallbackTurn,
  });

  final ConversationSessionData session;
  final NextTurnAssistData? latestHint;
  final bool turnLimitReached;
  final bool isExam;
  final String currentAssistanceLevel;
  final String visibleAssistTier;
  final String? pendingTranscript;
  final bool textInputMode;
  final bool isRecording;
  final int recordSeconds;
  final bool transcribing;
  final bool sendingTurn;
  final bool finishing;
  final TextEditingController textController;
  final ValueChanged<String> onOpenAssistTier;
  final VoidCallback onFinish;
  final VoidCallback onDiscardPendingTranscript;
  final VoidCallback onSendPendingVoiceTurn;
  final VoidCallback onToggleRecording;
  final ValueChanged<bool> onSetTextInputMode;
  final VoidCallback onSendTextFallbackTurn;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: AppColors.surface,
        border: Border(top: BorderSide(color: AppColors.border)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (!turnLimitReached && latestHint != null) ...[
                if (session.isExam) ...[
                  Row(
                    children: [
                      _AssistChip(
                        label: currentAssistanceLevel == 'hint'
                            ? '关键词提示（本轮已用）'
                            : session.canUseHint
                                ? '关键词提示（剩 ${session.remainingHints}/${session.maxHints ?? 1}）'
                                : '关键词提示已用完',
                        active: visibleAssistTier == 'hint',
                        used: currentAssistanceLevel == 'hint',
                        disabled: currentAssistanceLevel != 'hint' &&
                            !session.canUseHint,
                        onTap: () => onOpenAssistTier('hint'),
                      ),
                      const Spacer(),
                      Text(
                        currentAssistanceLevel == 'hint'
                            ? '发送后计入 1 次提示'
                            : session.hintCount == 0
                                ? '当前零提示作答'
                                : '已用 ${session.hintCount}/${session.maxHints ?? 1} 次提示',
                        style: const TextStyle(
                          fontSize: 11.5,
                          color: AppColors.inkMuted,
                        ),
                      ),
                    ],
                  ),
                ] else ...[
                  Row(
                    children: [
                      _AssistChip(
                        label: '关键词提示',
                        active: visibleAssistTier == 'hint',
                        used: currentAssistanceLevel == 'hint' ||
                            currentAssistanceLevel == 'full_reference',
                        onTap: () => onOpenAssistTier('hint'),
                      ),
                      const SizedBox(width: 8),
                      _AssistChip(
                        label: '看参考表达',
                        active: visibleAssistTier == 'full_reference',
                        used: currentAssistanceLevel == 'full_reference',
                        onTap: () => onOpenAssistTier('full_reference'),
                      ),
                      const Spacer(),
                      Text(
                        currentAssistanceLevel == 'none'
                            ? '本轮无提示'
                            : currentAssistanceLevel == 'hint'
                                ? '本轮已用提示'
                                : '本轮已看参考',
                        style: const TextStyle(
                          fontSize: 11.5,
                          color: AppColors.inkMuted,
                        ),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: 10),
              ],
              if (turnLimitReached)
                FilledButton.icon(
                  onPressed: finishing ? null : onFinish,
                  icon: const Icon(Icons.assessment_outlined, size: 19),
                  label: Text(
                    isExam ? '结束考试并交卷评分' : '结束本次陪练并生成反馈',
                  ),
                )
              else if (pendingTranscript != null)
                _buildTranscriptConfirmDock()
              else if (textInputMode)
                _buildTextFallbackDock()
              else
                _buildVoiceRecordDock(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTranscriptConfirmDock() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: AppColors.canvas,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                '语音转写结果（如识别偏差可重录）',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkMuted,
                ),
              ),
              const SizedBox(height: 5),
              Text(
                pendingTranscript ?? '',
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkPrimary,
                  height: 1.4,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: sendingTurn ? null : onDiscardPendingTranscript,
                icon: const Icon(Icons.mic_none_rounded, size: 18),
                label: const Text('重录'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              flex: 2,
              child: FilledButton.icon(
                onPressed: sendingTurn ? null : onSendPendingVoiceTurn,
                icon: sendingTurn
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.send_rounded, size: 18),
                label: Text(sendingTurn ? '发送中...' : '确认发送'),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildVoiceRecordDock() {
    final formattedTime =
        '00:${recordSeconds.toString().padLeft(2, '0')} / 01:00';

    return Row(
      children: [
        Expanded(
          child: FilledButton.icon(
            onPressed: (transcribing || sendingTurn || finishing)
                ? null
                : onToggleRecording,
            style: FilledButton.styleFrom(
              backgroundColor: isRecording
                  ? AppColors.dangerInk
                  : AppColors.brandPrimary,
              minimumSize: const Size.fromHeight(50),
            ),
            icon: transcribing
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : Icon(
                    isRecording ? Icons.stop_rounded : Icons.mic_rounded,
                    size: 20,
                  ),
            label: Text(
              transcribing
                  ? '正在识别语音...'
                  : isRecording
                      ? '点击结束录音  $formattedTime'
                      : '点击开始说话',
            ),
          ),
        ),
        const SizedBox(width: 10),
        OutlinedButton(
          onPressed: (isRecording || transcribing || sendingTurn)
              ? null
              : () => onSetTextInputMode(true),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(54, 50),
            padding: const EdgeInsets.symmetric(horizontal: 12),
          ),
          child: const Icon(Icons.keyboard_alt_outlined, size: 20),
        ),
      ],
    );
  }

  Widget _buildTextFallbackDock() {
    return Row(
      children: [
        OutlinedButton(
          onPressed: sendingTurn ? null : () => onSetTextInputMode(false),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(48, 48),
            padding: EdgeInsets.zero,
          ),
          child: const Icon(Icons.mic_none_rounded, size: 20),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: TextField(
            controller: textController,
            enabled: !sendingTurn,
            minLines: 1,
            maxLines: 3,
            textInputAction: TextInputAction.send,
            onSubmitted: (_) => onSendTextFallbackTurn(),
            decoration: const InputDecoration(
              hintText: '输入英文回复（文字兜底）',
              isDense: true,
              contentPadding: EdgeInsets.symmetric(
                horizontal: 14,
                vertical: 12,
              ),
            ),
          ),
        ),
        const SizedBox(width: 8),
        FilledButton(
          onPressed: sendingTurn ? null : onSendTextFallbackTurn,
          style: FilledButton.styleFrom(
            minimumSize: const Size(64, 48),
            padding: const EdgeInsets.symmetric(horizontal: 14),
          ),
          child: sendingTurn
              ? const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: Colors.white,
                  ),
                )
              : const Text('发送'),
        ),
      ],
    );
  }
}

class _AssistChip extends StatelessWidget {
  const _AssistChip({
    required this.label,
    required this.active,
    required this.used,
    required this.onTap,
    this.disabled = false,
  });

  final String label;
  final bool active;
  final bool used;
  final VoidCallback onTap;
  final bool disabled;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: disabled ? null : onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
        decoration: BoxDecoration(
          color: disabled
              ? AppColors.surfaceMuted
              : active
                  ? AppColors.brandPrimary
                  : used
                      ? AppColors.brandPrimarySoft
                      : AppColors.surfaceMuted,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: disabled
                ? AppColors.border
                : active
                    ? AppColors.brandPrimary
                    : used
                        ? const Color(0xFFBBD0E8)
                        : AppColors.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: disabled
                ? AppColors.inkMuted
                : active
                    ? Colors.white
                    : used
                        ? AppColors.brandPrimary
                        : AppColors.inkSecondary,
          ),
        ),
      ),
    );
  }
}
