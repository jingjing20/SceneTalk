import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';
import '../review_models.dart';

class ReviewFeedbackSection extends StatelessWidget {
  const ReviewFeedbackSection({
    super.key,
    required this.result,
    required this.speakingKey,
    required this.hasNextItem,
    required this.isSingleItemLaunch,
    required this.onSpeakRewrite,
    required this.onRetry,
    required this.onNextOrFinish,
  });

  final ReviewAttemptData result;
  final String? speakingKey;
  final bool hasNextItem;
  final bool isSingleItemLaunch;
  final VoidCallback onSpeakRewrite;
  final VoidCallback onRetry;
  final VoidCallback onNextOrFinish;

  @override
  Widget build(BuildContext context) {
    final upgraded =
        result.newMasteryState != result.previousMasteryState &&
        (result.newMasteryState == 'retained' ||
            (result.newMasteryState == 'independent' &&
                result.previousMasteryState != 'retained'));
    final demoted =
        result.newMasteryState != result.previousMasteryState &&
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
                : '当前状态：${masteryStateLabel(result.newMasteryState)}',
          );

    final intervalLabel = result.intervalLabel;
    final target = result.targetExpression;
    final offerRetryWithTarget = target.isNotEmpty &&
        result.outcome == 'pass' &&
        (result.targetVerificationStatus == 'synonym_pass' ||
            result.targetVerificationStatus == 'verification_failed');
    final targetNote = switch (result.targetVerificationStatus) {
      'synonym_pass' => '你用了同义表达，意思已经传达清楚。目标表达「$target」还需要单独验证。',
      'verification_failed' => '表达已达意，这次未能可靠核实「$target」的使用。',
      'verified' => '已核实目标表达「$target」',
      _ => null,
    };

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(13),
          decoration: BoxDecoration(
            color: transitionBg,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                transitionText,
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w700,
                  color: transitionInk,
                ),
              ),
              if (targetNote != null) ...[
                const SizedBox(height: 6),
                Text(
                  targetNote,
                  style: TextStyle(color: transitionInk, height: 1.4),
                ),
              ],
              if (intervalLabel != null) ...[
                const SizedBox(height: 4),
                Text(
                  intervalLabel,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: transitionInk.withValues(alpha: 0.85),
                  ),
                ),
              ],
            ],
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
              ..._buildNaturalRewriteBanner(),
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
                onPressed: onRetry,
                child: Text(
                  offerRetryWithTarget ? '用「$target」补说' : '再练一遍',
                  textAlign: TextAlign.center,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: FilledButton(
                onPressed: onNextOrFinish,
                child: Text(
                  hasNextItem
                      ? '下一条复习'
                      : isSingleItemLaunch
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

  List<Widget> _buildNaturalRewriteBanner() {
    final sameAsUser = _isSameNormalizedSentence(
      result.naturalRewrite,
      result.userAnswer,
    );
    if (sameAsUser && result.outcome != 'pass') {
      return const <Widget>[];
    }
    final isAlreadyIdiomatic = sameAsUser && result.outcome == 'pass';
    final rewriteTitle = isAlreadyIdiomatic
        ? '你的表达已经很地道'
        : result.outcome == 'pass'
            ? '另一种地道表达'
            : '更地道的表达';
    final boxColor =
        isAlreadyIdiomatic ? AppColors.successBg : AppColors.brandAccentSoft;
    final accentColor =
        isAlreadyIdiomatic ? AppColors.successInk : AppColors.brandAccent;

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
              onPressed: onSpeakRewrite,
              icon: Icon(
                speakingKey == 'rewrite'
                    ? Icons.volume_up_rounded
                    : Icons.volume_up_outlined,
                color: accentColor,
              ),
            ),
          ],
        ),
      ),
    ];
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
