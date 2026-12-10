import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import '../../../core/audio/voice_recorder_service.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/app_theme.dart';
import '../learning_models.dart';
import '../learning_repository.dart';
import '../tts_service.dart';

class ShadowingPracticeSheet extends ConsumerStatefulWidget {
  const ShadowingPracticeSheet({
    super.key,
    required this.lessonId,
    required this.targetText,
    required this.meaningZh,
    required this.initialSpeed,
  });

  final String lessonId;
  final String targetText;
  final String meaningZh;
  final SpeechSpeed initialSpeed;

  @override
  ConsumerState<ShadowingPracticeSheet> createState() =>
      _ShadowingPracticeSheetState();
}

class _ShadowingPracticeSheetState
    extends ConsumerState<ShadowingPracticeSheet> {
  static const _maxRecordSeconds = 30;

  late final TtsService _tts;
  final VoiceRecorderService _recorder = VoiceRecorderService();

  late SpeechSpeed _speed;
  bool _speaking = false;
  bool _isRecording = false;
  bool _checking = false;
  int _recordSeconds = 0;
  Timer? _recordTimer;

  String? _pendingAudioPath;
  ShadowingCheckResult? _result;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _tts = TtsService(dio: ref.read(dioProvider));
    _speed = widget.initialSpeed;
    _tts.setSpeed(_speed);
  }

  @override
  void dispose() {
    _recordTimer?.cancel();
    _tts.dispose();
    _recorder.deleteTempFile(_pendingAudioPath);
    _recorder.dispose();
    super.dispose();
  }

  Future<void> _speakTarget() async {
    if (_isRecording) return;
    setState(() => _speaking = true);
    try {
      await _tts.speak(widget.targetText);
    } finally {
      if (mounted) {
        setState(() => _speaking = false);
      }
    }
  }

  Future<void> _toggleSpeed() async {
    final next =
        _speed == SpeechSpeed.normal ? SpeechSpeed.slow : SpeechSpeed.normal;
    await _tts.setSpeed(next);
    if (!mounted) return;
    setState(() => _speed = next);
  }

  Future<void> _toggleRecording() async {
    if (_checking) return;
    if (_isRecording) {
      await _stopAndCheck();
      return;
    }

    await _tts.stop();
    if (!mounted) return;
    setState(() {
      _speaking = false;
      _errorMessage = null;
    });

    final permitted = await _recorder.hasPermission();
    if (!mounted) return;
    if (!permitted) {
      setState(() => _errorMessage = '需要麦克风权限才能进行跟读练习');
      return;
    }

    await _recorder.deleteTempFile(_pendingAudioPath);
    _pendingAudioPath = null;

    try {
      await _recorder.startRecording();
      if (!mounted) return;
      _recordTimer?.cancel();
      setState(() {
        _isRecording = true;
        _recordSeconds = 0;
      });
      _recordTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
        if (!mounted) {
          timer.cancel();
          return;
        }
        final next = _recordSeconds + 1;
        setState(() => _recordSeconds = next);
        if (next >= _maxRecordSeconds) {
          timer.cancel();
          _stopAndCheck();
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isRecording = false;
        _errorMessage = '启动录音失败，请重试';
      });
    }
  }

  Future<void> _stopAndCheck() async {
    _recordTimer?.cancel();
    String? path;
    try {
      path = await _recorder.stopRecording();
    } catch (_) {
      path = null;
    }
    if (!mounted) return;
    setState(() => _isRecording = false);

    if (path == null || path.isEmpty) {
      setState(() => _errorMessage = '录音时间过短，请重新跟读');
      return;
    }

    _pendingAudioPath = path;
    await _checkPendingAudio();
  }

  Future<void> _checkPendingAudio() async {
    final path = _pendingAudioPath;
    if (path == null || _checking) return;

    setState(() {
      _checking = true;
      _errorMessage = null;
    });

    try {
      final result = await ref.read(learningRepositoryProvider).checkShadowing(
            lessonId: widget.lessonId,
            targetText: widget.targetText,
            filePath: path,
          );
      await _recorder.deleteTempFile(path);
      _pendingAudioPath = null;
      if (!mounted) return;
      setState(() {
        _result = result;
        _checking = false;
      });
    } on ApiFailure catch (e) {
      if (!mounted) return;
      setState(() {
        _checking = false;
        _errorMessage = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _checking = false;
        _errorMessage = '语音核对失败，请点击重试识别或重录';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final formattedTime =
        '00:${_recordSeconds.toString().padLeft(2, '0')} / 00:30';

    return SafeArea(
      top: false,
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 36,
                height: 4,
                margin: const EdgeInsets.only(bottom: 14),
                decoration: BoxDecoration(
                  color: AppColors.border,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            Row(
              children: [
                const Text(
                  '开口跟读热身',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const Spacer(),
                TextButton(
                  onPressed: _toggleSpeed,
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    foregroundColor: AppColors.brandPrimary,
                  ),
                  child: Text(
                    _speed == SpeechSpeed.normal ? '1.0x' : '0.75x',
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: '关闭',
                  visualDensity: VisualDensity.compact,
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(
                    Icons.close_rounded,
                    size: 20,
                    color: AppColors.inkSecondary,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Container(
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
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(
                          widget.targetText,
                          style: const TextStyle(
                            fontSize: 16.5,
                            fontWeight: FontWeight.w700,
                            color: AppColors.inkPrimary,
                            height: 1.4,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      OutlinedButton.icon(
                        onPressed: _isRecording ? null : _speakTarget,
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(0, 36),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 6,
                          ),
                          foregroundColor: _speaking
                              ? AppColors.brandAccent
                              : AppColors.brandPrimary,
                        ),
                        icon: Icon(
                          _speaking
                              ? Icons.volume_up_rounded
                              : Icons.volume_up_outlined,
                          size: 16,
                        ),
                        label: const Text(
                          '听原句',
                          style: TextStyle(fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                  if (widget.meaningZh.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(
                      widget.meaningZh,
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.inkSecondary,
                        height: 1.4,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (_result != null) ...[
              const SizedBox(height: 12),
              _buildResultCard(_result!),
            ],
            if (_errorMessage != null) ...[
              const SizedBox(height: 12),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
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
                        _errorMessage!,
                        style: const TextStyle(
                          fontSize: 12.5,
                          color: AppColors.dangerInk,
                          height: 1.35,
                        ),
                      ),
                    ),
                    if (_pendingAudioPath != null && !_checking)
                      TextButton(
                        onPressed: _checkPendingAudio,
                        style: TextButton.styleFrom(
                          visualDensity: VisualDensity.compact,
                          foregroundColor: AppColors.dangerInk,
                        ),
                        child: const Text(
                          '重试识别',
                          style: TextStyle(fontSize: 12),
                        ),
                      ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: _checking ? null : _toggleRecording,
              style: FilledButton.styleFrom(
                backgroundColor: _isRecording
                    ? AppColors.dangerInk
                    : AppColors.brandPrimary,
                minimumSize: const Size.fromHeight(50),
              ),
              icon: _checking
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : Icon(
                      _isRecording ? Icons.stop_rounded : Icons.mic_rounded,
                      size: 20,
                    ),
              label: Text(
                _checking
                    ? '正在识别并核对...'
                    : _isRecording
                        ? '点击结束跟读  $formattedTime'
                        : _result == null
                            ? '开始跟读'
                            : '再读一遍',
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              '热身练习仅做逐词核对，不影响掌握度与课程通关状态。',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 11.5, color: AppColors.inkMuted),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildResultCard(ShadowingCheckResult result) {
    final bg = result.isCloseMatch ? AppColors.successBg : AppColors.warningBg;
    final border = result.isCloseMatch
        ? const Color(0xFFA6F4C5)
        : const Color(0xFFFED7AA);
    final ink =
        result.isCloseMatch ? AppColors.successInk : AppColors.warningInk;
    final headline =
        result.isCloseMatch ? '这句已经说顺了' : '漏了几个词，听一遍再试';

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              children: [
                Icon(
                  result.isCloseMatch
                      ? Icons.check_circle_rounded
                      : Icons.info_outline_rounded,
                  size: 16,
                  color: ink,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    headline,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: ink,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          const Text(
            '逐词对照（绿为已说出，红为漏词或偏离）',
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w600,
              color: AppColors.inkMuted,
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: result.tokens
                .map(
                  (token) => Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: token.isMatched
                          ? AppColors.successBg
                          : AppColors.dangerBg,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(
                        color: token.isMatched
                            ? const Color(0xFFA6F4C5)
                            : const Color(0xFFFECDCA),
                      ),
                    ),
                    child: Text(
                      token.text,
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w600,
                        color: token.isMatched
                            ? AppColors.successInk
                            : AppColors.dangerInk,
                      ),
                    ),
                  ),
                )
                .toList(),
          ),
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: AppColors.canvas,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '你的识别结果',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: AppColors.inkMuted,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  result.transcript,
                  style: const TextStyle(
                    fontSize: 13.5,
                    color: AppColors.inkPrimary,
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),
          if (result.missingWords.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              '建议重点留意：${result.missingWords.join(' / ')}',
              style: const TextStyle(
                fontSize: 12,
                color: AppColors.dangerInk,
                height: 1.4,
              ),
            ),
          ],
        ],
      ),
    );
  }
}
