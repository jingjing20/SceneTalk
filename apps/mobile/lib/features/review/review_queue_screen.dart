import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../conversation/voice_recorder_service.dart';
import '../learning/tts_service.dart';
import 'review_models.dart';
import 'review_repository.dart';
import 'widgets/review_answer_dock.dart';

class ReviewQueueScreen extends ConsumerStatefulWidget {
  const ReviewQueueScreen({super.key, this.initialKnowledgeItemId});

  final String? initialKnowledgeItemId;

  @override
  ConsumerState<ReviewQueueScreen> createState() => _ReviewQueueScreenState();
}

class _ReviewQueueScreenState extends ConsumerState<ReviewQueueScreen> {
  static const _uuid = Uuid();
  static const _maxRecordSeconds = 60;

  late final TtsService _tts;
  final VoiceRecorderService _recorder = VoiceRecorderService();
  final TextEditingController _answerController = TextEditingController();

  ReviewQueueData? _queue;
  bool _loadingQueue = true;
  String? _queueError;
  bool _showMasteredSection = false;

  // Active review session state
  List<String> _sessionItemIds = const [];
  int _sessionIndex = 0;
  ReviewPromptData? _currentPrompt;
  ReviewAttemptData? _currentResult;
  bool _loadingPrompt = false;
  bool _submitting = false;
  String? _practiceError;

  bool _textInputMode = false;
  bool _isRecording = false;
  bool _transcribing = false;
  int _recordSeconds = 0;
  Timer? _recordTimer;
  String? _pendingAudioPath;
  String? _pendingTranscript;
  String? _pendingAttemptIdempotencyKey;

  String _assistanceLevel = 'none';
  bool _showHint = false;
  bool _showReference = false;
  bool _revealPartnerLine = false;
  String? _speakingKey;
  SpeechSpeed _speechSpeed = SpeechSpeed.normal;
  int _promptRequestSeq = 0;

  bool get _inPracticeMode => _sessionItemIds.isNotEmpty;
  bool get _isSingleItemLaunch =>
      widget.initialKnowledgeItemId != null &&
      widget.initialKnowledgeItemId!.isNotEmpty;

  @override
  void initState() {
    super.initState();
    _tts = TtsService(dio: ref.read(dioProvider));
    final initialId = widget.initialKnowledgeItemId;
    if (initialId != null && initialId.isNotEmpty) {
      _loadingQueue = false;
      _loadingPrompt = true;
      _sessionItemIds = [initialId];
      _sessionIndex = 0;
      unawaited(_loadPromptForCurrentItem());
    } else {
      _loadQueue();
    }
  }

  @override
  void dispose() {
    _promptRequestSeq += 1;
    _recordTimer?.cancel();
    _tts.dispose();
    _recorder.deleteTempFile(_pendingAudioPath);
    _recorder.dispose();
    _answerController.dispose();
    super.dispose();
  }

  Future<void> _loadQueue() async {
    setState(() {
      _loadingQueue = true;
      _queueError = null;
    });
    try {
      final data = await ref.read(reviewRepositoryProvider).fetchQueue();
      if (!mounted) return;
      setState(() {
        _queue = data;
        _loadingQueue = false;
      });
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _loadingQueue = false;
        _queueError = error.message;
      });
    }
  }

  Future<void> _startReviewList(List<ReviewQueueItemData> items) async {
    if (items.isEmpty) return;
    setState(() {
      _sessionItemIds = items.map((item) => item.knowledgeItemId).toList();
      _sessionIndex = 0;
    });
    await _loadPromptForCurrentItem();
  }

  void _resetVoiceInputState() {
    _recordTimer?.cancel();
    if (_isRecording) {
      unawaited(_recorder.cancelRecording());
    }
    unawaited(_recorder.deleteTempFile(_pendingAudioPath));
    _isRecording = false;
    _transcribing = false;
    _recordSeconds = 0;
    _pendingAudioPath = null;
    _pendingTranscript = null;
    _pendingAttemptIdempotencyKey = null;
  }

  Future<void> _loadPromptForCurrentItem() async {
    if (_sessionIndex >= _sessionItemIds.length) return;
    final targetId = _sessionItemIds[_sessionIndex];
    final requestSeq = ++_promptRequestSeq;

    await _tts.stop();
    if (!mounted || !_inPracticeMode || requestSeq != _promptRequestSeq) return;
    setState(() {
      _resetVoiceInputState();
      _loadingPrompt = true;
      _currentPrompt = null;
      _currentResult = null;
      _practiceError = null;
      _assistanceLevel = 'none';
      _showHint = false;
      _showReference = false;
      _revealPartnerLine = false;
      _speakingKey = null;
      _answerController.clear();
    });

    try {
      final prompt = await ref
          .read(reviewRepositoryProvider)
          .generatePrompt(targetId);
      if (!mounted || !_inPracticeMode || requestSeq != _promptRequestSeq) {
        return;
      }
      setState(() {
        _currentPrompt = prompt;
        _loadingPrompt = false;
      });
      if (prompt.isListening &&
          prompt.partnerLineEn != null &&
          prompt.partnerLineEn!.isNotEmpty) {
        unawaited(_speakLine('partner', prompt.partnerLineEn!));
      }
    } on ApiFailure catch (error) {
      if (!mounted || !_inPracticeMode || requestSeq != _promptRequestSeq) {
        return;
      }
      setState(() {
        _loadingPrompt = false;
        _practiceError = error.message;
      });
    }
  }

  Future<void> _toggleRecording() async {
    if (_transcribing || _submitting || _currentPrompt == null) return;
    if (_isRecording) {
      await _stopRecordingAndTranscribe();
      return;
    }

    await _tts.stop();
    if (!mounted) return;
    setState(() {
      _speakingKey = null;
      _practiceError = null;
    });

    final permitted = await _recorder.hasPermission();
    if (!mounted) return;
    if (!permitted) {
      setState(() => _practiceError = '需要麦克风权限才能语音作答，或点击右侧键盘图标使用文字输入。');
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
          _stopRecordingAndTranscribe();
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isRecording = false;
        _practiceError = '启动录音失败，请重试或切换文字输入。';
      });
    }
  }

  Future<void> _stopRecordingAndTranscribe() async {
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
      setState(() => _practiceError = '录音时间过短，请重录。');
      return;
    }

    _pendingAudioPath = path;
    await _transcribePendingAudio();
  }

  Future<void> _transcribePendingAudio() async {
    final path = _pendingAudioPath;
    final prompt = _currentPrompt;
    if (path == null || prompt == null || _transcribing) return;

    setState(() {
      _transcribing = true;
      _practiceError = null;
    });

    try {
      final transcript = await ref.read(reviewRepositoryProvider).transcribeAudio(
            knowledgeItemId: prompt.knowledgeItemId,
            filePath: path,
          );
      await _recorder.deleteTempFile(path);
      _pendingAudioPath = null;
      if (!mounted) return;
      setState(() {
        _transcribing = false;
        _pendingTranscript = transcript;
        _pendingAttemptIdempotencyKey = _uuid.v4();
      });
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _transcribing = false;
        _practiceError = error.message;
      });
    }
  }

  void _discardPendingTranscript() {
    setState(() {
      _pendingTranscript = null;
      _pendingAttemptIdempotencyKey = null;
      _practiceError = null;
    });
  }

  Future<void> _submitVoiceAnswer() async {
    final transcript = _pendingTranscript?.trim() ?? '';
    await _submitReviewAnswer(
      answer: transcript,
      idempotencyKey: _pendingAttemptIdempotencyKey ?? _uuid.v4(),
    );
  }

  Future<void> _submitTextAnswer() async {
    await _submitReviewAnswer(
      answer: _answerController.text.trim(),
      idempotencyKey: _pendingAttemptIdempotencyKey ??= _uuid.v4(),
    );
  }

  Future<void> _submitReviewAnswer({
    required String answer,
    required String idempotencyKey,
  }) async {
    final prompt = _currentPrompt;
    if (prompt == null || _submitting) return;

    if (answer.length < 2) {
      setState(() => _practiceError = '请输入至少 2 个字符的英文表达后再提交。');
      return;
    }

    await _tts.stop();
    setState(() {
      _submitting = true;
      _practiceError = null;
      _speakingKey = null;
    });

    try {
      final result = await ref.read(reviewRepositoryProvider).submitAttempt(
            knowledgeItemId: prompt.knowledgeItemId,
            itemType: prompt.itemType,
            promptZh: prompt.promptZh,
            partnerLineEn: prompt.partnerLineEn,
            referenceAnswerEn: prompt.referenceAnswerEn,
            userAnswer: answer,
            assistanceLevel: _assistanceLevel,
            idempotencyKey: idempotencyKey,
          );
      if (!mounted) return;
      setState(() {
        _currentResult = result;
        _submitting = false;
        _pendingTranscript = null;
        _pendingAttemptIdempotencyKey = null;
      });
      ref.invalidate(reviewSummaryProvider);
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _practiceError = error.message;
      });
    }
  }

  void _retryCurrentItem() {
    setState(() {
      _resetVoiceInputState();
      _currentResult = null;
      _practiceError = null;
      _assistanceLevel = 'none';
      _showHint = false;
      _showReference = false;
      _answerController.clear();
    });
  }

  Future<void> _goNextOrFinish() async {
    if (_sessionIndex + 1 < _sessionItemIds.length) {
      setState(() => _sessionIndex += 1);
      await _loadPromptForCurrentItem();
      return;
    }
    await _exitPracticeMode();
  }

  Future<void> _exitPracticeMode() async {
    _promptRequestSeq += 1;
    await _tts.stop();
    if (!mounted) return;
    ref.invalidate(reviewSummaryProvider);
    if (_isSingleItemLaunch) {
      _resetVoiceInputState();
      Navigator.of(context).maybePop(true);
      return;
    }
    setState(() {
      _resetVoiceInputState();
      _sessionItemIds = const [];
      _sessionIndex = 0;
      _currentPrompt = null;
      _currentResult = null;
      _practiceError = null;
      _loadingPrompt = false;
      _speakingKey = null;
    });
    await _loadQueue();
  }

  Future<void> _toggleSpeed() async {
    final next = _speechSpeed == SpeechSpeed.normal
        ? SpeechSpeed.slow
        : SpeechSpeed.normal;
    await _tts.setSpeed(next);
    if (mounted) {
      setState(() => _speechSpeed = next);
    }
  }

  Future<void> _speakLine(String key, String text) async {
    if (text.trim().isEmpty) return;
    if (_speakingKey == key) {
      await _tts.stop();
      if (mounted) setState(() => _speakingKey = null);
      return;
    }
    setState(() => _speakingKey = key);
    try {
      await _tts.speak(text);
    } finally {
      if (mounted && _speakingKey == key) {
        setState(() => _speakingKey = null);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: _inPracticeMode
            ? IconButton(
                tooltip: _isSingleItemLaunch ? '返回' : '返回复习列表',
                onPressed: _exitPracticeMode,
                icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19),
              )
            : null,
        title: Text(
          _inPracticeMode
              ? _isSingleItemLaunch
                  ? '单条表达语音复验'
                  : '变化语境复验 (${_sessionIndex + 1}/${_sessionItemIds.length})'
              : '今日复习与掌握度',
        ),
        actions: [
          if (_inPracticeMode)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: InkWell(
                onTap: _toggleSpeed,
                borderRadius: BorderRadius.circular(20),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: _speechSpeed == SpeechSpeed.slow
                        ? AppColors.brandAccentSoft
                        : AppColors.surface,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(
                      color: _speechSpeed == SpeechSpeed.slow
                          ? AppColors.brandAccent
                          : AppColors.border,
                    ),
                  ),
                  child: Text(
                    _speechSpeed == SpeechSpeed.slow ? '0.75x' : '1.0x',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: _speechSpeed == SpeechSpeed.slow
                          ? AppColors.brandAccent
                          : AppColors.inkPrimary,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
      body: _inPracticeMode ? _buildPracticeBody() : _buildQueueBody(),
    );
  }

  Widget _buildQueueBody() {
    if (_loadingQueue) {
      return const Center(
        child: CircularProgressIndicator(
          strokeWidth: 2.2,
          color: AppColors.brandPrimary,
        ),
      );
    }

    if (_queueError != null || _queue == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                _queueError ?? '加载复习列表失败',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14, color: AppColors.dangerInk),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: 140,
                child: FilledButton(
                  onPressed: _loadQueue,
                  child: const Text('重试'),
                ),
              ),
            ],
          ),
        ),
      );
    }

    final queue = _queue!;
    return RefreshIndicator(
      color: AppColors.brandPrimary,
      onRefresh: _loadQueue,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 36),
        children: [
          _buildStatsGrid(queue.stats),
          const SizedBox(height: 16),
          if (queue.dueItems.isNotEmpty) ...[
            FilledButton.icon(
              onPressed: () => _startReviewList(queue.dueItems),
              icon: const Icon(Icons.play_arrow_rounded, size: 20),
              label: Text('开始本轮复习（共 ${queue.dueItems.length} 条）'),
            ),
            const SizedBox(height: 20),
            const Text(
              '待复习表达（按薄弱优先级排序）',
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
                  onTap: () => _startReviewList([item]),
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
              onTap: () =>
                  setState(() => _showMasteredSection = !_showMasteredSection),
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
                      _showMasteredSection
                          ? Icons.keyboard_arrow_up_rounded
                          : Icons.keyboard_arrow_down_rounded,
                      color: AppColors.inkMuted,
                    ),
                  ],
                ),
              ),
            ),
            if (_showMasteredSection) ...[
              const SizedBox(height: 10),
              ...queue.masteredItems.map(
                (item) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: _ReviewItemCard(
                    item: item,
                    onTap: () => _startReviewList([item]),
                  ),
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }

  Widget _buildStatsGrid(ReviewQueueStats stats) {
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

  Widget _buildPracticeBody() {
    if (_loadingPrompt) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.border),
            ),
            child: const Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 30,
                  height: 30,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.5,
                    color: AppColors.brandPrimary,
                  ),
                ),
                SizedBox(height: 14),
                Text(
                  '正在生成变化语境复验题',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                SizedBox(height: 6),
                Text(
                  '系统会换一个真实微情境检验你能否脱离教材独立说出该表达。',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 13,
                    color: AppColors.inkSecondary,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    if (_currentPrompt == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                _practiceError ?? '生成复习题失败',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14, color: AppColors.dangerInk),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: 150,
                child: FilledButton(
                  onPressed: _loadPromptForCurrentItem,
                  child: const Text('重新出题'),
                ),
              ),
            ],
          ),
        ),
      );
    }

    final prompt = _currentPrompt!;
    final result = _currentResult;

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
      children: [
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
                            onPressed: () =>
                                _speakLine('partner', prompt.partnerLineEn!),
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(0, 36),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                              ),
                            ),
                            icon: Icon(
                              _speakingKey == 'partner'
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
                            onPressed: () => setState(
                              () => _revealPartnerLine = !_revealPartnerLine,
                            ),
                            child: Text(
                              _revealPartnerLine ? '隐藏原句' : '查看原句',
                              style: const TextStyle(fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                      if (_revealPartnerLine) ...[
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
        const SizedBox(height: 14),
        if (result == null) ...[
          Row(
            children: [
              OutlinedButton(
                onPressed: () {
                  setState(() {
                    _showHint = true;
                    if (_assistanceLevel == 'none') {
                      _assistanceLevel = 'hint';
                    }
                  });
                },
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  backgroundColor:
                      _showHint ? AppColors.brandPrimarySoft : AppColors.surface,
                ),
                child: const Text('关键词提示', style: TextStyle(fontSize: 12.5)),
              ),
              const SizedBox(width: 8),
              OutlinedButton(
                onPressed: () {
                  setState(() {
                    _showHint = true;
                    _showReference = true;
                    _assistanceLevel = 'full_reference';
                  });
                },
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  backgroundColor:
                      _showReference ? AppColors.warningBg : AppColors.surface,
                ),
                child: const Text('看参考表达', style: TextStyle(fontSize: 12.5)),
              ),
            ],
          ),
          if (_showHint) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(13),
              decoration: BoxDecoration(
                color: _showReference
                    ? AppColors.warningBg
                    : AppColors.brandPrimarySoft,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: _showReference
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
                  if (_showReference) ...[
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
          const SizedBox(height: 12),
          ReviewAnswerDock(
            textInputMode: _textInputMode,
            isRecording: _isRecording,
            recordSeconds: _recordSeconds,
            transcribing: _transcribing,
            submitting: _submitting,
            pendingTranscript: _pendingTranscript,
            canRetryStt: _pendingAudioPath != null && !_transcribing,
            errorMessage: _practiceError,
            answerController: _answerController,
            onToggleRecording: _toggleRecording,
            onRetryStt: _transcribePendingAudio,
            onDiscardTranscript: _discardPendingTranscript,
            onSubmitVoice: _submitVoiceAnswer,
            onSubmitText: _submitTextAnswer,
            onSetTextInputMode: (enabled) => setState(() {
              _textInputMode = enabled;
              _practiceError = null;
              _pendingAttemptIdempotencyKey = null;
            }),
          ),
        ] else ...[
          _buildFeedbackSection(result),
        ],
      ],
    );
  }

  Widget _buildFeedbackSection(ReviewAttemptData result) {
    final upgraded = result.newMasteryState != result.previousMasteryState &&
        (result.newMasteryState == 'independent' ||
            result.newMasteryState == 'retained');
    final demoted = result.newMasteryState != result.previousMasteryState &&
        !upgraded &&
        (result.previousMasteryState == 'independent' ||
            result.previousMasteryState == 'retained');

    final (transitionBg, transitionInk, transitionText) = upgraded
        ? (
            AppColors.successBg,
            AppColors.successInk,
            '掌握度跃迁：${masteryStateLabel(result.previousMasteryState)} -> ${masteryStateLabel(result.newMasteryState)}',
          )
        : demoted
            ? (
                AppColors.dangerBg,
                AppColors.dangerInk,
                '掌握度回退：${masteryStateLabel(result.previousMasteryState)} -> ${masteryStateLabel(result.newMasteryState)}（已重新加入待复习）',
              )
            : (
                AppColors.warningBg,
                AppColors.warningInk,
                result.assistanceLevel == 'full_reference'
                    ? '当前状态：${masteryStateLabel(result.newMasteryState)}（查看了参考表达，绝不误判为独立掌握）'
                    : '当前状态保持：${masteryStateLabel(result.newMasteryState)}',
              );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(13),
          decoration: BoxDecoration(
            color: transitionBg,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Text(
            transitionText,
            style: TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w700,
              color: transitionInk,
            ),
          ),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                result.outcome == 'pass'
                    ? '达意通过'
                    : result.outcome == 'partial'
                        ? '基本达意，有改进点'
                        : '未达意，需再巩固',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: result.outcome == 'pass'
                      ? AppColors.successInk
                      : result.outcome == 'partial'
                          ? AppColors.warningInk
                          : AppColors.dangerInk,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                result.overallFeedback,
                style: const TextStyle(
                  fontSize: 14,
                  color: AppColors.inkPrimary,
                  height: 1.48,
                ),
              ),
              const SizedBox(height: 12),
              ...() {
                final sameAsUser = _isSameNormalizedSentence(
                  result.naturalRewrite,
                  result.userAnswer,
                );
                if (sameAsUser && result.outcome != 'pass') {
                  return const <Widget>[];
                }
                final isAlreadyIdiomatic =
                    sameAsUser && result.outcome == 'pass';
                final rewriteTitle = isAlreadyIdiomatic
                    ? '你的表达已经很地道'
                    : result.outcome == 'pass'
                        ? '另一种地道表达'
                        : '更地道的表达';
                final boxColor = isAlreadyIdiomatic
                    ? AppColors.successBg
                    : AppColors.brandAccentSoft;
                final accentColor = isAlreadyIdiomatic
                    ? AppColors.successInk
                    : AppColors.brandAccent;

                return <Widget>[
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: boxColor,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                rewriteTitle,
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: accentColor,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                result.naturalRewrite,
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.inkPrimary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed: () =>
                              _speakLine('rewrite', result.naturalRewrite),
                          icon: Icon(
                            _speakingKey == 'rewrite'
                                ? Icons.volume_up_rounded
                                : Icons.volume_up_outlined,
                            color: accentColor,
                          ),
                        ),
                      ],
                    ),
                  ),
                ];
              }(),
              if (result.corrections.isNotEmpty) ...[
                const SizedBox(height: 14),
                ...result.corrections.map(
                  (corr) => Container(
                    width: double.infinity,
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.canvas,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          corr.categoryLabel,
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkMuted,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text.rich(
                          TextSpan(
                            children: [
                              TextSpan(
                                text: corr.originalSegment,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: AppColors.dangerInk,
                                  decoration: TextDecoration.lineThrough,
                                ),
                              ),
                              const TextSpan(
                                text: ' -> ',
                                style: TextStyle(color: AppColors.inkMuted),
                              ),
                              TextSpan(
                                text: corr.suggestedSegment,
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.successInk,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          corr.reasonZh,
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: AppColors.inkSecondary,
                            height: 1.4,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 16),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: _retryCurrentItem,
                child: const Text('再练一次'),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: FilledButton(
                onPressed: _goNextOrFinish,
                child: Text(
                  _sessionIndex + 1 < _sessionItemIds.length
                      ? '下一条复习'
                      : _isSingleItemLaunch
                          ? '完成并返回'
                          : '完成并返回列表',
                ),
              ),
            ),
          ],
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

bool _isSameNormalizedSentence(String a, String b) {
  String normalize(String text) => text
      .replaceAll('’', "'")
      .toLowerCase()
      .replaceAll(RegExp(r"[^\w\s']"), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  final na = normalize(a);
  final nb = normalize(b);
  return na.isNotEmpty && na == nb;
}
