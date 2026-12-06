import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import 'practice_models.dart';
import 'practice_repository.dart';
import 'tts_service.dart';

class ActivePracticeScreen extends ConsumerStatefulWidget {
  const ActivePracticeScreen({super.key, required this.lessonId});

  final String lessonId;

  @override
  ConsumerState<ActivePracticeScreen> createState() =>
      _ActivePracticeScreenState();
}

class _ActivePracticeScreenState extends ConsumerState<ActivePracticeScreen>
    with WidgetsBindingObserver {
  static const _uuid = Uuid();
  static const _pollInterval = Duration(seconds: 2);

  final TtsService _tts = TtsService();
  final TextEditingController _answerController = TextEditingController();
  Timer? _pollTimer;

  LessonPracticeResponse? _data;
  bool _loading = true;
  bool _autoTriggerSent = false;
  bool _submittingRegenerate = false;
  bool _submittingAttempt = false;
  String? _loadError;
  String? _attemptError;

  int _currentIndex = 0;
  bool _showSummary = false;
  bool _composingRetry = false;
  bool _revealPartnerText = false;
  bool _showHint = false;
  bool _showReference = false;
  String _assistanceLevel = 'none';
  String? _pendingAttemptIdemKey;

  SpeechSpeed _speed = SpeechSpeed.normal;
  String? _speakingKey;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _answerController.addListener(_onAnswerTextChanged);
    _fetchPractice();
  }

  void _onAnswerTextChanged() {
    _pendingAttemptIdemKey = null;
    if (_attemptError != null) {
      setState(() => _attemptError = null);
    } else {
      setState(() {});
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pollTimer?.cancel();
    _answerController.removeListener(_onAnswerTextChanged);
    _answerController.dispose();
    _tts.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _fetchPractice(silent: true);
    }
  }

  Future<void> _fetchPractice({bool silent = false}) async {
    if (!silent && mounted) {
      setState(() {
        _loading = true;
        _loadError = null;
      });
    }

    try {
      final response = await ref
          .read(practiceRepositoryProvider)
          .fetchLessonPractice(widget.lessonId);
      if (!mounted) return;

      final set = response.practiceSet;
      setState(() {
        _data = response;
        _loading = false;
        _loadError = null;
        if (set != null && set.items.isNotEmpty) {
          if (_currentIndex >= set.items.length) {
            _currentIndex = 0;
          }
          if (!silent) {
            final firstUnanswered = set.items.indexWhere(
              (item) => item.latestAttempt == null,
            );
            _currentIndex = firstUnanswered >= 0 ? firstUnanswered : 0;
          }
        }
      });

      if (set == null && response.hasMaterial && !_autoTriggerSent) {
        _autoTriggerSent = true;
        await _triggerGenerate(forceRegenerate: false);
        return;
      }

      if (set != null && set.isPending) {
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
      _fetchPractice(silent: true);
    });
  }

  Future<void> _triggerGenerate({required bool forceRegenerate}) async {
    setState(() => _submittingRegenerate = true);
    try {
      await _tts.stop();
      await ref.read(practiceRepositoryProvider).generatePracticeSet(
            lessonId: widget.lessonId,
            idempotencyKey: _uuid.v4(),
            forceRegenerate: forceRegenerate,
          );
      if (!mounted) return;
      setState(() {
        _submittingRegenerate = false;
        _showSummary = false;
        _currentIndex = 0;
      });
      _resetComposerState();
      await _fetchPractice(silent: true);
    } on ApiFailure catch (e) {
      if (!mounted) return;
      setState(() => _submittingRegenerate = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
    }
  }

  void _resetComposerState() {
    _answerController.clear();
    _pendingAttemptIdemKey = null;
    _attemptError = null;
    _composingRetry = false;
    _revealPartnerText = false;
    _showHint = false;
    _showReference = false;
    _assistanceLevel = 'none';
  }

  void _selectItem(int index) {
    _tts.stop();
    setState(() {
      _showSummary = false;
      _currentIndex = index;
      _speakingKey = null;
      _resetComposerState();
    });
  }

  void _revealHint() {
    setState(() {
      _showHint = true;
      if (_assistanceLevel == 'none') {
        _assistanceLevel = 'hint';
      }
    });
  }

  void _revealReference() {
    setState(() {
      _showHint = true;
      _showReference = true;
      _assistanceLevel = 'full_reference';
    });
  }

  Future<void> _toggleSpeed() async {
    final next =
        _speed == SpeechSpeed.normal ? SpeechSpeed.slow : SpeechSpeed.normal;
    setState(() => _speed = next);
    await _tts.setSpeed(next);
  }

  Future<void> _speak(String key, String text) async {
    if (_speakingKey == key) {
      await _tts.stop();
      if (mounted) setState(() => _speakingKey = null);
      return;
    }

    setState(() => _speakingKey = key);
    try {
      await _tts.speak(text);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('语音朗读暂不可用')),
        );
      }
    } finally {
      if (mounted && _speakingKey == key) {
        setState(() => _speakingKey = null);
      }
    }
  }

  Future<void> _submitAttempt(PracticeItemData item) async {
    final text = _answerController.text.trim();
    if (text.length < 2) {
      setState(() => _attemptError = '请至少输入 2 个字符的英文回答');
      return;
    }

    _pendingAttemptIdemKey ??= _uuid.v4();
    setState(() {
      _submittingAttempt = true;
      _attemptError = null;
    });

    try {
      final result = await ref.read(practiceRepositoryProvider).submitAttempt(
            itemId: item.id,
            userAnswer: text,
            assistanceLevel: _assistanceLevel,
            idempotencyKey: _pendingAttemptIdemKey!,
          );
      if (!mounted || _data?.practiceSet == null) return;

      final currentSet = _data!.practiceSet!;
      final updatedItems = currentSet.items
          .map((it) => it.id == item.id ? it.withAttempt(result) : it)
          .toList();

      setState(() {
        _submittingAttempt = false;
        _composingRetry = false;
        _pendingAttemptIdemKey = null;
        _data = LessonPracticeResponse(
          lesson: _data!.lesson,
          hasMaterial: _data!.hasMaterial,
          practiceSet: PracticeSetData(
            id: currentSet.id,
            version: currentSet.version,
            status: currentSet.status,
            failureCode: currentSet.failureCode,
            failureMessage: currentSet.failureMessage,
            items: updatedItems,
          ),
        );
      });
    } on ApiFailure catch (e) {
      if (!mounted) return;
      setState(() {
        _submittingAttempt = false;
        _attemptError = e.message;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final set = _data?.practiceSet;
    final ready = set != null && set.isSucceeded && set.items.isNotEmpty;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          _data?.lesson.title ?? '主动练习',
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          if (ready) ...[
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
                  _speed == SpeechSpeed.slow ? '0.75x' : '1.0x',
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
                } else if (value == 'summary') {
                  setState(() => _showSummary = true);
                }
              },
              itemBuilder: (context) => const [
                PopupMenuItem(value: 'summary', child: Text('查看本轮小结')),
                PopupMenuItem(value: 'regenerate', child: Text('再练一组新题')),
              ],
            ),
          ],
          const SizedBox(width: 4),
        ],
      ),
      body: _buildBody(set),
    );
  }

  Widget _buildBody(PracticeSetData? set) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator(strokeWidth: 2));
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
                style: const TextStyle(fontSize: 14, color: AppColors.dangerInk),
              ),
              const SizedBox(height: 16),
              OutlinedButton(
                onPressed: () => _fetchPractice(),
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

    if (!_data!.hasMaterial) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(22),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    '请先完成本课教材生成',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    '主动练习会根据本课核心表达按需出题，请先返回课程页生成教材。',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      color: AppColors.inkSecondary,
                      height: 1.5,
                    ),
                  ),
                  const SizedBox(height: 16),
                  OutlinedButton(
                    onPressed: () => Navigator.of(context).pop(),
                    child: const Text('返回课程教材'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    if (set == null || set.isPending) {
      return _buildPendingView();
    }

    if (set.isFailed || set.items.isEmpty) {
      return _buildFailedView(set);
    }

    if (_showSummary) {
      return _buildSummaryView(set);
    }

    return _buildQuestionView(set);
  }

  Widget _buildPendingView() {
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
                    '正在编排本课主动练习',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'AI 正在根据本课核心表达设计 4–5 道真实微情境表达题与听辨回应题，完成后可立即练习。',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      color: AppColors.inkSecondary,
                      height: 1.55,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildFailedView(PracticeSetData set) {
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
                  const Text(
                    '练习题集生成失败',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    set.failureMessage ?? '出题服务暂时异常，请点击重试。',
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
                    child: const Text('重新出题'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildQuestionView(PracticeSetData set) {
    final item = set.items[_currentIndex];
    final attempt = _composingRetry ? null : item.latestAttempt;
    final allAnswered = set.items.every((i) => i.latestAttempt != null);

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 36),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              '第 ${_currentIndex + 1} / ${set.items.length} 题',
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: AppColors.inkPrimary,
              ),
            ),
            if (allAnswered)
              TextButton(
                style: TextButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                ),
                onPressed: () => setState(() => _showSummary = true),
                child: const Text(
                  '查看本轮小结',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: AppColors.brandPrimary,
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          children: List.generate(set.items.length, (idx) {
            final itemAttempt = set.items[idx].latestAttempt;
            final isCurrent = idx == _currentIndex;
            Color fill;
            if (isCurrent) {
              fill = AppColors.brandPrimary;
            } else if (itemAttempt == null) {
              fill = AppColors.border;
            } else if (itemAttempt.isPass) {
              fill = AppColors.successInk;
            } else if (itemAttempt.isPartial) {
              fill = AppColors.warningInk;
            } else {
              fill = AppColors.dangerInk;
            }

            return Expanded(
              child: GestureDetector(
                onTap: () => _selectItem(idx),
                child: Container(
                  height: 6,
                  margin: EdgeInsets.only(
                    right: idx == set.items.length - 1 ? 0 : 6,
                  ),
                  decoration: BoxDecoration(
                    color: fill,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
            );
          }),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: item.isListening
                            ? AppColors.brandAccentSoft
                            : AppColors.brandPrimarySoft,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        item.isListening ? '听辨回应' : '主动表达',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: item.isListening
                              ? AppColors.brandAccent
                              : AppColors.brandPrimary,
                        ),
                      ),
                    ),
                    const Spacer(),
                    if (attempt == null)
                      Text(
                        _assistanceLabel(_assistanceLevel),
                        style: const TextStyle(
                          fontSize: 11,
                          color: AppColors.inkMuted,
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  item.promptZh,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                    color: AppColors.inkPrimary,
                    height: 1.45,
                  ),
                ),
                if (item.isListening &&
                    item.partnerLineEn != null &&
                    item.partnerLineEn!.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceMuted,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: InkWell(
                                onTap: () => _speak(
                                  'partner_${item.id}',
                                  item.partnerLineEn!,
                                ),
                                borderRadius: BorderRadius.circular(8),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 34,
                                      height: 34,
                                      alignment: Alignment.center,
                                      decoration: BoxDecoration(
                                        color: _speakingKey ==
                                                'partner_${item.id}'
                                            ? AppColors.brandAccent
                                            : AppColors.brandPrimary,
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: const Icon(
                                        Icons.volume_up_rounded,
                                        color: Colors.white,
                                        size: 18,
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    const Expanded(
                                      child: Text(
                                        '点击听对方说话，再用英文回应',
                                        style: TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w600,
                                          color: AppColors.inkPrimary,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            TextButton(
                              style: TextButton.styleFrom(
                                visualDensity: VisualDensity.compact,
                              ),
                              onPressed: () => setState(
                                () => _revealPartnerText = !_revealPartnerText,
                              ),
                              child: Text(
                                _revealPartnerText ? '隐藏原句' : '看原句',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: AppColors.brandAccent,
                                ),
                              ),
                            ),
                          ],
                        ),
                        if (_revealPartnerText) ...[
                          const SizedBox(height: 10),
                          Text(
                            item.partnerLineEn!,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                              color: AppColors.inkPrimary,
                              height: 1.4,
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
        ),
        const SizedBox(height: 14),
        if (attempt == null) ...[
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _showHint ? null : _revealHint,
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(40),
                  ),
                  icon: const Icon(Icons.lightbulb_outline_rounded, size: 16),
                  label: Text(
                    _showHint ? '已展开关键词提示' : '关键词提示',
                    style: const TextStyle(fontSize: 12),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _showReference ? null : _revealReference,
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(40),
                  ),
                  icon: const Icon(Icons.menu_book_outlined, size: 16),
                  label: Text(
                    _showReference ? '已查看参考表达' : '看参考表达',
                    style: const TextStyle(fontSize: 12),
                  ),
                ),
              ),
            ],
          ),
          if (_showHint) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: AppColors.warningBg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFFEDF89)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    '关键词与句型提示',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.warningInk,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: item.hintKeywords
                        .map(
                          (kw) => Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 9,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: const Color(0xFFFEDF89),
                              ),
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
                    '句型参考：${item.hintPattern}',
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
          if (_showReference) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: AppColors.brandPrimarySoft,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          '参考表达（已记录为参考辅助）',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: AppColors.brandPrimary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          item.referenceAnswerEn,
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkPrimary,
                            height: 1.4,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () =>
                        _speak('ref_${item.id}', item.referenceAnswerEn),
                    icon: Icon(
                      _speakingKey == 'ref_${item.id}'
                          ? Icons.volume_up_rounded
                          : Icons.volume_up_outlined,
                      color: AppColors.brandPrimary,
                      size: 20,
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 14),
          TextField(
            controller: _answerController,
            minLines: 3,
            maxLines: 5,
            maxLength: 400,
            style: const TextStyle(
              fontSize: 15,
              color: AppColors.inkPrimary,
              height: 1.45,
            ),
            decoration: const InputDecoration(
              hintText: '用你自己的英文自然表达，不要求逐字照背标准答案...',
            ),
          ),
          if (_attemptError != null) ...[
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: AppColors.dangerBg,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                _attemptError!,
                style: const TextStyle(
                  fontSize: 13,
                  color: AppColors.dangerInk,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
          ],
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _submittingAttempt ||
                    _answerController.text.trim().length < 2
                ? null
                : () => _submitAttempt(item),
            child: _submittingAttempt
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text('提交并评测'),
          ),
        ] else ...[
          _FeedbackCard(
            attempt: attempt,
            speakingRewrite: _speakingKey == 'rewrite_${attempt.evidenceId}',
            onSpeakRewrite: () =>
                _speak('rewrite_${attempt.evidenceId}', attempt.naturalRewrite),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: () {
                    setState(() {
                      _resetComposerState();
                      _composingRetry = true;
                    });
                  },
                  child: const Text('重新作答本题'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: FilledButton(
                  onPressed: () {
                    if (_currentIndex + 1 < set.items.length) {
                      _selectItem(_currentIndex + 1);
                    } else {
                      setState(() => _showSummary = true);
                    }
                  },
                  child: Text(
                    _currentIndex + 1 < set.items.length ? '下一题' : '查看练习小结',
                  ),
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _buildSummaryView(PracticeSetData set) {
    final answered = set.items
        .where((i) => i.latestAttempt != null)
        .map((i) => i.latestAttempt!)
        .toList();
    final independentPass =
        answered.where((a) => a.isIndependentPass).length;
    final assistedPass =
        answered.where((a) => a.isPass && !a.isIndependentPass).length;
    final needsWork = answered.where((a) => !a.isPass).length;

    final allCorrections = answered.expand((a) => a.corrections).toList();

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 36),
      children: [
        const Text(
          '本轮练习小结',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            color: AppColors.inkPrimary,
          ),
        ),
        const SizedBox(height: 4),
        const Text(
          '系统已保留每次作答证据与辅助等级，用于后续掌握度判定与复习。',
          style: TextStyle(fontSize: 13, color: AppColors.inkSecondary),
        ),
        const SizedBox(height: 16),
        Row(
          children: [
            Expanded(
              child: _StatCard(
                label: '独立通过',
                value: '$independentPass',
                accentBg: AppColors.successBg,
                accentInk: AppColors.successInk,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _StatCard(
                label: '辅助通过',
                value: '$assistedPass',
                accentBg: AppColors.brandPrimarySoft,
                accentInk: AppColors.brandPrimary,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _StatCard(
                label: '待巩固',
                value: '$needsWork',
                accentBg: AppColors.warningBg,
                accentInk: AppColors.warningInk,
              ),
            ),
          ],
        ),
        const SizedBox(height: 22),
        Text(
          '本次捕捉到的改进点（${allCorrections.length}）',
          style: const TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: AppColors.inkPrimary,
          ),
        ),
        const SizedBox(height: 10),
        if (allCorrections.isEmpty)
          Card(
            child: const Padding(
              padding: EdgeInsets.all(18),
              child: Text(
                '本轮作答没有明显表达问题，保持这个状态！',
                style: TextStyle(fontSize: 14, color: AppColors.successInk),
              ),
            ),
          )
        else
          ...allCorrections.map(
            (corr) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _CorrectionTile(correction: corr),
            ),
          ),
        const SizedBox(height: 18),
        FilledButton(
          onPressed: _submittingRegenerate
              ? null
              : () => _triggerGenerate(forceRegenerate: true),
          child: const Text('再练一组新题'),
        ),
        const SizedBox(height: 10),
        OutlinedButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('返回课程教材'),
        ),
      ],
    );
  }

  String _assistanceLabel(String level) {
    switch (level) {
      case 'hint':
        return '当前：关键词提示';
      case 'full_reference':
        return '当前：已查看参考';
      case 'none':
      default:
        return '当前：无提示独立作答';
    }
  }
}

class _FeedbackCard extends StatelessWidget {
  const _FeedbackCard({
    required this.attempt,
    required this.speakingRewrite,
    required this.onSpeakRewrite,
  });

  final PracticeAttemptData attempt;
  final bool speakingRewrite;
  final VoidCallback onSpeakRewrite;

  @override
  Widget build(BuildContext context) {
    final (title, bg, fg, icon) = switch (attempt.outcome) {
      'pass' => (
          '达意通过',
          AppColors.successBg,
          AppColors.successInk,
          Icons.check_circle_rounded,
        ),
      'partial' => (
          '基本达意，有改进点',
          AppColors.warningBg,
          AppColors.warningInk,
          Icons.info_outline_rounded,
        ),
      _ => (
          '未达意，建议重试',
          AppColors.dangerBg,
          AppColors.dangerInk,
          Icons.cancel_outlined,
        ),
    };

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: bg,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Row(
                children: [
                  Icon(icon, size: 18, color: fg),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      title,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: fg,
                      ),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      attempt.assistanceLabel,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: fg,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            const Text(
              '你的回答',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: AppColors.inkMuted,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              attempt.userAnswer,
              style: const TextStyle(
                fontSize: 14,
                color: AppColors.inkPrimary,
                height: 1.4,
              ),
            ),
            const SizedBox(height: 12),
            Text(
              attempt.overallFeedback,
              style: const TextStyle(
                fontSize: 14,
                color: AppColors.inkSecondary,
                height: 1.5,
              ),
            ),
            const SizedBox(height: 14),
            ...() {
              final sameAsUser = _isSameNormalizedSentence(
                attempt.naturalRewrite,
                attempt.userAnswer,
              );
              if (sameAsUser && attempt.outcome != 'pass') {
                return const <Widget>[];
              }
              final isAlreadyIdiomatic =
                  sameAsUser && attempt.outcome == 'pass';
              final rewriteTitle = isAlreadyIdiomatic
                  ? '你的表达已经很地道'
                  : attempt.outcome == 'pass'
                      ? '另一种地道表达'
                      : '更地道的表达';
              final boxColor = isAlreadyIdiomatic
                  ? AppColors.successBg
                  : AppColors.brandAccentSoft;
              final borderColor = isAlreadyIdiomatic
                  ? const Color(0xFFBBF7D0)
                  : const Color(0xFFCFFAFE);
              final accentColor = isAlreadyIdiomatic
                  ? AppColors.successInk
                  : AppColors.brandAccent;

              return <Widget>[
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: boxColor,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: borderColor),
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
                              attempt.naturalRewrite,
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: AppColors.inkPrimary,
                                height: 1.4,
                              ),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        onPressed: onSpeakRewrite,
                        icon: Icon(
                          speakingRewrite
                              ? Icons.volume_up_rounded
                              : Icons.volume_up_outlined,
                          size: 20,
                          color: accentColor,
                        ),
                      ),
                    ],
                  ),
                ),
              ];
            }(),
            if (attempt.corrections.isNotEmpty) ...[
              const SizedBox(height: 14),
              const Text(
                '具体纠错点（已记录至错题）',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                ),
              ),
              const SizedBox(height: 8),
              ...attempt.corrections.map(
                (corr) => Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: _CorrectionTile(correction: corr),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _CorrectionTile extends StatelessWidget {
  const _CorrectionTile({required this.correction});

  final PracticeCorrectionData correction;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.canvas,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
            decoration: BoxDecoration(
              color: AppColors.surfaceMuted,
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              correction.categoryLabel,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: AppColors.inkSecondary,
              ),
            ),
          ),
          const SizedBox(height: 6),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 6,
            runSpacing: 4,
            children: [
              Text(
                correction.originalSegment,
                style: const TextStyle(
                  fontSize: 13,
                  color: AppColors.dangerInk,
                  decoration: TextDecoration.lineThrough,
                ),
              ),
              const Icon(
                Icons.arrow_forward_rounded,
                size: 14,
                color: AppColors.inkMuted,
              ),
              Text(
                correction.suggestedSegment,
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: AppColors.successInk,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            correction.reasonZh,
            style: const TextStyle(
              fontSize: 12.5,
              color: AppColors.inkSecondary,
              height: 1.4,
            ),
          ),
        ],
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  const _StatCard({
    required this.label,
    required this.value,
    required this.accentBg,
    required this.accentInk,
  });

  final String label;
  final String value;
  final Color accentBg;
  final Color accentInk;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 10),
      decoration: BoxDecoration(
        color: accentBg,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        children: [
          Text(
            value,
            style: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w700,
              color: accentInk,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: accentInk,
            ),
          ),
        ],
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
