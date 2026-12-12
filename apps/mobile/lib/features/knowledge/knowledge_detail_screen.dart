import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../learning/tts_service.dart';
import '../review/review_repository.dart';
import 'knowledge_models.dart';
import 'knowledge_repository.dart';
import 'widgets/knowledge_badges.dart';

class KnowledgeDetailScreen extends ConsumerStatefulWidget {
  const KnowledgeDetailScreen({super.key, required this.knowledgeItemId});

  final String knowledgeItemId;

  @override
  ConsumerState<KnowledgeDetailScreen> createState() =>
      _KnowledgeDetailScreenState();
}

class _KnowledgeDetailScreenState extends ConsumerState<KnowledgeDetailScreen> {
  late final TtsService _tts;

  KnowledgeDetailData? _detail;
  bool _loading = true;
  String? _error;
  bool _notFound = false;
  String? _speakingKey;

  @override
  void initState() {
    super.initState();
    _tts = TtsService(dio: ref.read(dioProvider));
    unawaited(_loadDetail());
  }

  @override
  void dispose() {
    _tts.dispose();
    super.dispose();
  }

  Future<void> _loadDetail() async {
    setState(() {
      _loading = true;
      _error = null;
      _notFound = false;
    });
    try {
      final detail = await ref
          .read(knowledgeRepositoryProvider)
          .fetchItemDetail(widget.knowledgeItemId);
      if (!mounted) return;
      setState(() {
        _detail = detail;
        _loading = false;
      });
    } on ApiFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _notFound = error.statusCode == 404 || error.code == 'NOT_FOUND';
        _error = _notFound ? '未找到该表达，可能已被清理或不属于当前账号。' : error.message;
      });
    }
  }

  Future<void> _stopSpeaking() async {
    await _tts.stop();
    if (mounted && _speakingKey != null) {
      setState(() => _speakingKey = null);
    }
  }

  Future<void> _speak(String key, String text) async {
    if (text.trim().isEmpty) return;
    if (_speakingKey == key) {
      await _stopSpeaking();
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

  Future<void> _startSingleReview(String knowledgeItemId) async {
    await _stopSpeaking();
    if (!mounted) return;
    await context.push('/review?itemId=$knowledgeItemId&mode=drill');
    if (!mounted) return;
    ref.invalidate(reviewSummaryProvider);
    await _loadDetail();
  }

  @override
  Widget build(BuildContext context) {
    final detail = _detail;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          detail?.isListeningIntent == true ? '对方意图详情' : '表达详情与证据',
        ),
      ),
      body: _buildBody(detail),
      bottomNavigationBar: detail == null
          ? null
          : SafeArea(
              top: false,
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
                decoration: const BoxDecoration(
                  color: AppColors.surface,
                  border: Border(top: BorderSide(color: AppColors.border)),
                ),
                child: FilledButton.icon(
                  onPressed: () => _startSingleReview(detail.knowledgeItemId),
                  icon: Icon(
                    detail.isListeningIntent
                        ? Icons.headphones_rounded
                        : Icons.mic_rounded,
                    size: 19,
                  ),
                  label: Text(
                    detail.isListeningIntent ? '强化练习（听力）' : '强化练习（语音）',
                  ),
                ),
              ),
            ),
    );
  }

  Widget _buildBody(KnowledgeDetailData? detail) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator(strokeWidth: 2));
    }
    if (_error != null || detail == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                _error ?? '加载失败',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 14,
                  color: AppColors.dangerInk,
                ),
              ),
              const SizedBox(height: 16),
              OutlinedButton(
                onPressed: _notFound ? () => context.pop() : _loadDetail,
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(120, 42),
                ),
                child: Text(_notFound ? '返回上一页' : '重试'),
              ),
            ],
          ),
        ),
      );
    }

    return RefreshIndicator(
      color: AppColors.brandPrimary,
      onRefresh: _loadDetail,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
        children: [
          _buildHeroCard(detail),
          const SizedBox(height: 14),
          if (detail.isListeningIntent)
            _buildListeningVariantsAndResponses(detail)
          else
            _buildUsageAndExampleCard(detail),
          if (detail.sources.isNotEmpty) ...[
            const SizedBox(height: 18),
            _SectionHeading(
              title: '出处与跨场景复用',
              trailing: '${detail.sources.length} 课',
            ),
            const SizedBox(height: 8),
            _buildSourcesCard(detail.sources),
          ],
          if (detail.errors.isNotEmpty) ...[
            const SizedBox(height: 18),
            _SectionHeading(
              title: '历史纠错记录',
              trailing: '${detail.errors.length} 条',
            ),
            const SizedBox(height: 8),
            ...detail.errors.map(
              (err) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _DetailErrorCard(
                  error: err,
                  isPlaying: _speakingKey == 'err:${err.errorId}',
                  onSpeak: () => _speak('err:${err.errorId}', err.correctedText),
                ),
              ),
            ),
          ],
          const SizedBox(height: 18),
          _SectionHeading(
            title: '作答证据时间线',
            trailing: '${detail.evidences.length} 条',
          ),
          const SizedBox(height: 8),
          if (detail.evidences.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text(
                  '暂无主动练习、陪练或复习作答证据。可从下方开始强化练习。',
                  style: TextStyle(
                    fontSize: 13,
                    color: AppColors.inkSecondary,
                    height: 1.5,
                  ),
                ),
              ),
            )
          else
            ...detail.evidences.map(
              (ev) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _EvidenceTimelineCard(evidence: ev),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildHeroCard(KnowledgeDetailData detail) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                if (detail.isListeningIntent)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.brandPrimarySoft,
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: const Text(
                      '听懂对方',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: AppColors.brandPrimary,
                      ),
                    ),
                  ),
                MasteryBadge(state: detail.masteryState),
                if (!detail.isListeningIntent)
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
                      usageSlotLabel(detail.usageSlot),
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            if (detail.isListeningIntent) ...[
              Text(
                detail.meaningZh,
                style: const TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                  height: 1.3,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                '标准说法：${detail.expression}',
                style: const TextStyle(
                  fontSize: 14,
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
                      detail.expression,
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        color: AppColors.inkPrimary,
                        height: 1.3,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  SpeakIconButton(
                    isPlaying: _speakingKey == 'expression',
                    onTap: () => _speak('expression', detail.expression),
                    tooltip: '朗读表达',
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                detail.meaningZh,
                style: const TextStyle(
                  fontSize: 14.5,
                  color: AppColors.inkSecondary,
                  height: 1.45,
                ),
              ),
            ],
            if (detail.lastReviewedAt != null || detail.nextReviewAt != null) ...[
              const SizedBox(height: 12),
              const Divider(),
              const SizedBox(height: 10),
              Wrap(
                spacing: 16,
                runSpacing: 6,
                children: [
                  if (detail.lastReviewedAt != null)
                    Text(
                      '最近验证：${formatKnowledgeDateTime(detail.lastReviewedAt!)}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.inkMuted,
                      ),
                    ),
                  if (detail.nextReviewAt != null)
                    Text(
                      '下次计划：${formatKnowledgeDateTime(detail.nextReviewAt!)}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.inkMuted,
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

  Widget _buildListeningVariantsAndResponses(KnowledgeDetailData detail) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '对方常见说法变体',
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 10),
                for (var i = 0; i < detail.variants.length; i++) ...[
                  if (i > 0) const Divider(height: 16),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              detail.variants[i].styleLabel,
                              style: const TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                                color: AppColors.inkMuted,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              detail.variants[i].text,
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
                      const SizedBox(width: 8),
                      SpeakIconButton(
                        isPlaying: _speakingKey == 'var_${detail.variants[i].id}',
                        onTap: () => _speak(
                          'var_${detail.variants[i].id}',
                          detail.variants[i].text,
                        ),
                        tooltip: '朗读变体',
                      ),
                    ],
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
                  detail.usageNote,
                  style: const TextStyle(
                    fontSize: 13.5,
                    color: AppColors.inkSecondary,
                    height: 1.5,
                  ),
                ),
                if (detail.suggestedResponses.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  const Divider(),
                  const SizedBox(height: 10),
                  for (var i = 0; i < detail.suggestedResponses.length; i++) ...[
                    if (i > 0) const SizedBox(height: 10),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                detail.suggestedResponses[i].en,
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.inkPrimary,
                                  height: 1.4,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                detail.suggestedResponses[i].zh,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: AppColors.inkSecondary,
                                  height: 1.4,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        SpeakIconButton(
                          isPlaying: _speakingKey == 'resp_$i',
                          onTap: () => _speak(
                            'resp_$i',
                            detail.suggestedResponses[i].en,
                          ),
                          tooltip: '朗读应对表达',
                        ),
                      ],
                    ),
                  ],
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildUsageAndExampleCard(KnowledgeDetailData detail) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              '用法要点',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              detail.usageNote,
              style: const TextStyle(
                fontSize: 13.5,
                color: AppColors.inkSecondary,
                height: 1.5,
              ),
            ),
            const SizedBox(height: 14),
            const Divider(),
            const SizedBox(height: 12),
            const Text(
              '情景例句',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 8),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        detail.exampleEn,
                        style: const TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w600,
                          color: AppColors.inkPrimary,
                          height: 1.4,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        detail.exampleZh,
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.inkSecondary,
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                SpeakIconButton(
                  isPlaying: _speakingKey == 'example',
                  onTap: () => _speak('example', detail.exampleEn),
                  tooltip: '朗读例句',
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSourcesCard(List<KnowledgeSourceData> sources) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          children: [
            for (var i = 0; i < sources.length; i++) ...[
              if (i > 0) ...[
                const SizedBox(height: 10),
                const Divider(),
                const SizedBox(height: 10),
              ],
              Row(
                children: [
                  const Icon(
                    Icons.route_rounded,
                    size: 16,
                    color: AppColors.brandPrimary,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          sources[i].scenarioTitle,
                          style: const TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          sources[i].lessonTitle,
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: AppColors.inkSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (sources[i].scenarioArchived)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 7,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.surfaceMuted,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: const Text(
                        '已归档场景',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: AppColors.inkMuted,
                        ),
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

class _SectionHeading extends StatelessWidget {
  const _SectionHeading({required this.title, required this.trailing});

  final String title;
  final String trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          title,
          style: const TextStyle(
            fontSize: 14.5,
            fontWeight: FontWeight.w700,
            color: AppColors.inkPrimary,
          ),
        ),
        Text(
          trailing,
          style: const TextStyle(
            fontSize: 12,
            color: AppColors.inkMuted,
          ),
        ),
      ],
    );
  }
}

class _DetailErrorCard extends StatelessWidget {
  const _DetailErrorCard({
    required this.error,
    required this.isPlaying,
    required this.onSpeak,
  });

  final KnowledgeDetailErrorData error;
  final bool isPlaying;
  final VoidCallback onSpeak;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                ErrorCategoryBadge(category: error.errorCategory),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    error.lessonTitle != null
                        ? '${evidenceSourceLabel(error.sourceType)} · ${error.lessonTitle}'
                        : evidenceSourceLabel(error.sourceType),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.inkMuted,
                    ),
                  ),
                ),
                Text(
                  formatKnowledgeDateTime(error.createdAt),
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: AppColors.inkMuted,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              error.wrongText,
              style: const TextStyle(
                fontSize: 13.5,
                color: AppColors.dangerInk,
                decoration: TextDecoration.lineThrough,
                decorationColor: AppColors.dangerInk,
              ),
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(
                  child: Text(
                    error.correctedText,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: AppColors.successInk,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                SpeakIconButton(
                  isPlaying: isPlaying,
                  onTap: onSpeak,
                  tooltip: '朗读正确表达',
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              error.reasonZh,
              style: const TextStyle(
                fontSize: 12.5,
                color: AppColors.inkSecondary,
                height: 1.45,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _EvidenceTimelineCard extends StatelessWidget {
  const _EvidenceTimelineCard({required this.evidence});

  final KnowledgeEvidenceData evidence;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                EvidenceOutcomeBadge(outcome: evidence.outcome),
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 7,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    '${evidence.sourceLabel} · ${assistanceLevelLabel(evidence.assistanceLevel)}',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: AppColors.inkSecondary,
                    ),
                  ),
                ),
                const Spacer(),
                Text(
                  formatKnowledgeDateTime(evidence.createdAt),
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: AppColors.inkMuted,
                  ),
                ),
              ],
            ),
            if (evidence.verificationLabel != null) ...[
              const SizedBox(height: 8),
              Text(
                evidence.verificationLabel!,
                style: const TextStyle(
                  color: AppColors.inkSecondary,
                  fontSize: 12,
                ),
              ),
            ],
            if (evidence.userAnswer.isNotEmpty) ...[
              const SizedBox(height: 9),
              Text(
                evidence.userAnswer,
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkPrimary,
                  height: 1.4,
                ),
              ),
            ],
            if (evidence.naturalRewrite != null &&
                evidence.naturalRewrite != evidence.userAnswer) ...[
              const SizedBox(height: 6),
              Text(
                '地道参考：${evidence.naturalRewrite}',
                style: const TextStyle(
                  fontSize: 13,
                  color: AppColors.successInk,
                  height: 1.4,
                ),
              ),
            ],
            if (evidence.overallFeedback != null) ...[
              const SizedBox(height: 6),
              Text(
                evidence.overallFeedback!,
                style: const TextStyle(
                  fontSize: 12.5,
                  color: AppColors.inkSecondary,
                  height: 1.45,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
