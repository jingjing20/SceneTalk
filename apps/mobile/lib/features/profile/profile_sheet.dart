import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../review/review_repository.dart';
import 'profile_provider.dart';

class ProfileSheet extends ConsumerStatefulWidget {
  const ProfileSheet({super.key, required this.initial});

  final UserProfileData initial;

  @override
  ConsumerState<ProfileSheet> createState() => _ProfileSheetState();
}

class _ProfileSheetState extends ConsumerState<ProfileSheet> {
  static const _dailyLimitOptions = [10, 15, 20, 30];

  late String _selectedLevel;
  late int _selectedDailyLimit;
  late final TextEditingController _goalController;
  bool _saving = false;
  String? _error;

  static const _levels = [
    (
      key: 'beginner',
      title: '零基础 / 初级',
      subtitle: '能说简单单词或短句，需要核心句型引导',
    ),
    (
      key: 'elementary',
      title: '基础入门',
      subtitle: '能应对简单问答，希望表达更自然完整',
    ),
    (
      key: 'intermediate',
      title: '日常进阶',
      subtitle: '能基本沟通，希望提升职场与复杂场景表达',
    ),
    (
      key: 'advanced',
      title: '流利提升',
      subtitle: '追求地道措辞、逻辑深度与高阶追问应对',
    ),
  ];

  @override
  void initState() {
    super.initState();
    _selectedLevel = widget.initial.selfAssessedLevel;
    _selectedDailyLimit = widget.initial.dailyReviewLimit;
    _goalController = TextEditingController(
      text: widget.initial.learningGoal ?? '',
    );
  }

  @override
  void dispose() {
    _goalController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });

    try {
      await ref.read(profileProvider.notifier).updateProfile(
            selfAssessedLevel: _selectedLevel,
            learningGoal: _goalController.text,
            dailyReviewLimit: _selectedDailyLimit,
          );
      ref.invalidate(reviewSummaryProvider);
      if (mounted) {
        Navigator.of(context).pop();
      }
    } on ApiFailure catch (e) {
      if (mounted) {
        setState(() => _error = e.message);
      }
    } finally {
      if (mounted) {
        setState(() => _saving = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Container(
      decoration: const BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      padding: EdgeInsets.fromLTRB(20, 12, 20, 24 + bottomInset),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: AppColors.border,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 16),
            const Text(
              '学习档案设置',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w700,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 4),
            const Text(
              'AI 生成学习路径时会参考你的当前水平与目标',
              style: TextStyle(fontSize: 13, color: AppColors.inkSecondary),
            ),
            const SizedBox(height: 18),
            ..._levels.map((item) {
              final selected = _selectedLevel == item.key;
              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: InkWell(
                  onTap: () => setState(() => _selectedLevel = item.key),
                  borderRadius: BorderRadius.circular(12),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: selected
                          ? AppColors.brandPrimarySoft
                          : AppColors.surface,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: selected
                            ? AppColors.brandPrimary
                            : AppColors.border,
                        width: selected ? 1.5 : 1,
                      ),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                item.title,
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                  color: selected
                                      ? AppColors.brandPrimary
                                      : AppColors.inkPrimary,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                item.subtitle,
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: AppColors.inkSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (selected)
                          const Icon(
                            Icons.check_circle_rounded,
                            color: AppColors.brandPrimary,
                            size: 20,
                          ),
                      ],
                    ),
                  ),
                ),
              );
            }),
            const SizedBox(height: 6),
            const Text(
              '每日复习目标',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.inkSecondary,
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: _dailyLimitOptions.map((limit) {
                final selected = _selectedDailyLimit == limit;
                return Expanded(
                  child: Padding(
                    padding: EdgeInsets.only(
                      right: limit == _dailyLimitOptions.last ? 0 : 8,
                    ),
                    child: InkWell(
                      onTap: () => setState(() => _selectedDailyLimit = limit),
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: selected
                              ? AppColors.brandPrimarySoft
                              : AppColors.surface,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: selected
                                ? AppColors.brandPrimary
                                : AppColors.border,
                            width: selected ? 1.5 : 1,
                          ),
                        ),
                        child: Text(
                          '$limit 条/天',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: selected
                                ? AppColors.brandPrimary
                                : AppColors.inkPrimary,
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              }).toList(),
            ),
            const SizedBox(height: 16),
            const Text(
              '近期学习目标（可选）',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.inkSecondary,
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _goalController,
              maxLength: 200,
              maxLines: 2,
              decoration: const InputDecoration(
                hintText: '例如：准备下个月海外自由行，或提升英文技术沟通',
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(
                _error!,
                style: const TextStyle(
                  color: AppColors.dangerInk,
                  fontSize: 13,
                ),
              ),
            ],
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _saving ? null : _save,
              child: _saving
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Text('保存设置'),
            ),
          ],
        ),
      ),
    );
  }
}
