import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';

class ReviewAnswerDock extends StatelessWidget {
  const ReviewAnswerDock({
    super.key,
    required this.textInputMode,
    required this.isRecording,
    required this.recordSeconds,
    required this.transcribing,
    required this.submitting,
    required this.pendingTranscript,
    required this.canRetryStt,
    required this.errorMessage,
    required this.answerController,
    required this.onToggleRecording,
    required this.onRetryStt,
    required this.onDiscardTranscript,
    required this.onSubmitVoice,
    required this.onSubmitText,
    required this.onSetTextInputMode,
  });

  final bool textInputMode;
  final bool isRecording;
  final int recordSeconds;
  final bool transcribing;
  final bool submitting;
  final String? pendingTranscript;
  final bool canRetryStt;
  final String? errorMessage;
  final TextEditingController answerController;
  final VoidCallback onToggleRecording;
  final VoidCallback onRetryStt;
  final VoidCallback onDiscardTranscript;
  final VoidCallback onSubmitVoice;
  final VoidCallback onSubmitText;
  final ValueChanged<bool> onSetTextInputMode;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (errorMessage != null) ...[
          Container(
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
                    errorMessage!,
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
          ),
          const SizedBox(height: 12),
        ],
        if (pendingTranscript != null)
          _buildTranscriptConfirm()
        else if (textInputMode)
          _buildTextFallback()
        else
          _buildVoiceRecorder(),
      ],
    );
  }

  Widget _buildTranscriptConfirm() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(13),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                '语音转写结果（如识别有偏差可重录）',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkMuted,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                pendingTranscript!,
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
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: submitting ? null : onDiscardTranscript,
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                icon: const Icon(Icons.mic_none_rounded, size: 18),
                label: const Text('重录'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              flex: 2,
              child: FilledButton.icon(
                onPressed: submitting ? null : onSubmitVoice,
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                icon: submitting
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.check_rounded, size: 18),
                label: Text(submitting ? '复验中...' : '确认提交'),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildVoiceRecorder() {
    final formattedTime =
        '00:${recordSeconds.toString().padLeft(2, '0')} / 01:00';

    return Row(
      children: [
        Expanded(
          child: FilledButton.icon(
            onPressed: (transcribing || submitting) ? null : onToggleRecording,
            style: FilledButton.styleFrom(
              backgroundColor:
                  isRecording ? AppColors.dangerInk : AppColors.brandPrimary,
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
          onPressed: (isRecording || transcribing || submitting)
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

  Widget _buildTextFallback() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: answerController,
          enabled: !submitting,
          minLines: 2,
          maxLines: 4,
          decoration: const InputDecoration(
            hintText: '输入你的英文表达（文字兜底，语义自然达意即可）',
          ),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            OutlinedButton(
              onPressed: submitting ? null : () => onSetTextInputMode(false),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(50, 48),
                padding: EdgeInsets.zero,
              ),
              child: const Icon(Icons.mic_none_rounded, size: 20),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: FilledButton(
                onPressed: submitting ? null : onSubmitText,
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                child: submitting
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Text('提交复验'),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
