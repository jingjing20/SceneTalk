import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../core/audio/voice_recorder_service.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../learning/tts_service.dart';
import 'conversation_models.dart';
import 'conversation_repository.dart';
import 'widgets/conversation_feedback_view.dart';
import 'widgets/conversation_interaction_dock.dart';
import 'widgets/conversation_mission_header.dart';
import 'widgets/conversation_turn_bubble.dart';

class VoiceRoleplayScreen extends ConsumerStatefulWidget {
  const VoiceRoleplayScreen({
    super.key,
    this.lessonId,
    this.scenarioId,
    this.mode = 'practice',
  });

  final String? lessonId;
  final String? scenarioId;
  final String mode;

  @override
  ConsumerState<VoiceRoleplayScreen> createState() =>
      _VoiceRoleplayScreenState();
}

class _VoiceRoleplayScreenState extends ConsumerState<VoiceRoleplayScreen> {
  static const _uuid = Uuid();
  static const _maxRecordSeconds = 60;

  late final TtsService _tts;
  final VoiceRecorderService _recorder = VoiceRecorderService();
  final ScrollController _scrollController = ScrollController();
  final TextEditingController _textController = TextEditingController();

  ConversationLessonBrief? _lesson;
  ScenarioExamBrief? _scenarioExam;
  ConversationSessionData? _session;
  bool _scenarioLocked = false;

  bool get _isLessonExam => widget.mode == 'lesson_exam';
  bool get _isScenarioExam => widget.mode == 'scenario_exam';
  bool get _isExam => _isLessonExam || _isScenarioExam;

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
  final Set<String> _revealedEnglishTurnIds = {};
  final Set<String> _everRevealedTranslationIds = {};
  final Set<String> _everRevealedEnglishTurnIds = {};
  String? _speakingKey;
  SpeechSpeed _speechSpeed = SpeechSpeed.normal;

  @override
  void initState() {
    super.initState();
    _tts = TtsService(dio: ref.read(dioProvider));
    _loadLatestOrStart();
  }

  @override
  void didUpdateWidget(covariant VoiceRoleplayScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.lessonId != widget.lessonId ||
        oldWidget.scenarioId != widget.scenarioId ||
        oldWidget.mode != widget.mode) {
      _recordTimer?.cancel();
      _tts.stop();
      _recorder.deleteTempFile(_pendingAudioPath);
      _pendingAudioPath = null;
      _lesson = null;
      _scenarioExam = null;
      _session = null;
      _scenarioLocked = false;
      _currentAssistanceLevel = 'none';
      _visibleAssistTier = 'none';
      _pendingTranscript = null;
      _pendingSttDurationMs = null;
      _pendingTurnIdempotencyKey = null;
      _revealedTranslationIds.clear();
      _revealedEnglishTurnIds.clear();
      _everRevealedTranslationIds.clear();
      _everRevealedEnglishTurnIds.clear();
      _loadLatestOrStart();
    }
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
      _scenarioLocked = false;
      _fatalError = null;
      _inlineError = null;
    });

    try {
      final repo = ref.read(conversationRepositoryProvider);
      if (_isScenarioExam) {
        final scenarioId = widget.scenarioId ?? '';
        final latest = await repo.fetchLatestScenarioExam(scenarioId);
        if (!mounted) return;

        _scenarioExam = latest.scenario;
        if (!latest.scenario.unlocked && latest.session == null) {
          setState(() {
            _scenarioLocked = true;
            _loading = false;
          });
          return;
        }
        if (latest.session != null) {
          final session = latest.session!;
          setState(() {
            _session = session;
            _syncRevealsFromSession(session);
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
        return;
      }

      final lessonId = widget.lessonId ?? '';
      final latest = await repo.fetchLatestConversation(
        lessonId,
        mode: widget.mode,
      );
      if (!mounted) return;

      _lesson = latest.lesson;
      if (latest.session != null) {
        final session = latest.session!;
        setState(() {
          _session = session;
          _syncRevealsFromSession(session);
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
      _revealedEnglishTurnIds.clear();
      _everRevealedTranslationIds.clear();
      _everRevealedEnglishTurnIds.clear();
    });

    try {
      final repo = ref.read(conversationRepositoryProvider);
      final session = _isScenarioExam
          ? await repo.startScenarioExam(
              scenarioId: widget.scenarioId ?? '',
              idempotencyKey: _uuid.v4(),
              forceNew: forceNew,
            )
          : await repo.startConversation(
              lessonId: widget.lessonId ?? '',
              idempotencyKey: _uuid.v4(),
              forceNew: forceNew,
              mode: widget.mode,
            );
      if (!mounted) return;

      setState(() {
        _session = session;
        _syncRevealsFromSession(session);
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
        revealedTranscriptTurnIds:
            _isExam ? _everRevealedEnglishTurnIds.toList() : const [],
        revealedTranslationTurnIds: _everRevealedTranslationIds.toList(),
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
          hintCount: result.hintCount,
          maxHints: result.maxHints,
          highestAssistanceLevel: result.highestAssistanceLevel,
          interactionMetrics: result.interactionMetrics,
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
        revealedTranscriptTurnIds:
            _isExam ? _everRevealedEnglishTurnIds.toList() : const [],
        revealedTranslationTurnIds: _everRevealedTranslationIds.toList(),
      );
      if (!mounted) return;

      setState(() {
        _session = session.copyWith(
          status: 'completed',
          hintCount: finished.hintCount,
          maxHints: finished.maxHints,
          passed: finished.passed,
          highestAssistanceLevel: finished.highestAssistanceLevel,
          interactionMetrics: finished.interactionMetrics,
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
    if (_isExam) {
      if (tier != 'hint') return;
      final session = _session;
      final alreadyUsedThisTurn = _currentAssistanceLevel == 'hint';
      if (!alreadyUsedThisTurn && session != null && !session.canUseHint) {
        return;
      }
    }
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

    final titleText = _isScenarioExam
        ? (_scenarioExam?.title.isNotEmpty == true
            ? '大考 · ${_scenarioExam!.title}'
            : '场景综合大考')
        : _isLessonExam
            ? (_lesson?.title.isNotEmpty == true
                ? '通关考 · ${_lesson!.title}'
                : '小节通关考')
            : (_lesson?.title.isNotEmpty == true ? _lesson!.title : '语音陪练');

    return Scaffold(
      appBar: AppBar(
        title: Text(
          titleText,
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
                _isExam ? '交卷评分' : '结束反馈',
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
                  _startingSession
                      ? (_isScenarioExam
                          ? '正在准备场景综合大考'
                          : _isLessonExam
                              ? '正在准备小节通关考'
                              : '正在进入角色并准备开场白')
                      : (_isExam ? '正在加载考试会话' : '正在加载陪练会话'),
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  _isExam
                      ? '本场考核禁止查看完整参考表达，最多允许使用 1 次关键词提示，保留文字输入兜底。'
                      : 'AI 将扮演本课真实沟通对象发起语音对话，支持按需提示与任务反馈。',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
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

    if (_scenarioLocked && _scenarioExam != null) {
      return LockedScenarioExamView(
        scenario: _scenarioExam!,
        onBack: () => context.pop(),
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
      return ConversationFeedbackView(
        session: session,
        lesson: _lesson,
        lessonId: widget.lessonId,
        speakingKey: _speakingKey,
        showTranscript: _showTranscriptInFeedback,
        revealedTranslationIds: _revealedTranslationIds,
        onToggleTranscript: () => setState(
          () => _showTranscriptInFeedback = !_showTranscriptInFeedback,
        ),
        onSpeakLine: _speakLine,
        onToggleTranslation: _toggleTranslation,
        onRestart: () => _startNewSession(forceNew: true),
        onOpenNextLesson: (nextLessonId) =>
            context.pushReplacement('/lessons/$nextLessonId'),
        onSwitchToPractice: () => context.pushReplacement(
          '/lessons/${widget.lessonId}/conversation?mode=practice',
        ),
        onSwitchToLessonExam: () => context.pushReplacement(
          '/lessons/${widget.lessonId}/conversation?mode=lesson_exam',
        ),
        onBack: () => context.pop(),
      );
    }

    return _buildActiveConversationView(session);
  }

  void _syncRevealsFromSession(ConversationSessionData session) {
    _everRevealedEnglishTurnIds.clear();
    _everRevealedTranslationIds.clear();
    _revealedEnglishTurnIds.clear();
    _revealedTranslationIds.clear();
    for (final turn in session.turns) {
      if (turn.isUser) continue;
      if (turn.transcriptRevealed) {
        _everRevealedEnglishTurnIds.add(turn.id);
        _revealedEnglishTurnIds.add(turn.id);
      }
      if (turn.translationRevealed) {
        _everRevealedTranslationIds.add(turn.id);
        _revealedTranslationIds.add(turn.id);
      }
    }
  }

  void _toggleTranslation(String turnId) {
    setState(() {
      if (_revealedTranslationIds.contains(turnId)) {
        _revealedTranslationIds.remove(turnId);
      } else {
        _revealedTranslationIds.add(turnId);
        if (_session?.isActive == true) {
          _everRevealedTranslationIds.add(turnId);
        }
      }
    });
  }

  void _toggleEnglishReveal(String turnId) {
    setState(() {
      if (_revealedEnglishTurnIds.contains(turnId)) {
        _revealedEnglishTurnIds.remove(turnId);
      } else {
        _revealedEnglishTurnIds.add(turnId);
        if (_session?.isActive == true && _isExam) {
          _everRevealedEnglishTurnIds.add(turnId);
        }
      }
    });
  }

  Widget _buildActiveConversationView(ConversationSessionData session) {
    final latestHint = session.latestCoachHint;
    final turnLimitReached = session.turnCount >= session.maxTurns;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
          child: ConversationMissionHeader(
            session: session,
            expanded: _missionExpanded,
            onToggleExpanded: () =>
                setState(() => _missionExpanded = !_missionExpanded),
            lesson: _lesson,
            scenarioExam: _scenarioExam,
          ),
        ),
        Expanded(
          child: ListView(
            controller: _scrollController,
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 16),
            children: [
              ...session.turns.map(
                (turn) => ConversationTurnBubble(
                  turn: turn,
                  partnerRole: session.partnerRole,
                  isSpeaking: _speakingKey == 'turn_${turn.id}',
                  showTranslation: _revealedTranslationIds.contains(turn.id),
                  hideEnglishByDefault: _isExam,
                  englishRevealed:
                      !_isExam || _revealedEnglishTurnIds.contains(turn.id),
                  onToggleEnglish: () => _toggleEnglishReveal(turn.id),
                  onSpeak: () => _speakLine('turn_${turn.id}', turn.textEn),
                  onToggleTranslation: () => _toggleTranslation(turn.id),
                ),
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
                ConversationWrapUpBanner(
                  turnLimitReached: turnLimitReached,
                  isExam: _isExam,
                  finishing: _finishing,
                  onFinish: _finishSession,
                ),
            ],
          ),
        ),
        if (_visibleAssistTier != 'none' && latestHint != null)
          ConversationAssistPanel(
            assist: latestHint,
            visibleAssistTier: _visibleAssistTier,
            speakingKey: _speakingKey,
            onClose: () => setState(() => _visibleAssistTier = 'none'),
            onSpeakReference: () =>
                _speakLine('assist_ref', latestHint.fullReferenceEn),
          ),
        if (_inlineError != null)
          ConversationInlineErrorBanner(
            message: _inlineError!,
            canRetryStt: _pendingAudioPath != null && !_transcribing,
            onRetryStt: _transcribePendingAudio,
          ),
        ConversationInteractionDock(
          session: session,
          latestHint: latestHint,
          turnLimitReached: turnLimitReached,
          isExam: _isExam,
          currentAssistanceLevel: _currentAssistanceLevel,
          visibleAssistTier: _visibleAssistTier,
          pendingTranscript: _pendingTranscript,
          textInputMode: _textInputMode,
          isRecording: _isRecording,
          recordSeconds: _recordSeconds,
          transcribing: _transcribing,
          sendingTurn: _sendingTurn,
          finishing: _finishing,
          textController: _textController,
          onOpenAssistTier: _openAssistTier,
          onFinish: _finishSession,
          onDiscardPendingTranscript: _discardPendingTranscript,
          onSendPendingVoiceTurn: _sendPendingVoiceTurn,
          onToggleRecording: _toggleRecording,
          onSetTextInputMode: (enabled) => setState(() {
            _textInputMode = enabled;
            _inlineError = null;
          }),
          onSendTextFallbackTurn: _sendTextFallbackTurn,
        ),
      ],
    );
  }
}
