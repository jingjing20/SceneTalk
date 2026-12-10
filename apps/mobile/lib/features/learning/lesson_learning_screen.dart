import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import 'learning_models.dart';
import 'learning_repository.dart';
import 'tts_service.dart';
import 'widgets/listening_comprehension_section.dart';
import 'widgets/shadowing_practice_sheet.dart';

class LessonLearningScreen extends ConsumerStatefulWidget {
  const LessonLearningScreen({super.key, required this.lessonId});

  final String lessonId;

  @override
  ConsumerState<LessonLearningScreen> createState() =>
      _LessonLearningScreenState();
}

class _LessonLearningScreenState extends ConsumerState<LessonLearningScreen>
    with WidgetsBindingObserver {
  static const _uuid = Uuid();
  static const _pollInterval = Duration(seconds: 2);

  late final TtsService _tts;
  Timer? _pollTimer;

  LessonMaterialResponse? _data;
  bool _loading = true;
  bool _autoTriggerSent = false;
  bool _submittingRegenerate = false;
  String? _loadError;

  String _activeSection = 'expressions';
  bool _sectionInitialized = false;
  Set<String> _checkedIds = {};
  bool _showDialogueChinese = true;
  bool _goalExpanded = false;

  SpeechSpeed _speed = SpeechSpeed.normal;
  String? _speakingKey;
  bool _playingDialogueSequence = false;

  @override
  void initState() {
    super.initState();
    _tts = TtsService(dio: ref.read(dioProvider));
    WidgetsBinding.instance.addObserver(this);
    _fetchMaterial();
  }

  @override
  void didUpdateWidget(covariant LessonLearningScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.lessonId != widget.lessonId) {
      _tts.stop();
      _pollTimer?.cancel();
      _pollTimer = null;
      _data = null;
      _loading = true;
      _autoTriggerSent = false;
      _sectionInitialized = false;
      _checkedIds = {};
      _speakingKey = null;
      _playingDialogueSequence = false;
      _fetchMaterial();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pollTimer?.cancel();
    _tts.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _fetchMaterial(silent: true);
    }
  }

  Future<void> _fetchMaterial({bool silent = false}) async {
    if (!silent && mounted) {
      setState(() {
        _loading = true;
        _loadError = null;
      });
    }

    try {
      final response = await ref
          .read(learningRepositoryProvider)
          .fetchLessonMaterial(widget.lessonId);
      if (!mounted) return;

      setState(() {
        _data = response;
        _loading = false;
        _loadError = null;
        _checkedIds = response.progress.checkedItemIds.toSet();
        if (!_sectionInitialized) {
          final savedSection = response.progress.lastSection;
          if (savedSection == 'dialogue') {
            _activeSection = 'dialogue';
          } else if (savedSection == 'listening') {
            _activeSection = 'listening';
          } else {
            _activeSection = 'expressions';
          }
          _sectionInitialized = true;
        }
      });

      final material = response.material;
      if (material == null && !_autoTriggerSent) {
        _autoTriggerSent = true;
        await _triggerGenerate(forceRegenerate: false);
        return;
      }

      if (material != null && material.isPending) {
        _ensurePolling();
      } else {
        _pollTimer?.cancel();
        _pollTimer = null;
      }
    } on ApiFailure catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError = e.message;
      });
    }
  }

  void _ensurePolling() {
    if (_pollTimer != null && _pollTimer!.isActive) return;
    _pollTimer = Timer.periodic(_pollInterval, (_) {
      _fetchMaterial(silent: true);
    });
  }

  Future<void> _triggerGenerate({required bool forceRegenerate}) async {
    setState(() => _submittingRegenerate = true);
    try {
      await _tts.stop();
      await ref.read(learningRepositoryProvider).generateMaterial(
            lessonId: widget.lessonId,
            idempotencyKey: _uuid.v4(),
            forceRegenerate: forceRegenerate,
          );
      if (!mounted) return;
      setState(() => _submittingRegenerate = false);
      await _fetchMaterial(silent: true);
    } on ApiFailure catch (e) {
      if (!mounted) return;
      setState(() => _submittingRegenerate = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
    }
  }

  Future<void> _toggleSpeed() async {
    final next =
        _speed == SpeechSpeed.normal ? SpeechSpeed.slow : SpeechSpeed.normal;
    setState(() => _speed = next);
    await _tts.setSpeed(next);
  }

  Future<void> _speakLine(String key, String text) async {
    if (_speakingKey == key && !_playingDialogueSequence) {
      await _tts.stop();
      if (mounted) {
        setState(() => _speakingKey = null);
      }
      return;
    }

    setState(() {
      _playingDialogueSequence = false;
      _speakingKey = key;
    });

    try {
      await _tts.speak(text);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('语音朗读暂不可用，不影响教材学习')),
        );
      }
    } finally {
      if (mounted && _speakingKey == key && !_playingDialogueSequence) {
        setState(() => _speakingKey = null);
      }
    }
  }

  Future<void> _toggleDialoguePlayback(List<DialogueTurnItem> turns) async {
    if (_playingDialogueSequence) {
      await _tts.stop();
      if (mounted) {
        setState(() {
          _playingDialogueSequence = false;
          _speakingKey = null;
        });
      }
      return;
    }

    if (turns.isEmpty) return;

    setState(() => _playingDialogueSequence = true);
    try {
      await _tts.playSequence(
        lines: turns.map((t) => t.english).toList(),
        onLineStart: (index) {
          if (mounted) {
            setState(() => _speakingKey = 'dialogue_$index');
          }
        },
        onFinish: () {
          if (mounted) {
            setState(() {
              _playingDialogueSequence = false;
              _speakingKey = null;
            });
          }
        },
      );
    } catch (_) {
      if (mounted) {
        setState(() {
          _playingDialogueSequence = false;
          _speakingKey = null;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('语音朗读暂不可用，不影响教材学习')),
        );
      }
    }
  }

  Future<void> _switchSection(String section) async {
    if (_activeSection == section) return;
    await _tts.stop();
    setState(() {
      _activeSection = section;
      _speakingKey = null;
      _playingDialogueSequence = false;
    });
    _syncProgressSilently(lastSection: section);
  }

  Future<void> _toggleExpressionChecked(String knowledgeItemId) async {
    final nextSet = Set<String>.from(_checkedIds);
    if (nextSet.contains(knowledgeItemId)) {
      nextSet.remove(knowledgeItemId);
    } else {
      nextSet.add(knowledgeItemId);
    }

    setState(() => _checkedIds = nextSet);
    await _syncProgressSilently(
      status: 'in_progress',
      lastSection: _activeSection,
      checkedItemIds: nextSet.toList(),
    );
  }

  Future<void> _syncProgressSilently({
    String? status,
    String? lastSection,
    List<String>? checkedItemIds,
  }) async {
    try {
      final updated = await ref.read(learningRepositoryProvider).updateProgress(
            lessonId: widget.lessonId,
            status: status,
            lastSection: lastSection,
            checkedItemIds: checkedItemIds,
          );
      if (!mounted || _data == null) return;
      setState(() {
        _data = LessonMaterialResponse(
          lesson: _data!.lesson,
          material: _data!.material,
          progress: updated,
          nextLessonId: _data!.nextLessonId,
        );
      });
    } catch (_) {
      // Keep UI responsive; next explicit action or reload will resync.
    }
  }

  Future<void> _openConversation({required String mode}) async {
    await _tts.stop();
    if (!mounted) return;
    await context.push('/lessons/${widget.lessonId}/conversation?mode=$mode');
    if (mounted) {
      await _fetchMaterial(silent: true);
    }
  }

  Future<void> _openShadowingSheet({
    required String targetText,
    required String meaningZh,
  }) async {
    await _tts.stop();
    if (!mounted) return;
    setState(() {
      _speakingKey = null;
      _playingDialogueSequence = false;
    });

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.canvas,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => ShadowingPracticeSheet(
        lessonId: widget.lessonId,
        targetText: targetText,
        meaningZh: meaningZh,
        initialSpeed: _speed,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final material = _data?.material;
    final showTools = material != null && material.isSucceeded;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          _data?.lesson.title ?? '课程学习',
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          if (showTools) ...[
            InkWell(
              onTap: _toggleSpeed,
              borderRadius: BorderRadius.circular(18),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 5,
                ),
                decoration: BoxDecoration(
                  color: _speed == SpeechSpeed.slow
                      ? AppColors.brandAccentSoft
                      : AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: _speed == SpeechSpeed.slow
                        ? AppColors.brandAccent
                        : AppColors.border,
                  ),
                ),
                child: Text(
                  _speed == SpeechSpeed.slow ? '0.75x 慢速' : '1.0x 常速',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: _speed == SpeechSpeed.slow
                        ? AppColors.brandAccent
                        : AppColors.inkPrimary,
                  ),
                ),
              ),
            ),
            PopupMenuButton<String>(
              icon: const Icon(
                Icons.more_horiz_rounded,
                color: AppColors.inkSecondary,
              ),
              onSelected: (value) {
                if (value == 'regenerate') {
                  _triggerGenerate(forceRegenerate: true);
                }
              },
              itemBuilder: (context) => const [
                PopupMenuItem(
                  value: 'regenerate',
                  child: Text('重新生成本课教材'),
                ),
              ],
            ),
          ],
          const SizedBox(width: 4),
        ],
      ),
      body: _buildBody(material),
      bottomNavigationBar:
          _data?.lesson.communicationTask != null ? _buildBottomBar() : null,
    );
  }

  Widget _buildBody(LessonMaterialData? material) {
    if (_loading) {
      return const Center(
        child: CircularProgressIndicator(strokeWidth: 2),
      );
    }

    if (_loadError != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                _loadError!,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 14,
                  color: AppColors.dangerInk,
                ),
              ),
              const SizedBox(height: 16),
              OutlinedButton(
                onPressed: () => _fetchMaterial(),
                child: const Text('重新加载'),
              ),
            ],
          ),
        ),
      );
    }

    if (_data == null) {
      return const Center(child: Text('未找到课程信息'));
    }

    if (material == null || material.isPending) {
      return _buildPendingView(_data!.lesson);
    }

    if (material.isFailed) {
      return _buildFailedView(material);
    }

    final content = material.content;
    if (content == null) {
      return _buildFailedView(material);
    }

    return _buildSucceededView(_data!, content);
  }

  Widget _buildPendingView(LessonOutlineData lesson) {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 56,
                    height: 56,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: AppColors.brandPrimarySoft,
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: const SizedBox(
                      width: 26,
                      height: 26,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.5,
                        color: AppColors.brandPrimary,
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),
                  const Text(
                    '正在编写本课实战教材',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'AI 正在结合你的水平整理核心表达、对方常说意图与完整情景对话，通常需要 10–30 秒。切后台或退出重进会自动恢复。',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      color: AppColors.inkSecondary,
                      height: 1.55,
                    ),
                  ),
                  if (lesson.communicationTask != null) ...[
                    const SizedBox(height: 20),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: AppColors.surfaceMuted,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            '本课沟通目标',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: AppColors.inkMuted,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            lesson.communicationTask!.goalDescription,
                            style: const TextStyle(
                              fontSize: 13,
                              color: AppColors.inkPrimary,
                              height: 1.4,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildFailedView(LessonMaterialData material) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(22),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: AppColors.dangerBg,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Icon(
                          Icons.error_outline_rounded,
                          color: AppColors.dangerInk,
                        ),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Text(
                          '教材生成未完成',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(
                    material.failureMessage ?? '教材生成失败，请点击下方按钮重试。',
                    style: const TextStyle(
                      fontSize: 14,
                      color: AppColors.inkSecondary,
                      height: 1.5,
                    ),
                  ),
                  const SizedBox(height: 18),
                  FilledButton(
                    onPressed: _submittingRegenerate
                        ? null
                        : () => _triggerGenerate(forceRegenerate: true),
                    child: _submittingRegenerate
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Text('重新生成教材'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSucceededView(
    LessonMaterialResponse response,
    LessonMaterialContent content,
  ) {
    final total = content.totalExpressions;
    final checkedCount = content.groups
        .expand((g) => g.expressions)
        .where((e) => _checkedIds.contains(e.knowledgeItemId))
        .length;
    final ratio = total > 0 ? checkedCount / total : 0.0;
    final isCompleted = response.progress.isCompleted;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _GoalHeaderCard(
                overview: content.lessonOverview,
                goal: response.lesson.communicationTask?.goalDescription,
                criteria: response.lesson.communicationTask?.successCriteria,
                expanded: _goalExpanded,
                onToggle: () => setState(() => _goalExpanded = !_goalExpanded),
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    isCompleted
                        ? '已完成本课学习'
                        : '已理解 $checkedCount / $total 条核心表达',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: isCompleted
                          ? AppColors.successInk
                          : AppColors.inkSecondary,
                    ),
                  ),
                  Text(
                    'v${response.material?.version ?? 1}',
                    style: const TextStyle(
                      fontSize: 11,
                      color: AppColors.inkMuted,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(
                  value: isCompleted ? 1.0 : ratio,
                  minHeight: 5,
                  backgroundColor: AppColors.border,
                  color: isCompleted
                      ? AppColors.successInk
                      : AppColors.brandAccent,
                ),
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(4),
                decoration: BoxDecoration(
                  color: AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: _SectionTabButton(
                        label: '核心表达 ($total)',
                        active: _activeSection == 'expressions',
                        onTap: () => _switchSection('expressions'),
                      ),
                    ),
                    Expanded(
                      child: _SectionTabButton(
                        label: '听懂对方 (${content.listeningIntents.length})',
                        active: _activeSection == 'listening',
                        onTap: () => _switchSection('listening'),
                      ),
                    ),
                    Expanded(
                      child: _SectionTabButton(
                        label: '情景对话 (${content.dialogue.turns.length} 轮)',
                        active: _activeSection == 'dialogue',
                        onTap: () => _switchSection('dialogue'),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: _activeSection == 'expressions'
              ? _buildExpressionsTab(content)
              : _activeSection == 'listening'
                  ? ListeningComprehensionSection(
                      lessonId: widget.lessonId,
                      intents: content.listeningIntents,
                      tts: _tts,
                      onGoToDialogue: () => _switchSection('dialogue'),
                    )
                  : _buildDialogueTab(content.dialogue),
        ),
      ],
    );
  }

  Widget _buildExpressionsTab(LessonMaterialContent content) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 2, 20, 28),
      children: [
        for (var gIdx = 0; gIdx < content.groups.length; gIdx++) ...[
          Padding(
            padding: EdgeInsets.only(top: gIdx == 0 ? 0 : 12, bottom: 10),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.brandPrimary,
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    (gIdx + 1).toString().padLeft(2, '0'),
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    content.groups[gIdx].title,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                ),
              ],
            ),
          ),
          ...content.groups[gIdx].expressions.map((expr) {
            final checked = _checkedIds.contains(expr.knowledgeItemId);
            final phraseKey = 'expr_${expr.knowledgeItemId}';
            final exampleKey = 'ex_${expr.knowledgeItemId}';
            return Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _ExpressionCard(
                expression: expr,
                checked: checked,
                speakingPhrase: _speakingKey == phraseKey,
                speakingExample: _speakingKey == exampleKey,
                onSpeakPhrase: () => _speakLine(phraseKey, expr.english),
                onSpeakExample: () => _speakLine(exampleKey, expr.exampleEn),
                onShadow: () => _openShadowingSheet(
                  targetText: expr.english,
                  meaningZh: expr.meaningZh,
                ),
                onToggleChecked: () =>
                    _toggleExpressionChecked(expr.knowledgeItemId),
              ),
            );
          }),
        ],
      ],
    );
  }

  Widget _buildDialogueTab(LessonDialogueData dialogue) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 2, 20, 28),
      children: [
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
              const Text(
                '微场景设定',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkMuted,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                dialogue.setting,
                style: const TextStyle(
                  fontSize: 13,
                  color: AppColors.inkPrimary,
                  height: 1.45,
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => _toggleDialoguePlayback(dialogue.turns),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(40),
                        backgroundColor: _playingDialogueSequence
                            ? AppColors.brandPrimarySoft
                            : AppColors.surface,
                        side: BorderSide(
                          color: _playingDialogueSequence
                              ? AppColors.brandPrimary
                              : AppColors.border,
                        ),
                      ),
                      icon: Icon(
                        _playingDialogueSequence
                            ? Icons.stop_rounded
                            : Icons.play_arrow_rounded,
                        size: 18,
                        color: AppColors.brandPrimary,
                      ),
                      label: Text(
                        _playingDialogueSequence ? '停止连播' : '连播整段对话',
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.brandPrimary,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  OutlinedButton.icon(
                    onPressed: () => setState(
                      () => _showDialogueChinese = !_showDialogueChinese,
                    ),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(0, 40),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                    ),
                    icon: Icon(
                      _showDialogueChinese
                          ? Icons.visibility_off_outlined
                          : Icons.visibility_outlined,
                      size: 16,
                      color: AppColors.inkSecondary,
                    ),
                    label: Text(
                      _showDialogueChinese ? '隐藏译文' : '显示译文',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        ...dialogue.turns.asMap().entries.map((entry) {
          final index = entry.key;
          final turn = entry.value;
          final turnKey = 'dialogue_$index';
          final active = _speakingKey == turnKey;

          return Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Align(
              alignment:
                  turn.isLearner ? Alignment.centerRight : Alignment.centerLeft,
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: MediaQuery.of(context).size.width * 0.84,
                ),
                child: InkWell(
                  onTap: () => _speakLine(turnKey, turn.english),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: turn.isLearner
                          ? AppColors.brandPrimarySoft
                          : AppColors.surface,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: active
                            ? AppColors.brandAccent
                            : turn.isLearner
                                ? const Color(0xFFD0DFEF)
                                : AppColors.border,
                        width: active ? 1.5 : 1,
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              turn.isLearner
                                  ? '${turn.speaker}（你）'
                                  : turn.speaker,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: turn.isLearner
                                    ? AppColors.brandPrimary
                                    : AppColors.brandAccent,
                              ),
                            ),
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                if (turn.isLearner) ...[
                                  InkWell(
                                    onTap: () => _openShadowingSheet(
                                      targetText: turn.english,
                                      meaningZh: turn.chinese,
                                    ),
                                    borderRadius: BorderRadius.circular(14),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 3,
                                      ),
                                      decoration: BoxDecoration(
                                        color: AppColors.surface,
                                        borderRadius: BorderRadius.circular(14),
                                        border: Border.all(
                                          color: const Color(0xFFBBD0E8),
                                        ),
                                      ),
                                      child: const Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Icon(
                                            Icons.mic_none_rounded,
                                            size: 13,
                                            color: AppColors.brandPrimary,
                                          ),
                                          SizedBox(width: 3),
                                          Text(
                                            '跟读',
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w600,
                                              color: AppColors.brandPrimary,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                ],
                                Icon(
                                  active
                                      ? Icons.volume_up_rounded
                                      : Icons.volume_up_outlined,
                                  size: 16,
                                  color: active
                                      ? AppColors.brandAccent
                                      : AppColors.inkMuted,
                                ),
                              ],
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          turn.english,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkPrimary,
                            height: 1.4,
                          ),
                        ),
                        if (_showDialogueChinese) ...[
                          const SizedBox(height: 5),
                          Text(
                            turn.chinese,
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
                ),
              ),
            ),
          );
        }),
      ],
    );
  }

  Widget _buildBottomBar() {
    final isPassed = _data?.progress.isCompleted ?? false;
    final nextLessonId = _data?.nextLessonId;

    return SafeArea(
      top: false,
      child: Container(
        padding: const EdgeInsets.fromLTRB(20, 10, 20, 14),
        decoration: const BoxDecoration(
          color: AppColors.canvas,
          border: Border(top: BorderSide(color: AppColors.border)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (isPassed) ...[
              Container(
                width: double.infinity,
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 7,
                ),
                decoration: BoxDecoration(
                  color: AppColors.successBg,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Row(
                  children: [
                    Icon(
                      Icons.verified_rounded,
                      size: 16,
                      color: AppColors.successInk,
                    ),
                    SizedBox(width: 6),
                    Text(
                      '本课小节通关考已通过',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w600,
                        color: AppColors.successInk,
                      ),
                    ),
                  ],
                ),
              ),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => _openConversation(mode: 'practice'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(44),
                        side: const BorderSide(color: AppColors.brandAccent),
                        foregroundColor: AppColors.brandAccent,
                        backgroundColor: AppColors.brandAccentSoft,
                      ),
                      icon: const Icon(Icons.mic_none_rounded, size: 18),
                      label: const Text('语音陪练'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => _openConversation(mode: 'lesson_exam'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(44),
                        side: const BorderSide(color: AppColors.brandPrimary),
                        foregroundColor: AppColors.brandPrimary,
                      ),
                      icon: const Icon(Icons.workspace_premium_outlined, size: 18),
                      label: const Text('再次通关考'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: () {
                    _tts.stop();
                    if (nextLessonId != null && nextLessonId.isNotEmpty) {
                      context.pushReplacement('/lessons/$nextLessonId');
                    } else {
                      context.pop();
                    }
                  },
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(46),
                  ),
                  icon: const Icon(Icons.arrow_forward_rounded, size: 18),
                  label: Text(
                    nextLessonId != null && nextLessonId.isNotEmpty
                        ? '继续下一课'
                        : '返回路径查看大考',
                  ),
                ),
              ),
            ] else ...[
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => _openConversation(mode: 'practice'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                        side: const BorderSide(color: AppColors.brandAccent),
                        foregroundColor: AppColors.brandAccent,
                        backgroundColor: AppColors.brandAccentSoft,
                      ),
                      icon: const Icon(Icons.mic_none_rounded, size: 18),
                      label: const Text('语音陪练'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: () => _openConversation(mode: 'lesson_exam'),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                      icon: const Icon(Icons.workspace_premium_rounded, size: 18),
                      label: const Text('小节通关考'),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _GoalHeaderCard extends StatelessWidget {
  const _GoalHeaderCard({
    required this.overview,
    required this.goal,
    required this.criteria,
    required this.expanded,
    required this.onToggle,
  });

  final String overview;
  final String? goal;
  final String? criteria;
  final bool expanded;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onToggle,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(14),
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
                const Icon(
                  Icons.flag_outlined,
                  size: 15,
                  color: AppColors.brandAccent,
                ),
                const SizedBox(width: 6),
                const Expanded(
                  child: Text(
                    '本课实战目标',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.brandAccent,
                    ),
                  ),
                ),
                Icon(
                  expanded
                      ? Icons.keyboard_arrow_up_rounded
                      : Icons.keyboard_arrow_down_rounded,
                  size: 18,
                  color: AppColors.brandAccent,
                ),
              ],
            ),
            const SizedBox(height: 5),
            Text(
              goal ?? overview,
              maxLines: expanded ? 6 : 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 13,
                color: AppColors.inkPrimary,
                height: 1.45,
              ),
            ),
            if (expanded && criteria != null && criteria!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                '达成标准：$criteria',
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
}

class _SectionTabButton extends StatelessWidget {
  const _SectionTabButton({
    required this.label,
    required this.active,
    required this.onTap,
  });

  final String label;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(9),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 9),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active ? AppColors.surface : Colors.transparent,
          borderRadius: BorderRadius.circular(9),
          border: active ? Border.all(color: AppColors.border) : null,
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 13,
            fontWeight: active ? FontWeight.w700 : FontWeight.w500,
            color: active ? AppColors.inkPrimary : AppColors.inkSecondary,
          ),
        ),
      ),
    );
  }
}

class _ExpressionCard extends StatelessWidget {
  const _ExpressionCard({
    required this.expression,
    required this.checked,
    required this.speakingPhrase,
    required this.speakingExample,
    required this.onSpeakPhrase,
    required this.onSpeakExample,
    required this.onToggleChecked,
    this.onShadow,
  });

  final MaterialExpressionItem expression;
  final bool checked;
  final bool speakingPhrase;
  final bool speakingExample;
  final VoidCallback onSpeakPhrase;
  final VoidCallback onSpeakExample;
  final VoidCallback onToggleChecked;
  final VoidCallback? onShadow;

  @override
  Widget build(BuildContext context) {
    final slotLabel = switch (expression.usageSlot) {
      'sentence' => '整句',
      'pattern' => '句型',
      _ => '短语',
    };

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: speakingPhrase || speakingExample
              ? AppColors.brandAccent
              : checked
                  ? const Color(0xFFA6F4C5)
                  : AppColors.border,
          width: speakingPhrase || speakingExample ? 1.5 : 1,
        ),
      ),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: AppColors.brandPrimarySoft,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: const Text(
                  '我说',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: AppColors.brandPrimary,
                  ),
                ),
              ),
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                decoration: BoxDecoration(
                  color: AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  slotLabel,
                  style: const TextStyle(
                    fontSize: 11,
                    color: AppColors.inkSecondary,
                  ),
                ),
              ),
              const Spacer(),
              IconButton(
                tooltip: '朗读表达',
                visualDensity: VisualDensity.compact,
                onPressed: onSpeakPhrase,
                icon: Icon(
                  speakingPhrase
                      ? Icons.volume_up_rounded
                      : Icons.volume_up_outlined,
                  size: 20,
                  color: speakingPhrase
                      ? AppColors.brandAccent
                      : AppColors.brandPrimary,
                ),
              ),
              if (onShadow != null) ...[
                InkWell(
                  onTap: onShadow,
                  borderRadius: BorderRadius.circular(20),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 9,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.brandPrimarySoft,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.mic_none_rounded,
                          size: 14,
                          color: AppColors.brandPrimary,
                        ),
                        SizedBox(width: 3),
                        Text(
                          '跟读',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: AppColors.brandPrimary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 6),
              ],
              const SizedBox(width: 2),
              InkWell(
                onTap: onToggleChecked,
                borderRadius: BorderRadius.circular(20),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color:
                        checked ? AppColors.successBg : AppColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        checked
                            ? Icons.check_circle_rounded
                            : Icons.radio_button_unchecked_rounded,
                        size: 14,
                        color: checked
                            ? AppColors.successInk
                            : AppColors.inkMuted,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        checked ? '已理解' : '标记',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: checked
                              ? AppColors.successInk
                              : AppColors.inkSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          InkWell(
            onTap: onSpeakPhrase,
            borderRadius: BorderRadius.circular(8),
            child: Text(
              expression.english,
              style: const TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w700,
                color: AppColors.inkPrimary,
                height: 1.35,
              ),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            expression.meaningZh,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w500,
              color: AppColors.inkSecondary,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            expression.usageNote,
            style: const TextStyle(
              fontSize: 12.5,
              color: AppColors.inkMuted,
              height: 1.45,
            ),
          ),
          const SizedBox(height: 12),
          InkWell(
            onTap: onSpeakExample,
            borderRadius: BorderRadius.circular(10),
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: AppColors.canvas,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: speakingExample
                      ? AppColors.brandAccent
                      : AppColors.border,
                ),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          expression.exampleEn,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkPrimary,
                            height: 1.4,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          expression.exampleZh,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.inkSecondary,
                            height: 1.35,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Icon(
                      speakingExample
                          ? Icons.volume_up_rounded
                          : Icons.play_circle_outline_rounded,
                      size: 18,
                      color: speakingExample
                          ? AppColors.brandAccent
                          : AppColors.inkMuted,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
