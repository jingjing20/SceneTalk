import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';
import '../../review/review_models.dart';
import '../knowledge_models.dart';

class MasteryBadge extends StatelessWidget {
  const MasteryBadge({super.key, required this.state});

  final String state;

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (state) {
      'retained' => (AppColors.successBg, AppColors.successInk),
      'independent' => (AppColors.brandAccentSoft, AppColors.brandAccent),
      'assisted' => (AppColors.warningBg, AppColors.warningInk),
      'exposed' => (AppColors.brandPrimarySoft, AppColors.brandPrimary),
      _ => (AppColors.surfaceMuted, AppColors.inkSecondary),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        masteryStateLabel(state),
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: fg,
        ),
      ),
    );
  }
}

class ErrorCategoryBadge extends StatelessWidget {
  const ErrorCategoryBadge({super.key, required this.category});

  final String category;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: AppColors.dangerBg,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        errorCategoryLabel(category),
        style: const TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: AppColors.dangerInk,
        ),
      ),
    );
  }
}

class EvidenceOutcomeBadge extends StatelessWidget {
  const EvidenceOutcomeBadge({super.key, required this.outcome});

  final String outcome;

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (outcome) {
      'pass' => (AppColors.successBg, AppColors.successInk),
      'partial' => (AppColors.warningBg, AppColors.warningInk),
      _ => (AppColors.dangerBg, AppColors.dangerInk),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        evidenceOutcomeLabel(outcome),
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: fg,
        ),
      ),
    );
  }
}

class SpeakIconButton extends StatelessWidget {
  const SpeakIconButton({
    super.key,
    required this.isPlaying,
    required this.onTap,
    this.tooltip = '朗读',
  });

  final bool isPlaying;
  final VoidCallback onTap;
  final String tooltip;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Tooltip(
        message: tooltip,
        child: Container(
          width: 34,
          height: 34,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: isPlaying
                ? AppColors.brandPrimary
                : AppColors.brandPrimarySoft,
            borderRadius: BorderRadius.circular(17),
          ),
          child: Icon(
            isPlaying ? Icons.stop_rounded : Icons.volume_up_rounded,
            size: 18,
            color: isPlaying ? Colors.white : AppColors.brandPrimary,
          ),
        ),
      ),
    );
  }
}

String formatKnowledgeDateTime(DateTime dateTime) {
  final local = dateTime.toLocal();
  final now = DateTime.now();
  final month = local.month.toString().padLeft(2, '0');
  final day = local.day.toString().padLeft(2, '0');
  final hour = local.hour.toString().padLeft(2, '0');
  final minute = local.minute.toString().padLeft(2, '0');
  if (local.year == now.year) {
    return '$month-$day $hour:$minute';
  }
  return '${local.year}-$month-$day';
}
