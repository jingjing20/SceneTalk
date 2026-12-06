import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../learning/tts_service.dart';
import 'conversation_models.dart';
import 'conversation_repository.dart';
import 'voice_recorder_service.dart';

class VoiceRoleplayScreen extends ConsumerStatefulWidget {
  const VoiceRoleplayScreen({super.key, required this.lessonId});

  final String lessonId;

  @override
  ConsumerState<VoiceRoleplayScreen> createState() =>
      _VoiceRoleplayScreenState();
}

class _VoiceRoleplayScreenState extends ConsumerState<VoiceRoleplayScreen> {
  static const _uuid = Uuid();
  static const _maxRecordSeconds = 60;

  final TtsService _tts = TtsService();
  final VoiceRecorderService _recorder = VoiceRecorderService();
  final ScrollController _scrollController = ScrollController();
  final TextEditingController _textController = TextEditingController();

  ConversationLessonBrief? _lesson;
  ConversationSessionData? _session;

  bool _loading = true;
  bool _startingSession = false;
  bool _transcribing = false;
  bool _sendingTurn = false;
  bool _finishing = false;
  String? _fatalError;
  String? _inlineError;

  bool _missionExpanded = false;
  bool _showTranscriptInFeedback = false;
  bool _shouldWrapUp = false;
  bool _textInputMode = false;

  bool _isRecording = false;
  int _recordSeconds = 0;
  Timer? _recordTimer;

  String? _pendingAudioPath;
  String? _pendingTranscript;
  int? _pendingSttDurationMs;
  String _pendingInputMode = 'voice';
  String? _pendingTurnIdempotencyKey;

  String _currentAssistanceLevel = 'none';
  String _visibleAssistTier = 'none';

  final Set<String> _revealedTranslationIds = {};
  String? _speakingKey;
  SpeechSpeed _speechSpeed = SpeechSpeed.normal;

  @override
  void initState() {
    super.initState();
    _loadLatestOrStart();
  }

  @override
  void dispose() {
    _recordTimer?.cancel();
    _tts.dispose();
    _recorder.deleteTempFile(_pendingAudioPath);
    _recorder.dispose();
    _scrollController.dispose();
    _textController.dispose();
    super.dispose();
  }

  Future<void> _loadLatestOrStart() async {
    setState(() {
      _loading = true;
      _fatalError = null;
      _inlineError = null;
    });

    try {
      final repo = ref.read(conversationRepositoryProvider);
      final latest = await repo.fetchLatestConversation(widget.lessonId);
      if (!mounted) return;

      _lesson = latest.lesson;
      if (latest.session != null) {
        final session = latest.session!;
        setState(() {
          _session = session;
          _shouldWrapUp = session.turnCount >= session.maxTurns;
          _loading = false;
        });
        _scrollToBottomSoon();
        _autoSpeakLatestAiTurn(session);
        return;
      }

      setState(() {
        _loading = false;
      });
      await _startNewSession(forceNew: false);
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _fatalError = error.message;
      });
    }
  }

  Future<void> _startNewSession({required bool forceNew}) async {
    await _tts.stop();
    await _discardPendingRecording();

    setState(() {
      _startingSession = true;
      _fatalError = null;
      _inlineError = null;
      _shouldWrapUp = false;
      _showTranscriptInFeedback = false;
      _currentAssistanceLevel = 'none';
      _visibleAssistTier = 'none';
      _pendingTranscript = null;
      _pendingSttDurationMs = null;
      _pendingTurnIdempotencyKey = null;
      _revealedTranslationIds.clear();
    });

    try {
      final repo = ref.read(conversationRepositoryProvider);
      final session = await repo.startConversation(
        lessonId: widget.lessonId,
        idempotencyKey: _uuid.v4(),
        forceNew: forceNew,
      );
      if (!mounted) return;

      setState(() {
        _session = session;
        _startingSession = false;
      });
      _scrollToBottomSoon();
      _autoSpeakLatestAiTurn(session);
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _startingSession = false;
        if (_session == null) {
          _fatalError = error.message;
        } else {
          _inlineError = error.message;
        }
      });
    }
  }

  void _autoSpeakLatestAiTurn(ConversationSessionData session) {
    if (!session.isActive || session.turns.isEmpty) return;
    ConversationTurnData? latestAiTurn;
    for (final turn in session.turns.reversed) {
      if (!turn.isUser) {
        latestAiTurn = turn;
        break;
      }
    }
    if (latestAiTurn != null) {
      unawaited(_speakLine('turn_${latestAiTurn.id}', latestAiTurn.textEn));
    }
  }

  Future<void> _toggleRecording() async {
    if (_isRecording) {
      await _stopRecordingAndTranscribe();
      return;
    }

    if (_transcribing || _sendingTurn || _finishing) return;

    await _tts.stop();
    if (mounted) {
      setState(() {
        _speakingKey = null;
        _inlineError = null;
      });
    }

    try {
      final granted = await _recorder.hasPermission();
      if (!granted) {
        if (!mounted) return;
        setState(() {
          _inlineError = '未获得麦克风权限，请在系统设置开启或切换下方“文字”输入继续陪练。';
        });
        return;
      }

      await _discardPendingRecording();
      final path = await _recorder.startRecording();
      if (!mounted) return;

      setState(() {
        _isRecording = true;
        _recordSeconds = 0;
        _pendingAudioPath = path;
        _pendingTranscript = null;
        _pendingSttDurationMs = null;
        _pendingTurnIdempotencyKey = null;
      });

      _recordTimer?.cancel();
      _recordTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
        if (!mounted || !_isRecording) {
          timer.cancel();
          return;
        }
        final next = _recordSeconds + 1;
        setState(() => _recordSeconds = next);
        if (next >= _maxRecordSeconds) {
          timer.cancel();
          unawaited(_stopRecordingAndTranscribe());
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isRecording = false;
        _inlineError = '无法启动录音设备，请检查麦克风或切换文字输入。';
      });
    }
  }

  Future<void> _stopRecordingAndTranscribe() async {
    _recordTimer?.cancel();
    if (!_isRecording) return;

    String? recordedPath;
    try {
      recordedPath = await _recorder.stopRecording();
    } catch (_) {
      recordedPath = _pendingAudioPath;
    }

    if (!mounted) return;
    setState(() {
      _isRecording = false;
      _pendingAudioPath = recordedPath ?? _pendingAudioPath;
    });

    if (_pendingAudioPath == null || _pendingAudioPath!.isEmpty) {
      setState(() {
        _inlineError = '录音未保存成功，请重试。';
      });
      return;
    }

    await _transcribePendingAudio();
  }

  Future<void> _transcribePendingAudio() async {
    final session = _session;
    final audioPath = _pendingAudioPath;
    if (session == null || audioPath == null || _transcribing) return;

    setState(() {
      _transcribing = true;
      _inlineError = null;
    });

    try {
      final repo = ref.read(conversationRepositoryProvider);
      final result = await repo.transcribeAudio(
        sessionId: session.id,
        filePath: audioPath,
      );
      if (!mounted) return;

      await _recorder.deleteTempFile(audioPath);
      setState(() {
        _transcribing = false;
        _pendingAudioPath = null;
        _pendingTranscript = result.transcript;
        _pendingSttDurationMs = result.durationMs;
        _pendingInputMode = 'voice';
        _pendingTurnIdempotencyKey = _uuid.v4();
      });
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _transcribing = false;
        _inlineError = error.message;
      });
    }
  }

  Future<void> _discardPendingRecording() async {
    final path = _pendingAudioPath;
    _pendingAudioPath = null;
    await _recorder.deleteTempFile(path);
  }

  void _discardPendingTranscript() {
    setState(() {
      _pendingTranscript = null;
      _pendingSttDurationMs = null;
      _pendingTurnIdempotencyKey = null;
      _inlineError = null;
    });
  }

  Future<void> _sendPendingVoiceTurn() async {
    final transcript = _pendingTranscript?.trim() ?? '';
    if (transcript.length < 2) {
      setState(() {
        _inlineError = '识别到的内容过短，请重录后再发送。';
      });
      return;
    }

    final key = _pendingTurnIdempotencyKey ?? _uuid.v4();
    _pendingTurnIdempotencyKey = key;

    await _submitTurn(
      textEn: transcript,
      inputMode: _pendingInputMode,
      sttDurationMs: _pendingSttDurationMs,
      idempotencyKey: key,
    );
  }

  Future<void> _sendTextFallbackTurn() async {
    final text = _textController.text.trim();
    if (text.length < 2) {
      setState(() {
        _inlineError = '请输入至少 2 个字符的英文回复。';
      });
      return;
    }

    final key = _pendingTurnIdempotencyKey ?? _uuid.v4();
    _pendingTurnIdempotencyKey = key;

    await _submitTurn(
      textEn: text,
      inputMode: 'text',
      sttDurationMs: null,
      idempotencyKey: key,
    );
  }

  Future<void> _submitTurn({
    required String textEn,
    required String inputMode,
    required int? sttDurationMs,
    required String idempotencyKey,
  }) async {
    final session = _session;
    if (session == null || !session.isActive || _sendingTurn) return;

    await _tts.stop();
    setState(() {
      _sendingTurn = true;
      _inlineError = null;
      _speakingKey = null;
    });

    try {
      final repo = ref.read(conversationRepositoryProvider);
      final result = await repo.submitTurn(
        sessionId: session.id,
        textEn: textEn,
        inputMode: inputMode,
        assistanceLevel: _currentAssistanceLevel,
        sttDurationMs: sttDurationMs,
        idempotencyKey: idempotencyKey,
      );
      if (!mounted) return;

      final existingIds = session.turns.map((t) => t.id).toSet();
      final nextTurns = List<ConversationTurnData>.from(session.turns);
      if (!existingIds.contains(result.userTurn.id)) {
        nextTurns.add(result.userTurn);
      }
      if (!existingIds.contains(result.assistantTurn.id)) {
        nextTurns.add(result.assistantTurn);
      }

      setState(() {
        _session = session.copyWith(
          turnCount: result.turnCount,
          highestAssistanceLevel: result.highestAssistanceLevel,
          turns: nextTurns,
        );
        _shouldWrapUp = result.shouldWrapUp;
        _sendingTurn = false;
        _pendingTranscript = null;
        _pendingSttDurationMs = null;
        _pendingTurnIdempotencyKey = null;
        _currentAssistanceLevel = 'none';
        _visibleAssistTier = 'none';
        _textController.clear();
      });

      _scrollToBottomSoon();
      unawaited(
        _speakLine(
          'turn_${result.assistantTurn.id}',
          result.assistantTurn.textEn,
        ),
      );
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _sendingTurn = false;
        _inlineError = error.message;
      });
    }
  }

  Future<void> _finishSession() async {
    final session = _session;
    if (session == null || !session.isActive || _finishing) return;

    if (session.turnCount == 0) {
      setState(() {
        _inlineError = '请至少完成 1 轮发言后再生成任务反馈。';
      });
      return;
    }

    await _tts.stop();
    await _discardPendingRecording();

    setState(() {
      _finishing = true;
      _inlineError = null;
      _speakingKey = null;
    });

    try {
      final repo = ref.read(conversationRepositoryProvider);
      final finished = await repo.finishConversation(
        sessionId: session.id,
        idempotencyKey: _uuid.v4(),
      );
      if (!mounted) return;

      setState(() {
        _session = session.copyWith(
          status: 'completed',
          highestAssistanceLevel: finished.highestAssistanceLevel,
          evidenceId: finished.evidenceId,
          summaryFeedback: finished.feedback,
          completedAt: finished.completedAt,
        );
        _finishing = false;
      });
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _finishing = false;
        _inlineError = error.message;
      });
    }
  }

  void _openAssistTier(String tier) {
    setState(() {
      if (_visibleAssistTier == tier) {
        _visibleAssistTier = 'none';
        return;
      }
      _visibleAssistTier = tier;
      if (tier == 'full_reference') {
        _currentAssistanceLevel = 'full_reference';
      } else if (tier == 'hint' && _currentAssistanceLevel == 'none') {
        _currentAssistanceLevel = 'hint';
      }
    });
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

  void _scrollToBottomSoon() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scrollController.hasClients) return;
      _scrollController.animateTo(
        _scrollController.position.maxScrollExtent + 120,
        duration: const Duration(milliseconds: 260),
        curve: Curves.easeOut,
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    final session = _session;
    final isActive = session?.isActive ?? false;
    final canFinish = isActive && (session?.turnCount ?? 0) >= 1 && !_finishing;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          _lesson?.title.isNotEmpty == true ? _lesson!.title : '语音陪练',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 4),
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
          if (isActive)
            TextButton(
              onPressed: canFinish ? _finishSession : null,
              child: Text(
                '结束反馈',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: canFinish
                      ? AppColors.brandPrimary
                      : AppColors.inkMuted,
                ),
              ),
            ),
          const SizedBox(width: 6),
        ],
      ),
      body: _buildBody(),
    );
  }

  Widget _buildBody() {
    if (_loading || _startingSession) {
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
                const SizedBox(
                  width: 32,
                  height: 32,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.5,
                    color: AppColors.brandPrimary,
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  _startingSession ? '正在进入角色并准备开场白' : '正在加载陪练会话',
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'AI 将扮演本课真实沟通对象发起语音对话，支持按需提示与任务反馈。',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 13,
                    color: AppColors.inkSecondary,
                    height: 1.45,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    if (_fatalError != null || _session == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                _fatalError ?? '未能加载陪练会话',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 14,
                  color: AppColors.dangerInk,
                  height: 1.45,
                ),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: 160,
                child: FilledButton(
                  onPressed: _loadLatestOrStart,
                  child: const Text('重新尝试'),
                ),
              ),
            ],
          ),
        ),
      );
    }

    final session = _session!;
    if (session.isCompleted && session.summaryFeedback != null) {
      return _buildCompletedFeedbackView(session);
    }

    return _buildActiveConversationView(session);
  }

  Widget _buildActiveConversationView(ConversationSessionData session) {
    final latestHint = session.latestCoachHint;
    final turnLimitReached = session.turnCount >= session.maxTurns;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
          child: _buildMissionHeader(session),
        ),
        Expanded(
          child: ListView(
            controller: _scrollController,
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 16),
            children: [
              ...session.turns.map(
                (turn) => _buildTurnBubble(turn, session.partnerRole),
              ),
              if (_sendingTurn || _finishing)
                Padding(
                  padding: const EdgeInsets.only(top: 4, bottom: 8),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 11,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.surface,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: AppColors.border),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: AppColors.brandAccent,
                            ),
                          ),
                          const SizedBox(width: 10),
                          Text(
                            _finishing
                                ? '正在生成本次沟通任务反馈...'
                                : '${session.partnerRole} 正在回复...',
                            style: const TextStyle(
                              fontSize: 13,
                              color: AppColors.inkSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              if ((_shouldWrapUp || turnLimitReached) && !_finishing)
                _buildWrapUpBanner(turnLimitReached),
            ],
          ),
        ),
        if (_visibleAssistTier != 'none' && latestHint != null)
          _buildAssistPanel(latestHint),
        if (_inlineError != null) _buildInlineErrorBanner(),
        _buildInteractionDock(session, latestHint, turnLimitReached),
      ],
    );
  }

  Widget _buildMissionHeader(ConversationSessionData session) {
    return InkWell(
      onTap: () => setState(() => _missionExpanded = !_missionExpanded),
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
        decoration: BoxDecoration(
          color: AppColors.brandAccentSoft,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: const Color(0xFFCFFAFE)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 2,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.surface,
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    '对方：${session.partnerRole}',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: AppColors.brandAccent,
                    ),
                  ),
                ),
                const Spacer(),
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
                  _missionExpanded
                      ? Icons.keyboard_arrow_up_rounded
                      : Icons.keyboard_arrow_down_rounded,
                  size: 18,
                  color: AppColors.brandAccent,
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              session.sceneContextZh,
              maxLines: _missionExpanded ? 6 : 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 13,
                color: AppColors.inkPrimary,
                height: 1.4,
              ),
            ),
            if (_missionExpanded &&
                _lesson?.goalDescription != null &&
                _lesson!.goalDescription!.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(
                '任务目标：${_lesson!.goalDescription!}',
                style: const TextStyle(
                  fontSize: 12,
                  color: AppColors.inkSecondary,
                  height: 1.4,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildTurnBubble(ConversationTurnData turn, String partnerRole) {
    final isSpeaking = _speakingKey == 'turn_${turn.id}';
    final showTranslation = _revealedTranslationIds.contains(turn.id);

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
              decoration: BoxDecoration(
                color: AppColors.brandPrimary,
                borderRadius: const BorderRadius.only(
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
                      onTap: () => _speakLine('turn_${turn.id}', turn.textEn),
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
                        turn.translationZh!.isNotEmpty) ...[
                      const SizedBox(width: 6),
                      InkWell(
                        onTap: () {
                          setState(() {
                            if (showTranslation) {
                              _revealedTranslationIds.remove(turn.id);
                            } else {
                              _revealedTranslationIds.add(turn.id);
                            }
                          });
                        },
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
                InkWell(
                  onTap: () => _speakLine('turn_${turn.id}', turn.textEn),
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
                if (showTranslation && turn.translationZh != null) ...[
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

  Widget _buildWrapUpBanner(bool turnLimitReached) {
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
                  ? '已达到本轮最大对话次数，点击查看沟通任务反馈。'
                  : '本次沟通目标已基本达成，可以收尾查看任务反馈。',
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
            onPressed: _finishing ? null : _finishSession,
            style: FilledButton.styleFrom(
              backgroundColor: AppColors.successInk,
              minimumSize: const Size(0, 36),
              padding: const EdgeInsets.symmetric(horizontal: 12),
            ),
            child: const Text('查看反馈', style: TextStyle(fontSize: 12.5)),
          ),
        ],
      ),
    );
  }

  Widget _buildAssistPanel(NextTurnAssistData assist) {
    final isFullRef = _visibleAssistTier == 'full_reference';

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
                onTap: () => setState(() => _visibleAssistTier = 'none'),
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
                  onPressed: () =>
                      _speakLine('assist_ref', assist.fullReferenceEn),
                  icon: Icon(
                    _speakingKey == 'assist_ref'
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

  Widget _buildInlineErrorBanner() {
    final canRetryStt = _pendingAudioPath != null && !_transcribing;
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
              _inlineError ?? '',
              style: const TextStyle(
                fontSize: 12.5,
                color: AppColors.dangerInk,
                height: 1.35,
              ),
            ),
          ),
          if (canRetryStt)
            TextButton(
              onPressed: _transcribePendingAudio,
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

  Widget _buildInteractionDock(
    ConversationSessionData session,
    NextTurnAssistData? latestHint,
    bool turnLimitReached,
  ) {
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
                Row(
                  children: [
                    _AssistChip(
                      label: '关键词提示',
                      active: _visibleAssistTier == 'hint',
                      used: _currentAssistanceLevel == 'hint' ||
                          _currentAssistanceLevel == 'full_reference',
                      onTap: () => _openAssistTier('hint'),
                    ),
                    const SizedBox(width: 8),
                    _AssistChip(
                      label: '看参考表达',
                      active: _visibleAssistTier == 'full_reference',
                      used: _currentAssistanceLevel == 'full_reference',
                      onTap: () => _openAssistTier('full_reference'),
                    ),
                    const Spacer(),
                    Text(
                      _currentAssistanceLevel == 'none'
                          ? '本轮无提示'
                          : _currentAssistanceLevel == 'hint'
                              ? '本轮已用提示'
                              : '本轮已看参考',
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppColors.inkMuted,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
              ],
              if (turnLimitReached)
                FilledButton.icon(
                  onPressed: _finishing ? null : _finishSession,
                  icon: const Icon(Icons.assessment_outlined, size: 19),
                  label: const Text('结束本次陪练并生成反馈'),
                )
              else if (_pendingTranscript != null)
                _buildTranscriptConfirmDock()
              else if (_textInputMode)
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
                _pendingTranscript ?? '',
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
                onPressed: _sendingTurn ? null : _discardPendingTranscript,
                icon: const Icon(Icons.mic_none_rounded, size: 18),
                label: const Text('重录'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              flex: 2,
              child: FilledButton.icon(
                onPressed: _sendingTurn ? null : _sendPendingVoiceTurn,
                icon: _sendingTurn
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.send_rounded, size: 18),
                label: Text(_sendingTurn ? '发送中...' : '确认发送'),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildVoiceRecordDock() {
    final formattedTime =
        '00:${_recordSeconds.toString().padLeft(2, '0')} / 01:00';

    return Row(
      children: [
        Expanded(
          child: FilledButton.icon(
            onPressed: (_transcribing || _sendingTurn || _finishing)
                ? null
                : _toggleRecording,
            style: FilledButton.styleFrom(
              backgroundColor: _isRecording
                  ? AppColors.dangerInk
                  : AppColors.brandPrimary,
              minimumSize: const Size.fromHeight(50),
            ),
            icon: _transcribing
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
              _transcribing
                  ? '正在识别语音...'
                  : _isRecording
                      ? '点击结束录音  $formattedTime'
                      : '点击开始说话',
            ),
          ),
        ),
        const SizedBox(width: 10),
        OutlinedButton(
          onPressed: (_isRecording || _transcribing || _sendingTurn)
              ? null
              : () => setState(() {
                    _textInputMode = true;
                    _inlineError = null;
                  }),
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
          onPressed: _sendingTurn
              ? null
              : () => setState(() {
                    _textInputMode = false;
                    _inlineError = null;
                  }),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(48, 48),
            padding: EdgeInsets.zero,
          ),
          child: const Icon(Icons.mic_none_rounded, size: 20),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: TextField(
            controller: _textController,
            enabled: !_sendingTurn,
            minLines: 1,
            maxLines: 3,
            textInputAction: TextInputAction.send,
            onSubmitted: (_) => _sendTextFallbackTurn(),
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
          onPressed: _sendingTurn ? null : _sendTextFallbackTurn,
          style: FilledButton.styleFrom(
            minimumSize: const Size(64, 48),
            padding: const EdgeInsets.symmetric(horizontal: 14),
          ),
          child: _sendingTurn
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

  Widget _buildCompletedFeedbackView(ConversationSessionData session) {
    final feedback = session.summaryFeedback!;
    final (bannerBg, bannerBorder, bannerInk, bannerTitle) =
        switch (feedback.outcome) {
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

    final assistTag = switch (session.highestAssistanceLevel) {
      'none' => '全程独立完成',
      'hint' => '借助提示完成',
      _ => '借助完整参考完成',
    };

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
                    const SizedBox(height: 10),
                    Text(
                      feedback.overallFeedback,
                      style: const TextStyle(
                        fontSize: 14,
                        color: AppColors.inkPrimary,
                        height: 1.5,
                      ),
                    ),
                  ],
                ),
              ),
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
                  final speaking = _speakingKey == speakKey;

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
                                  _speakLine(speakKey, corr.suggestedSegment),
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
                onPressed: () => setState(
                  () => _showTranscriptInFeedback = !_showTranscriptInFeedback,
                ),
                icon: Icon(
                  _showTranscriptInFeedback
                      ? Icons.expand_less_rounded
                      : Icons.forum_outlined,
                  size: 18,
                ),
                label: Text(
                  _showTranscriptInFeedback
                      ? '收起本次对话记录'
                      : '查看本次对话记录（${session.turnCount} 轮）',
                ),
              ),
              if (_showTranscriptInFeedback) ...[
                const SizedBox(height: 12),
                ...session.turns.map(
                  (turn) => _buildTurnBubble(turn, session.partnerRole),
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
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => context.pop(),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                      child: const Text('返回课程'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FilledButton(
                      onPressed: () => _startNewSession(forceNew: true),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                      child: const Text('再来一轮陪练'),
                    ),
                  ),
                ],
              ),
            ),
          ),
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
  });

  final String label;
  final bool active;
  final bool used;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
        decoration: BoxDecoration(
          color: active
              ? AppColors.brandPrimary
              : used
                  ? AppColors.brandPrimarySoft
                  : AppColors.surfaceMuted,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: active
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
            color: active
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
