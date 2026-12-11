import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../auth/auth_controller.dart';
import '../review/review_repository.dart';
import 'profile_provider.dart';

class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key});

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  static const _dailyLimitOptions = [10, 15, 20, 30];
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

  final TextEditingController _goalController = TextEditingController();
  String? _selectedLevel;
  int? _selectedDailyLimit;
  bool _hydrated = false;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _goalController.dispose();
    super.dispose();
  }

  void _syncFromProfile(UserProfileData profile) {
    if (_hydrated) return;
    _hydrated = true;
    _selectedLevel = profile.selfAssessedLevel;
    _selectedDailyLimit = profile.dailyReviewLimit;
    _goalController.text = profile.learningGoal ?? '';
  }

  Future<void> _save(UserProfileData current) async {
    final level = _selectedLevel ?? current.selfAssessedLevel;
    final limit = _selectedDailyLimit ?? current.dailyReviewLimit;

    setState(() {
      _saving = true;
      _error = null;
    });

    try {
      await ref.read(profileProvider.notifier).updateProfile(
            selfAssessedLevel: level,
            learningGoal: _goalController.text,
            dailyReviewLimit: limit,
          );
      ref.invalidate(reviewSummaryProvider);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('学习档案已保存')),
        );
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

  Future<void> _confirmLogout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('退出登录'),
        content: const Text('确定退出当前账号吗？已保存的学习进度和知识库不会丢失。'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('取消'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text(
              '退出',
              style: TextStyle(
                color: AppColors.dangerInk,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      await ref.read(authControllerProvider.notifier).logout();
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authControllerProvider);
    final profileAsync = ref.watch(profileProvider);
    final summaryAsync = ref.watch(reviewSummaryProvider);

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 20,
        title: const Text(
          '我的',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.4,
          ),
        ),
      ),
      body: RefreshIndicator(
        color: AppColors.brandPrimary,
        onRefresh: () async {
          _hydrated = false;
          ref.invalidate(profileProvider);
          ref.invalidate(reviewSummaryProvider);
          await ref.read(profileProvider.future);
        },
        child: profileAsync.when(
          data: (profile) {
            _syncFromProfile(profile);
            final summary = summaryAsync.asData?.value;
            final activeLevel = _selectedLevel ?? profile.selfAssessedLevel;
            final activeLimit = _selectedDailyLimit ?? profile.dailyReviewLimit;

            return ListView(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 36),
              children: [
                _AccountHeaderCard(
                  email: authState.email ?? 'SceneTalk 学习者',
                  levelLabel: profile.levelLabel,
                  streakDays: summary?.dailyProgress.streakDays ?? 0,
                ),
                if (summary != null) ...[
                  const SizedBox(height: 14),
                  _ProfileStatsStrip(
                    totalKnowledge: summary.totalKnowledgeCount,
                    masteredCount: summary.masteredCount,
                    retainedCount: summary.retainedCount,
                    dueCount: summary.dueCount,
                  ),
                ],
                const SizedBox(height: 22),
                const Text(
                  '学习档案设置',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'AI 生成路径、教材与每日复习计划会参考以下偏好',
                  style: TextStyle(
                    fontSize: 12.5,
                    color: AppColors.inkSecondary,
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Text(
                          '当前英语水平',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkSecondary,
                          ),
                        ),
                        const SizedBox(height: 10),
                        ..._levels.map((item) {
                          final selected = activeLevel == item.key;
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: InkWell(
                              onTap: () =>
                                  setState(() => _selectedLevel = item.key),
                              borderRadius: BorderRadius.circular(12),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 11,
                                ),
                                decoration: BoxDecoration(
                                  color: selected
                                      ? AppColors.brandPrimarySoft
                                      : AppColors.canvas,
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
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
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
                        const SizedBox(height: 10),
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
                            final selected = activeLimit == limit;
                            return Expanded(
                              child: Padding(
                                padding: EdgeInsets.only(
                                  right: limit == _dailyLimitOptions.last
                                      ? 0
                                      : 8,
                                ),
                                child: InkWell(
                                  onTap: () => setState(
                                    () => _selectedDailyLimit = limit,
                                  ),
                                  borderRadius: BorderRadius.circular(10),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 10,
                                    ),
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: selected
                                          ? AppColors.brandPrimarySoft
                                          : AppColors.canvas,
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
                                        fontSize: 12.5,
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
                        const SizedBox(height: 8),
                        FilledButton(
                          onPressed: _saving ? null : () => _save(profile),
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
                ),
                const SizedBox(height: 18),
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    children: [
                      ListTile(
                        leading: const Icon(
                          Icons.monitor_heart_outlined,
                          color: AppColors.inkSecondary,
                        ),
                        title: const Text(
                          '服务端状态检查',
                          style: TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                        trailing: const Icon(
                          Icons.chevron_right_rounded,
                          color: AppColors.inkMuted,
                        ),
                        onTap: () => context.push('/health'),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(
                          Icons.logout_rounded,
                          color: AppColors.dangerInk,
                        ),
                        title: const Text(
                          '退出登录',
                          style: TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w600,
                            color: AppColors.dangerInk,
                          ),
                        ),
                        onTap: _confirmLogout,
                      ),
                    ],
                  ),
                ),
              ],
            );
          },
          loading: () => const Center(
            child: CircularProgressIndicator(
              strokeWidth: 2.2,
              color: AppColors.brandPrimary,
            ),
          ),
          error: (error, _) => Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    error.toString(),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 14,
                      color: AppColors.dangerInk,
                    ),
                  ),
                  const SizedBox(height: 14),
                  FilledButton(
                    onPressed: () {
                      _hydrated = false;
                      ref.invalidate(profileProvider);
                    },
                    child: const Text('重试'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _AccountHeaderCard extends StatelessWidget {
  const _AccountHeaderCard({
    required this.email,
    required this.levelLabel,
    required this.streakDays,
  });

  final String email;
  final String levelLabel;
  final int streakDays;

  @override
  Widget build(BuildContext context) {
    final initial = email.isNotEmpty ? email[0].toUpperCase() : 'S';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: AppColors.brandPrimary,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Text(
                initial,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    email,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.brandPrimarySoft,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          levelLabel,
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w600,
                            color: AppColors.brandPrimary,
                          ),
                        ),
                      ),
                      if (streakDays > 0)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: AppColors.brandAccentSoft,
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            '连续学习 $streakDays 天',
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w600,
                              color: AppColors.brandAccent,
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ProfileStatsStrip extends StatelessWidget {
  const _ProfileStatsStrip({
    required this.totalKnowledge,
    required this.masteredCount,
    required this.retainedCount,
    required this.dueCount,
  });

  final int totalKnowledge;
  final int masteredCount;
  final int retainedCount;
  final int dueCount;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
        child: Row(
          children: [
            _StatColumn(label: '知识沉淀', value: totalKnowledge),
            _StatColumn(label: '独立掌握', value: masteredCount),
            _StatColumn(label: '长期巩固', value: retainedCount),
            _StatColumn(label: '待复习', value: dueCount),
          ],
        ),
      ),
    );
  }
}

class _StatColumn extends StatelessWidget {
  const _StatColumn({required this.label, required this.value});

  final String label;
  final int value;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Text(
            '$value',
            style: const TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: AppColors.inkPrimary,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            style: const TextStyle(
              fontSize: 11.5,
              color: AppColors.inkSecondary,
            ),
          ),
        ],
      ),
    );
  }
}
