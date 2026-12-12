import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../core/audio/voice_recorder_service.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../learning/tts_service.dart';
import 'review_models.dart';
import 'review_repository.dart';
import 'widgets/review_answer_dock.dart';
import 'widgets/review_feedback_section.dart';
import 'widgets/review_listening_panel.dart';
import 'widgets/review_prompt_card.dart';
import 'widgets/review_queue_list_view.dart';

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
  int? _completedRoundCount;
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
  String? _selectedListeningOptionId;
  bool _followUpDrill = false;
  // A direct item link may have already shown the answer, even on older links.
  bool get _isDrill => _isSingleItemLaunch || _followUpDrill;
  String get _reviewMode => _isDrill ? 'drill' : 'blind';
  bool _listeningShowTranscript = false;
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

  Future<void> _startDailySession() async {
    final ids = _queue?.dailyPlan.sessionItemIds ?? const <String>[];
    if (ids.isEmpty) return;
    setState(() {
      _completedRoundCount = null;
      _sessionItemIds = List<String>.from(ids);
      _sessionIndex = 0;
    });
    await _loadPromptForCurrentItem();
  }

  Future<void> _startReviewList(List<ReviewQueueItemData> items) async {
    if (items.isEmpty) return;
    setState(() {
      _completedRoundCount = null;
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
      _followUpDrill = false;
      _currentPrompt = null;
      _currentResult = null;
      _practiceError = null;
      _assistanceLevel = _isDrill ? 'hint' : 'none';
      _showHint = false;
      _showReference = false;
      _revealPartnerLine = false;
      _selectedListeningOptionId = null;
      _listeningShowTranscript = false;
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
      if (prompt.isListeningComprehension &&
          (prompt.variantText?.isNotEmpty ?? false)) {
        unawaited(
          _speakLineWithSpeed(
            'listen_normal',
            prompt.variantText!,
            SpeechSpeed.normal,
          ),
        );
      } else if (prompt.isListening &&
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
      idempotencyKey: _pendingAttemptIdempotencyKey ??= _uuid.v4(),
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
            reviewMode: _reviewMode,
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

  Future<void> _submitListeningChoice() async {
    final prompt = _currentPrompt;
    final optionId = _selectedListeningOptionId;
    final variantId = prompt?.variantId;
    if (prompt == null ||
        optionId == null ||
        variantId == null ||
        _submitting) {
      return;
    }

    final idempotencyKey = _pendingAttemptIdempotencyKey ??= _uuid.v4();
    await _tts.stop();
    setState(() {
      _submitting = true;
      _practiceError = null;
      _speakingKey = null;
    });

    try {
      final result = await ref
          .read(reviewRepositoryProvider)
          .submitListeningAttempt(
            knowledgeItemId: prompt.knowledgeItemId,
            variantId: variantId,
            selectedOptionId: optionId,
            reviewMode: _reviewMode,
            assistanceLevel: _assistanceLevel,
            idempotencyKey: idempotencyKey,
          );
      if (!mounted) return;
      setState(() {
        _currentResult = result;
        _submitting = false;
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
      _followUpDrill = true;
      _resetVoiceInputState();
      _currentResult = null;
      _practiceError = null;
      if (_assistanceLevel == 'none') _assistanceLevel = 'hint';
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
    final completedCount = _sessionItemIds.length;
    await _exitPracticeMode(
      completedRoundCount: _isSingleItemLaunch ? null : completedCount,
    );
  }

  Future<void> _exitPracticeMode({int? completedRoundCount}) async {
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
      _completedRoundCount = completedRoundCount;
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

  Future<void> _speakLineWithSpeed(
    String key,
    String text,
    SpeechSpeed speed,
  ) async {
    if (text.trim().isEmpty) return;
    if (_speakingKey == key) {
      await _tts.stop();
      if (mounted) setState(() => _speakingKey = null);
      return;
    }
    setState(() => _speakingKey = key);
    try {
      await _tts.speak(text, speed: speed);
    } finally {
      if (mounted && _speakingKey == key) {
        setState(() => _speakingKey = null);
      }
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
              ? _isDrill
                    ? (_currentPrompt?.isListeningComprehension == true
                          ? '强化练习（听力）'
                          : '强化练习（语音）')
                    : '变化语境复验 (${_sessionIndex + 1}/${_sessionItemIds.length})'
              : '今日复习与掌握度',
        ),
        actions: [
          if (_inPracticeMode &&
              !(_currentPrompt?.isListeningComprehension ?? false))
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

    if (_completedRoundCount != null) {
      return _buildRoundCompletedBody(_queue!, _completedRoundCount!);
    }

    return ReviewQueueListView(
      queue: _queue!,
      showMasteredSection: _showMasteredSection,
      onRefresh: _loadQueue,
      onStartDailySession: _startDailySession,
      onStartReviewList: _startReviewList,
      onToggleMasteredSection: () =>
          setState(() => _showMasteredSection = !_showMasteredSection),
    );
  }

  Widget _buildRoundCompletedBody(ReviewQueueData queue, int roundCount) {
    final plan = queue.dailyPlan;
    final hasMoreDue = plan.sessionItemIds.isNotEmpty;

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 28, 20, 36),
      children: [
        Container(
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            children: [
              Container(
                width: 52,
                height: 52,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppColors.successBg,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(
                  Icons.check_circle_rounded,
                  size: 28,
                  color: AppColors.successInk,
                ),
              ),
              const SizedBox(height: 14),
              Text(
                plan.goalMet ? '今日复习目标已达成' : '本轮复习完成',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                '本轮完成 $roundCount 题 · 今日累计 ${plan.completedTodayCount} / ${plan.dailyLimit} 条',
                style: const TextStyle(
                  fontSize: 13.5,
                  color: AppColors.inkSecondary,
                ),
              ),
              const SizedBox(height: 14),
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(
                  value: plan.progressRatio,
                  minHeight: 7,
                  backgroundColor: AppColors.surfaceMuted,
                  valueColor: AlwaysStoppedAnimation<Color>(
                    plan.goalMet ? AppColors.successInk : AppColors.brandPrimary,
                  ),
                ),
              ),
              if (hasMoreDue) ...[
                const SizedBox(height: 12),
                Text(
                  '队列中还有 ${plan.totalDueCount} 条到期，可继续加练或先休息。',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 12.5,
                    color: AppColors.inkSecondary,
                  ),
                ),
              ],
              const SizedBox(height: 20),
              if (hasMoreDue) ...[
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: _startDailySession,
                    child: Text(
                      plan.goalMet
                          ? '继续加练（本批 ${plan.sessionItemIds.length} 题）'
                          : '继续今日复习（剩余 ${plan.sessionItemIds.length} 题）',
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: () =>
                        setState(() => _completedRoundCount = null),
                    child: const Text('查看待复习列表'),
                  ),
                ),
                const SizedBox(height: 6),
                TextButton(
                  onPressed: () => Navigator.of(context).maybePop(),
                  child: const Text('返回首页'),
                ),
              ] else ...[
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: () => Navigator.of(context).maybePop(),
                    child: const Text('返回首页'),
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: () =>
                        setState(() => _completedRoundCount = null),
                    child: const Text('查看掌握概况'),
                  ),
                ),
              ],
            ],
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

    final drillNotice = Card(
      color: AppColors.brandPrimarySoft,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Text(
          [
            if (prompt.expression.isNotEmpty) '强化练习 · ${prompt.expression}',
            '本次练习不计入今日盲测，不会降低已有掌握度或取消到期任务。刚练过的内容需要间隔后再盲测才能晋升。',
          ].join('\n'),
          style: const TextStyle(color: AppColors.inkPrimary, height: 1.5),
        ),
      ),
    );
    if (prompt.isListeningComprehension) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          if (_isDrill) drillNotice,
          ReviewListeningPanel(
            prompt: prompt,
            result: result,
            selectedOptionId: _selectedListeningOptionId,
            usedAssistance: _assistanceLevel != 'none',
            showTranscript: _listeningShowTranscript,
            submitting: _submitting,
            errorMessage: _practiceError,
            speakingKey: _speakingKey,
            hasNextItem: _sessionIndex + 1 < _sessionItemIds.length,
            isSingleItemLaunch: _isSingleItemLaunch,
            onPlayNormal: () {
              if (prompt.variantText != null) {
                unawaited(
                  _speakLineWithSpeed(
                    'listen_normal',
                    prompt.variantText!,
                    SpeechSpeed.normal,
                  ),
                );
              }
            },
            onPlaySlow: () {
              if (_assistanceLevel == 'none') {
                setState(() => _assistanceLevel = 'hint');
              }
              if (prompt.variantText != null) {
                unawaited(
                  _speakLineWithSpeed(
                    'listen_slow',
                    prompt.variantText!,
                    SpeechSpeed.slow,
                  ),
                );
              }
            },
            onRevealTranscript: () {
              setState(() {
                _listeningShowTranscript = true;
                _assistanceLevel = 'full_reference';
              });
            },
            onSelectOption: (optionId) {
              if (_submitting || _currentResult != null) return;
              setState(() {
                if (_selectedListeningOptionId != optionId) {
                  _selectedListeningOptionId = optionId;
                  _pendingAttemptIdempotencyKey = null;
                }
                _practiceError = null;
              });
            },
            onSubmit: _submitListeningChoice,
            onSpeakText: (key, text, speed) =>
                unawaited(_speakLineWithSpeed(key, text, speed)),
            onNextOrFinish: _goNextOrFinish,
          ),
        ],
      );
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
      children: [
        if (_isDrill) drillNotice,
        ReviewPromptCard(
          isDrill: _isDrill,
          prompt: prompt,
          speakingKey: _speakingKey,
          revealPartnerLine: _revealPartnerLine,
          onSpeakPartnerLine: () => _speakLine('partner', prompt.partnerLineEn!),
          onToggleRevealPartnerLine: () =>
              setState(() => _revealPartnerLine = !_revealPartnerLine),
        ),
        const SizedBox(height: 14),
        if (result == null) ...[
          ReviewAssistancePanel(
            prompt: prompt,
            showHint: _showHint,
            showReference: _showReference,
            onShowHint: () {
              setState(() {
                _showHint = true;
                if (_assistanceLevel == 'none') {
                  _assistanceLevel = 'hint';
                }
              });
            },
            onShowReference: () {
              setState(() {
                _showHint = true;
                _showReference = true;
                _assistanceLevel = 'full_reference';
              });
            },
          ),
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
          ReviewFeedbackSection(
            result: result,
            speakingKey: _speakingKey,
            hasNextItem: _sessionIndex + 1 < _sessionItemIds.length,
            isSingleItemLaunch: _isSingleItemLaunch,
            onSpeakRewrite: () => _speakLine('rewrite', result.naturalRewrite),
            onRetry: _retryCurrentItem,
            onNextOrFinish: _goNextOrFinish,
          ),
        ],
      ],
    );
  }
}
