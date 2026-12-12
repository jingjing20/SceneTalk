import 'dart:async';
import 'dart:math';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../review/review_models.dart';
import '../../review/review_repository.dart';
import '../learning_models.dart';
import '../learning_repository.dart';
import '../tts_service.dart';

class ListeningComprehensionSection extends ConsumerStatefulWidget {
  const ListeningComprehensionSection({
    super.key,
    required this.lessonId,
    required this.intents,
    required this.tts,
    required this.onGoToDialogue,
  });

  final String lessonId;
  final List<ListeningIntentItem> intents;
  final TtsService tts;
  final VoidCallback onGoToDialogue;

  @override
  ConsumerState<ListeningComprehensionSection> createState() =>
      _ListeningComprehensionSectionState();
}

class _ListeningComprehensionSectionState
    extends ConsumerState<ListeningComprehensionSection> {
  static const _uuid = Uuid();
  final Random _random = Random();

  int _currentIndex = 0;
  late ListeningVariantItem _activeVariant;
  String? _selectedOptionId;
  String? _pendingIdempotencyKey;
  String _assistanceLevel = 'none';
  bool _showTranscript = false;
  bool _submitting = false;
  String? _submitError;
  ListeningCheckResult? _result;
  String? _speakingKey;
  SpeechSpeed _revealSpeed = SpeechSpeed.normal;
  int _completedCount = 0;

  ListeningIntentItem get _currentIntent => widget.intents[_currentIndex];

  @override
  void initState() {
    super.initState();
    _initIntentAt(0, autoPlay: true);
  }

  @override
  void didUpdateWidget(covariant ListeningComprehensionSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.lessonId != widget.lessonId ||
        oldWidget.intents.length != widget.intents.length) {
      _completedCount = 0;
      _initIntentAt(0, autoPlay: true);
    }
  }

  void _initIntentAt(int index, {required bool autoPlay}) {
    _currentIndex = index;
    final intent = widget.intents[index];
    final variants = intent.variants;
    _activeVariant = variants[_random.nextInt(variants.length)];
    _selectedOptionId = null;
    _pendingIdempotencyKey = null;
    _assistanceLevel = 'none';
    _showTranscript = false;
    _submitting = false;
    _submitError = null;
    _result = null;
    _speakingKey = null;
    _revealSpeed = SpeechSpeed.normal;

    if (autoPlay) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          unawaited(_playActiveVariant(speed: SpeechSpeed.normal));
        }
      });
    }
  }

  Future<void> _speak(String key, String text, {required SpeechSpeed speed}) async {
    if (text.trim().isEmpty) return;
    if (_speakingKey == key) {
      await widget.tts.stop();
      if (mounted) setState(() => _speakingKey = null);
      return;
    }
    setState(() => _speakingKey = key);
    try {
      await widget.tts.speak(text, speed: speed);
    } finally {
      if (mounted && _speakingKey == key) {
        setState(() => _speakingKey = null);
      }
    }
  }

  Future<void> _playActiveVariant({required SpeechSpeed speed}) async {
    if (speed == SpeechSpeed.slow &&
        _result == null &&
        _assistanceLevel == 'none') {
      setState(() => _assistanceLevel = 'hint');
    }
    await _speak(
      speed == SpeechSpeed.slow ? 'active_slow' : 'active_normal',
      _activeVariant.text,
      speed: speed,
    );
  }

  void _revealTranscript() {
    if (_showTranscript) return;
    setState(() {
      _showTranscript = true;
      _assistanceLevel = 'full_reference';
    });
  }

  void _selectOption(String optionId) {
    if (_result != null || _submitting) return;
    setState(() {
      if (_selectedOptionId != optionId) {
        _selectedOptionId = optionId;
        _pendingIdempotencyKey = null;
      }
      _submitError = null;
    });
  }

  Future<void> _submitChoice() async {
    final optionId = _selectedOptionId;
    if (optionId == null || _submitting || _result != null) return;

    final idempotencyKey = _pendingIdempotencyKey ??= _uuid.v4();
    await widget.tts.stop();
    if (!mounted) return;

    setState(() {
      _submitting = true;
      _submitError = null;
      _speakingKey = null;
    });

    try {
      final res = await ref
          .read(learningRepositoryProvider)
          .submitListeningCheck(
            lessonId: widget.lessonId,
            knowledgeItemId: _currentIntent.knowledgeItemId,
            variantId: _activeVariant.id,
            selectedOptionId: optionId,
            assistanceLevel: _assistanceLevel,
            idempotencyKey: idempotencyKey,
          );
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _result = res;
        _pendingIdempotencyKey = null;
        if (_currentIndex + 1 > _completedCount) {
          _completedCount = _currentIndex + 1;
        }
      });
      ref.invalidate(reviewSummaryProvider);
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _submitError = error.message;
      });
    }
  }

  void _goNext() {
    unawaited(widget.tts.stop());
    if (_currentIndex + 1 < widget.intents.length) {
      setState(() => _initIntentAt(_currentIndex + 1, autoPlay: true));
      return;
    }
    setState(() {
      _completedCount = widget.intents.length;
      _initIntentAt(0, autoPlay: true);
    });
  }

  @override
  Widget build(BuildContext context) {
    final intent = _currentIntent;
    final total = widget.intents.length;
    final result = _result;
    final isLast = _currentIndex + 1 >= total;

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 32),
      children: [
        Row(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: AppColors.brandPrimarySoft,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                '听懂对方 · 第 ${_currentIndex + 1} / $total 题',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: AppColors.brandPrimary,
                ),
              ),
            ),
            const Spacer(),
            if (_assistanceLevel != 'none' && result == null)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: AppColors.warningBg,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  _showTranscript ? '原文 · 完整参考' : '已使用提示',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: AppColors.warningInk,
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 12),
        if (result == null)
          _buildBlindListeningCard(intent)
        else
          _buildRevealView(intent, result, isLast: isLast),
      ],
    );
  }

  Widget _buildBlindListeningCard(ListeningIntentItem intent) {
    final isPlayingNormal = _speakingKey == 'active_normal';
    final isPlayingSlow = _speakingKey == 'active_slow';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  '先听对方说的话，再选出对方想表达的意思',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  '常速重播不计辅助。慢速播放记为提示，显示英文原文记为完整参考。',
                  style: TextStyle(
                    fontSize: 12,
                    color: AppColors.inkMuted,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: () =>
                      _playActiveVariant(speed: SpeechSpeed.normal),
                  icon: Icon(
                    isPlayingNormal
                        ? Icons.stop_circle_outlined
                        : Icons.volume_up_rounded,
                    size: 22,
                  ),
                  label: Text(isPlayingNormal ? '停止播放' : '常速播放 / 重听'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () =>
                            _playActiveVariant(speed: SpeechSpeed.slow),
                        icon: Icon(
                          isPlayingSlow
                              ? Icons.stop_rounded
                              : Icons.slow_motion_video_rounded,
                          size: 18,
                        ),
                        label: const Text('慢速播放'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _showTranscript ? null : _revealTranscript,
                        icon: const Icon(Icons.visibility_outlined, size: 18),
                        label: Text(_showTranscript ? '已显示原文' : '显示原文'),
                      ),
                    ),
                  ],
                ),
                if (_showTranscript) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceMuted,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: Text(
                      _activeVariant.text,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkPrimary,
                        height: 1.4,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        const Text(
          '对方想表达什么？',
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w700,
            color: AppColors.inkPrimary,
          ),
        ),
        const SizedBox(height: 8),
        for (final option in intent.options) ...[
          _ListeningOptionTile(
            option: option,
            selected: _selectedOptionId == option.id,
            onTap: () => _selectOption(option.id),
          ),
          const SizedBox(height: 8),
        ],
        if (_submitError != null) ...[
          const SizedBox(height: 6),
          Text(
            _submitError!,
            style: const TextStyle(fontSize: 13, color: AppColors.dangerInk),
          ),
        ],
        const SizedBox(height: 10),
        FilledButton(
          onPressed: _selectedOptionId == null || _submitting
              ? null
              : _submitChoice,
          child: _submitting
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: Colors.white,
                  ),
                )
              : const Text('确认提交'),
        ),
      ],
    );
  }

  Widget _buildRevealView(
    ListeningIntentItem intent,
    ListeningCheckResult result, {
    required bool isLast,
  }) {
    final isPass = result.isPass;
    final bannerBg = isPass ? AppColors.successBg : AppColors.dangerBg;
    final bannerInk = isPass ? AppColors.successInk : AppColors.dangerInk;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: bannerBg,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(
                    isPass
                        ? Icons.check_circle_rounded
                        : Icons.highlight_off_rounded,
                    color: bannerInk,
                    size: 20,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      isPass
                          ? (result.assistanceLevel != 'none'
                                ? '答对了（借助辅助）'
                                : '听懂了！独立判断正确')
                          : '这次没选对，再听听原句与常见说法',
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w700,
                        color: bannerInk,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                '正确意图：${intent.meaningZh}',
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkPrimary,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                '掌握状态：${masteryStateLabel(result.previousMasteryState)} -> ${masteryStateLabel(result.newMasteryState)}',
                style: const TextStyle(
                  fontSize: 12.5,
                  color: AppColors.inkSecondary,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '刚才播放的原文',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkMuted,
                  ),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        _activeVariant.text,
                        style: const TextStyle(
                          fontSize: 15.5,
                          fontWeight: FontWeight.w700,
                          color: AppColors.inkPrimary,
                          height: 1.4,
                        ),
                      ),
                    ),
                    IconButton(
                      onPressed: () => _speak(
                        'played_variant',
                        _activeVariant.text,
                        speed: _revealSpeed,
                      ),
                      icon: Icon(
                        _speakingKey == 'played_variant'
                            ? Icons.stop_circle_outlined
                            : Icons.volume_up_rounded,
                        color: AppColors.brandPrimary,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        '对方还可能这样说（全部变体）',
                        style: TextStyle(
                          fontSize: 13.5,
                          fontWeight: FontWeight.w700,
                          color: AppColors.inkPrimary,
                        ),
                      ),
                    ),
                    InkWell(
                      onTap: () => setState(() {
                        _revealSpeed = _revealSpeed == SpeechSpeed.normal
                            ? SpeechSpeed.slow
                            : SpeechSpeed.normal;
                      }),
                      borderRadius: BorderRadius.circular(14),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 9,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: _revealSpeed == SpeechSpeed.slow
                              ? AppColors.brandAccentSoft
                              : AppColors.surfaceMuted,
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Text(
                          _revealSpeed == SpeechSpeed.slow ? '0.75x 慢速' : '1.0x 常速',
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w600,
                            color: _revealSpeed == SpeechSpeed.slow
                                ? AppColors.brandAccent
                                : AppColors.inkSecondary,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                for (var i = 0; i < intent.variants.length; i++) ...[
                  if (i > 0) const Divider(height: 16),
                  _VariantRow(
                    variant: intent.variants[i],
                    isActivePlayed: intent.variants[i].id == _activeVariant.id,
                    isSpeaking: _speakingKey == 'var_${intent.variants[i].id}',
                    onSpeak: () => _speak(
                      'var_${intent.variants[i].id}',
                      intent.variants[i].text,
                      speed: _revealSpeed,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '应对建议',
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  intent.usageNote,
                  style: const TextStyle(
                    fontSize: 13,
                    color: AppColors.inkSecondary,
                    height: 1.45,
                  ),
                ),
                if (intent.suggestedResponses.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  for (var i = 0; i < intent.suggestedResponses.length; i++) ...[
                    if (i > 0) const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppColors.surfaceMuted,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  intent.suggestedResponses[i].en,
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w600,
                                    color: AppColors.inkPrimary,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  intent.suggestedResponses[i].zh,
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    color: AppColors.inkSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            onPressed: () => _speak(
                              'resp_$i',
                              intent.suggestedResponses[i].en,
                              speed: _revealSpeed,
                            ),
                            icon: Icon(
                              _speakingKey == 'resp_$i'
                                  ? Icons.stop_circle_outlined
                                  : Icons.volume_up_outlined,
                              size: 20,
                              color: AppColors.brandPrimary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        if (!isLast)
          FilledButton.icon(
            onPressed: _goNext,
            icon: const Icon(Icons.arrow_forward_rounded, size: 18),
            label: const Text('下一题'),
          )
        else
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: _goNext,
                  child: const Text('再来一轮'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: FilledButton(
                  onPressed: widget.onGoToDialogue,
                  child: const Text('去看情景对话'),
                ),
              ),
            ],
          ),
      ],
    );
  }
}

class _ListeningOptionTile extends StatelessWidget {
  const _ListeningOptionTile({
    required this.option,
    required this.selected,
    required this.onTap,
  });

  final ListeningOptionItem option;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        decoration: BoxDecoration(
          color: selected ? AppColors.brandPrimarySoft : AppColors.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: selected ? AppColors.brandPrimary : AppColors.border,
            width: selected ? 1.5 : 1,
          ),
        ),
        child: Row(
          children: [
            Container(
              width: 24,
              height: 24,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: selected ? AppColors.brandPrimary : AppColors.surfaceMuted,
                shape: BoxShape.circle,
              ),
              child: Text(
                option.id.toUpperCase(),
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: selected ? Colors.white : AppColors.inkSecondary,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                option.textZh,
                style: TextStyle(
                  fontSize: 14.5,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                  color: AppColors.inkPrimary,
                  height: 1.35,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _VariantRow extends StatelessWidget {
  const _VariantRow({
    required this.variant,
    required this.isActivePlayed,
    required this.isSpeaking,
    required this.onSpeak,
  });

  final ListeningVariantItem variant;
  final bool isActivePlayed;
  final bool isSpeaking;
  final VoidCallback onSpeak;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 7,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceMuted,
                      borderRadius: BorderRadius.circular(5),
                    ),
                    child: Text(
                      variant.styleLabel,
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                  ),
                  if (isActivePlayed) ...[
                    const SizedBox(width: 6),
                    const Text(
                      '本题播报',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: AppColors.brandPrimary,
                      ),
                    ),
                  ],
                ],
              ),
              const SizedBox(height: 5),
              Text(
                variant.text,
                style: const TextStyle(
                  fontSize: 14.5,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkPrimary,
                  height: 1.4,
                ),
              ),
            ],
          ),
        ),
        IconButton(
          onPressed: onSpeak,
          icon: Icon(
            isSpeaking ? Icons.stop_circle_outlined : Icons.volume_up_outlined,
            size: 20,
            color: isSpeaking ? AppColors.brandAccent : AppColors.brandPrimary,
          ),
        ),
      ],
    );
  }
}
