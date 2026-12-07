import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import 'scenario_models.dart';
import 'scenario_providers.dart';
import 'scenario_repository.dart';

class ScenarioDetailScreen extends ConsumerStatefulWidget {
  const ScenarioDetailScreen({super.key, required this.scenarioId});

  final String scenarioId;

  @override
  ConsumerState<ScenarioDetailScreen> createState() =>
      _ScenarioDetailScreenState();
}

class _ScenarioDetailScreenState extends ConsumerState<ScenarioDetailScreen>
    with WidgetsBindingObserver {
  static const _uuid = Uuid();
  static const _pollInterval = Duration(seconds: 2);

  Timer? _pollTimer;
  ScenarioDetail? _detail;
  bool _loading = true;
  String? _loadError;

  bool _editing = false;
  bool _savingEdit = false;
  List<LessonItem> _draftLessons = [];
  final Set<String> _archivedLessonIds = {};

  bool _regenerating = false;
  bool _deleting = false;
  final TextEditingController _retryFeedbackController =
      TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _fetchDetail();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pollTimer?.cancel();
    _retryFeedbackController.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _fetchDetail(silent: true);
    }
  }

  Future<void> _fetchDetail({bool silent = false}) async {
    if (!silent && mounted) {
      setState(() {
        _loading = true;
        _loadError = null;
      });
    }

    try {
      final detail = await ref
          .read(scenarioRepositoryProvider)
          .fetchScenarioDetail(widget.scenarioId);
      if (!mounted) return;

      final wasPending = _detail?.currentPath?.isPending ?? false;
      final isNowPending = detail.currentPath?.isPending ?? false;

      setState(() {
        _detail = detail;
        _loading = false;
        _loadError = null;
      });

      if (isNowPending) {
        _ensurePolling();
      } else {
        _pollTimer?.cancel();
        _pollTimer = null;
        if (wasPending) {
          ref.invalidate(scenarioListProvider);
        }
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
      _fetchDetail(silent: true);
    });
  }

  void _enterEditMode(LearningPathDetail path) {
    setState(() {
      _editing = true;
      _draftLessons = List<LessonItem>.from(path.lessons);
      _archivedLessonIds.clear();
    });
  }

  void _cancelEditMode() {
    setState(() {
      _editing = false;
      _draftLessons = [];
      _archivedLessonIds.clear();
    });
  }

  Future<void> _saveEdits(LearningPathDetail path) async {
    if (_draftLessons.isEmpty) return;

    setState(() => _savingEdit = true);
    try {
      final patches = <LessonPatchItem>[];
      for (var i = 0; i < _draftLessons.length; i++) {
        final lesson = _draftLessons[i];
        patches.add(
          LessonPatchItem(
            id: lesson.id,
            title: lesson.title,
            sortOrder: i + 1,
            archived: false,
          ),
        );
      }
      for (final archivedId in _archivedLessonIds) {
        final original = path.lessons.firstWhere((l) => l.id == archivedId);
        patches.add(
          LessonPatchItem(
            id: original.id,
            title: original.title,
            sortOrder: original.sortOrder,
            archived: true,
          ),
        );
      }

      await ref.read(scenarioRepositoryProvider).patchPath(
            scenarioId: widget.scenarioId,
            pathId: path.id,
            lessons: patches,
          );
      ref.invalidate(scenarioListProvider);
      if (!mounted) return;
      setState(() {
        _editing = false;
        _savingEdit = false;
      });
      await _fetchDetail(silent: true);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('已保存学习路径调整')),
        );
      }
    } on ApiFailure catch (e) {
      if (!mounted) return;
      setState(() => _savingEdit = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
    }
  }

  Future<void> _triggerRegenerate(String? feedback) async {
    setState(() => _regenerating = true);
    try {
      await ref.read(scenarioRepositoryProvider).regeneratePath(
            scenarioId: widget.scenarioId,
            userFeedback: feedback,
            idempotencyKey: _uuid.v4(),
          );
      ref.invalidate(scenarioListProvider);
      if (!mounted) return;
      setState(() {
        _editing = false;
        _regenerating = false;
      });
      await _fetchDetail(silent: false);
    } on ApiFailure catch (e) {
      if (!mounted) return;
      setState(() => _regenerating = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
    }
  }

  Future<void> _openRegenerateSheet() async {
    final controller = TextEditingController();
    final submitted = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) {
        final bottomInset = MediaQuery.of(sheetContext).viewInsets.bottom;
        return Container(
          decoration: const BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          padding: EdgeInsets.fromLTRB(20, 14, 20, 24 + bottomInset),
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
                '补充要求并重新生成',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                '告诉 AI 哪里不符合预期，例如“删掉基础寒暄，重点强化技术追问”或“更适合零基础”。',
                style: TextStyle(
                  fontSize: 13,
                  color: AppColors.inkSecondary,
                  height: 1.4,
                ),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: controller,
                maxLines: 3,
                maxLength: 300,
                autofocus: true,
                decoration: const InputDecoration(
                  hintText: '输入补充说明（可留空直接重新生成）',
                ),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () =>
                    Navigator.of(sheetContext).pop(controller.text),
                child: const Text('开始重新生成'),
              ),
            ],
          ),
        );
      },
    );
    controller.dispose();

    if (submitted != null && mounted) {
      await _triggerRegenerate(submitted);
    }
  }

  Future<void> _renameDraftLesson(int index) async {
    final current = _draftLessons[index];
    final controller = TextEditingController(text: current.title);
    final updatedTitle = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('修改课程标题'),
        content: TextField(
          controller: controller,
          maxLength: 80,
          autofocus: true,
          decoration: const InputDecoration(hintText: '输入新课程标题'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('取消'),
          ),
          TextButton(
            onPressed: () {
              final text = controller.text.trim();
              if (text.isNotEmpty) {
                Navigator.of(dialogContext).pop(text);
              }
            },
            child: const Text('确定'),
          ),
        ],
      ),
    );
    controller.dispose();

    if (updatedTitle != null && mounted) {
      setState(() {
        _draftLessons[index] = current.copyWith(title: updatedTitle);
      });
    }
  }

  Future<void> _openLesson(String lessonId) async {
    await context.push('/lessons/$lessonId');
    ref.invalidate(scenarioListProvider);
    if (mounted) {
      await _fetchDetail(silent: true);
    }
  }

  Future<void> _openScenarioExam(String scenarioId) async {
    await context.push('/scenarios/$scenarioId/exam');
    ref.invalidate(scenarioListProvider);
    if (mounted) {
      await _fetchDetail(silent: true);
    }
  }

  Future<void> _confirmAndDeleteScenario() async {
    final detail = _detail;
    if (detail == null || _deleting) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('删除学习场景'),
        content: Text(
          '确定删除「${detail.title}」吗？\n\n删除后将从我的学习场景列表移除，你已学过的个人知识点和复习记录仍会保留。',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('取消'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text(
              '删除',
              style: TextStyle(
                color: AppColors.dangerInk,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    setState(() => _deleting = true);
    _pollTimer?.cancel();
    _pollTimer = null;

    try {
      await ref
          .read(scenarioRepositoryProvider)
          .deleteScenario(widget.scenarioId);
      ref.invalidate(scenarioListProvider);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('已删除「${detail.title}」')),
        );
        context.pop();
      }
    } on ApiFailure catch (error) {
      if (mounted) {
        setState(() => _deleting = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error.message)),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final path = _detail?.currentPath;
    final canEdit = path != null && path.isSucceeded && !_editing;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          _detail?.title ?? '学习路径',
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          if (canEdit)
            TextButton(
              onPressed: () => _enterEditMode(path),
              child: const Text(
                '调整路径',
                style: TextStyle(
                  fontWeight: FontWeight.w600,
                  color: AppColors.brandPrimary,
                ),
              ),
            ),
          if (_editing)
            TextButton(
              onPressed: _savingEdit ? null : _cancelEditMode,
              child: const Text(
                '取消',
                style: TextStyle(color: AppColors.inkSecondary),
              ),
            ),
          if (!_editing && _detail != null)
            PopupMenuButton<String>(
              tooltip: '更多操作',
              enabled: !_deleting,
              icon: const Icon(
                Icons.more_horiz_rounded,
                color: AppColors.inkSecondary,
              ),
              onSelected: (value) {
                if (value == 'delete') {
                  _confirmAndDeleteScenario();
                }
              },
              itemBuilder: (_) => const [
                PopupMenuItem<String>(
                  value: 'delete',
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.delete_outline_rounded,
                        size: 18,
                        color: AppColors.dangerInk,
                      ),
                      SizedBox(width: 8),
                      Text(
                        '删除场景',
                        style: TextStyle(
                          color: AppColors.dangerInk,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          const SizedBox(width: 6),
        ],
      ),
      body: _buildBody(path),
      bottomNavigationBar: _editing && path != null
          ? SafeArea(
              child: Container(
                padding: const EdgeInsets.fromLTRB(20, 10, 20, 14),
                decoration: const BoxDecoration(
                  color: AppColors.canvas,
                  border: Border(top: BorderSide(color: AppColors.border)),
                ),
                child: FilledButton(
                  onPressed: _savingEdit ? null : () => _saveEdits(path),
                  child: _savingEdit
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : Text('保存调整（保留 ${_draftLessons.length} 节课程）'),
                ),
              ),
            )
          : null,
    );
  }

  Widget _buildBody(LearningPathDetail? path) {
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
                onPressed: () => _fetchDetail(),
                child: const Text('重新加载'),
              ),
            ],
          ),
        ),
      );
    }

    if (_detail == null || path == null) {
      return const Center(child: Text('未找到学习路径'));
    }

    if (path.isPending) {
      return _buildPendingView(_detail!);
    }

    if (path.isFailed) {
      return _buildFailedView(_detail!, path);
    }

    if (_editing) {
      return _buildEditView();
    }

    return _buildSucceededView(_detail!, path);
  }

  Widget _buildPendingView(ScenarioDetail detail) {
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
                    '正在规划专属学习路径',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'AI 正在拆解沟通环节、实战目标与高频表达，通常需要 5–20 秒。现在切后台或关闭应用，重新进入也会自动恢复进度。',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      color: AppColors.inkSecondary,
                      height: 1.55,
                    ),
                  ),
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
                          '你的场景描述',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkMuted,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          detail.rawInput,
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
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildFailedView(ScenarioDetail detail, LearningPathDetail path) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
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
                        size: 22,
                      ),
                    ),
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Text(
                        '路径生成未完成',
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
                  path.failureMessage ?? '模型服务暂时异常，请重试或补充更清晰的场景说明。',
                  style: const TextStyle(
                    fontSize: 14,
                    color: AppColors.inkSecondary,
                    height: 1.5,
                  ),
                ),
                const SizedBox(height: 18),
                TextField(
                  controller: _retryFeedbackController,
                  maxLines: 3,
                  maxLength: 300,
                  decoration: const InputDecoration(
                    hintText: '补充说明（可选），例如你想练习的具体环节或英语水平',
                  ),
                ),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: _regenerating
                      ? null
                      : () => _triggerRegenerate(_retryFeedbackController.text),
                  child: _regenerating
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Text('重新生成路径'),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildSucceededView(ScenarioDetail detail, LearningPathDetail path) {
    final isComplex = path.modules.isNotEmpty;

    return RefreshIndicator(
      color: AppColors.brandPrimary,
      onRefresh: () => _fetchDetail(silent: true),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 36),
        children: [
          if (path.assumptions.isNotEmpty) ...[
            _AssumptionsCard(
              version: path.version,
              assumptions: path.assumptions,
            ),
            const SizedBox(height: 20),
          ],
          if (!isComplex) ...[
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text(
                  '课程路径',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
                Text(
                  '已通关 ${path.passedLessonCount} / ${path.totalLessonCount} 节',
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppColors.inkMuted,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            ...path.lessons.asMap().entries.map(
                  (entry) => Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: _LessonCard(
                      index: entry.key + 1,
                      lesson: entry.value,
                      onTap: () => _openLesson(entry.value.id),
                    ),
                  ),
                ),
          ] else ...[
            ..._buildComplexModules(path),
          ],
          if (path.totalLessonCount > 0) ...[
            const SizedBox(height: 6),
            _ScenarioCapstoneExamCard(
              path: path,
              onStartExam: path.scenarioExamUnlocked
                  ? () => _openScenarioExam(detail.id)
                  : null,
            ),
          ],
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: _regenerating ? null : _openRegenerateSheet,
            icon: const Icon(Icons.refresh_rounded, size: 18),
            label: const Text('补充要求，重新生成路径'),
          ),
        ],
      ),
    );
  }

  List<Widget> _buildComplexModules(LearningPathDetail path) {
    final widgets = <Widget>[];
    var lessonCounter = 0;

    for (var mIdx = 0; mIdx < path.modules.length; mIdx++) {
      final mod = path.modules[mIdx];
      final moduleLessons =
          path.lessons.where((lesson) => lesson.moduleId == mod.id).toList();
      if (moduleLessons.isEmpty) continue;

      widgets.add(
        Padding(
          padding: EdgeInsets.only(top: mIdx == 0 ? 0 : 12, bottom: 10),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: AppColors.brandPrimary,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  '阶段 ${mIdx + 1}',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: Colors.white,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  mod.title,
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
      );

      for (final lesson in moduleLessons) {
        lessonCounter += 1;
        final currentOrder = lessonCounter;
        widgets.add(
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _LessonCard(
              index: currentOrder,
              lesson: lesson,
              onTap: () => _openLesson(lesson.id),
            ),
          ),
        );
      }
    }

    return widgets;
  }

  Widget _buildEditView() {
    return Column(
      children: [
        Container(
          width: double.infinity,
          margin: const EdgeInsets.fromLTRB(20, 8, 20, 12),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: AppColors.brandPrimarySoft,
            borderRadius: BorderRadius.circular(10),
          ),
          child: const Text(
            '长按右侧手柄可拖拽调整顺序，点击标题可修改，点击删除可移除不需要的课程。',
            style: TextStyle(
              fontSize: 12,
              color: AppColors.brandPrimary,
              height: 1.4,
            ),
          ),
        ),
        Expanded(
          child: ReorderableListView.builder(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
            itemCount: _draftLessons.length,
            onReorderItem: (oldIndex, newIndex) {
              setState(() {
                final item = _draftLessons.removeAt(oldIndex);
                _draftLessons.insert(newIndex, item);
              });
            },
            itemBuilder: (context, index) {
              final lesson = _draftLessons[index];
              final canDelete = _draftLessons.length > 1;
              return Padding(
                key: ValueKey(lesson.id),
                padding: const EdgeInsets.only(bottom: 10),
                child: Card(
                  child: ListTile(
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 6,
                    ),
                    leading: CircleAvatar(
                      radius: 14,
                      backgroundColor: AppColors.surfaceMuted,
                      child: Text(
                        '${index + 1}',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: AppColors.inkPrimary,
                        ),
                      ),
                    ),
                    title: InkWell(
                      onTap: () => _renameDraftLesson(index),
                      child: Text(
                        lesson.title,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          color: AppColors.inkPrimary,
                        ),
                      ),
                    ),
                    subtitle: Text(
                      lesson.summary,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          tooltip: canDelete ? '移除课程' : '至少保留 1 节课程',
                          onPressed: canDelete
                              ? () {
                                  setState(() {
                                    _draftLessons.removeAt(index);
                                    _archivedLessonIds.add(lesson.id);
                                  });
                                }
                              : null,
                          icon: Icon(
                            Icons.delete_outline_rounded,
                            size: 20,
                            color: canDelete
                                ? AppColors.dangerInk
                                : AppColors.border,
                          ),
                        ),
                        ReorderableDragStartListener(
                          index: index,
                          child: const Padding(
                            padding: EdgeInsets.all(6),
                            child: Icon(
                              Icons.drag_indicator_rounded,
                              color: AppColors.inkMuted,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

class _AssumptionsCard extends StatelessWidget {
  const _AssumptionsCard({
    required this.version,
    required this.assumptions,
  });

  final int version;
  final List<String> assumptions;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.brandAccentSoft,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFCFFAFE)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Row(
                children: [
                  Icon(
                    Icons.lightbulb_outline_rounded,
                    size: 16,
                    color: AppColors.brandAccent,
                  ),
                  SizedBox(width: 6),
                  Text(
                    'AI 默认假设',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: AppColors.brandAccent,
                    ),
                  ),
                ],
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  'v$version',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: AppColors.brandAccent,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          ...assumptions.map(
            (item) => Padding(
              padding: const EdgeInsets.only(bottom: 5),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Padding(
                    padding: EdgeInsets.only(top: 6, right: 8),
                    child: SizedBox(
                      width: 4,
                      height: 4,
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: AppColors.brandAccent,
                          shape: BoxShape.circle,
                        ),
                      ),
                    ),
                  ),
                  Expanded(
                    child: Text(
                      item,
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.inkPrimary,
                        height: 1.45,
                      ),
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

class _LessonCard extends StatelessWidget {
  const _LessonCard({
    required this.index,
    required this.lesson,
    required this.onTap,
  });

  final int index;
  final LessonItem lesson;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final numberLabel = index.toString().padLeft(2, '0');
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.brandPrimarySoft,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      numberLabel,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: AppColors.brandPrimary,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                lesson.title,
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.inkPrimary,
                                ),
                              ),
                            ),
                            if (lesson.progressStatus != 'not_started') ...[
                              const SizedBox(width: 6),
                              _LessonProgressBadge(
                                status: lesson.progressStatus,
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          lesson.summary,
                          style: const TextStyle(
                            fontSize: 13,
                            color: AppColors.inkSecondary,
                            height: 1.4,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const Icon(
                    Icons.chevron_right_rounded,
                    size: 20,
                    color: AppColors.inkMuted,
                  ),
                ],
              ),
              if (lesson.communicationTask != null) ...[
                const SizedBox(height: 12),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 9,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Padding(
                        padding: EdgeInsets.only(top: 1),
                        child: Icon(
                          Icons.flag_outlined,
                          size: 14,
                          color: AppColors.brandPrimary,
                        ),
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          lesson.communicationTask!.goalDescription,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.inkPrimary,
                            height: 1.4,
                          ),
                        ),
                      ),
                      if (lesson.taskMastery != 'not_practiced') ...[
                        const SizedBox(width: 8),
                        _TaskMasteryBadge(status: lesson.taskMastery),
                      ],
                    ],
                  ),
                ),
              ],
              if (lesson.previewExpressions.isNotEmpty) ...[
                const SizedBox(height: 12),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: lesson.previewExpressions
                      .take(3)
                      .map((expr) => _ExpressionPill(text: expr))
                      .toList(),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _ExpressionPill extends StatelessWidget {
  const _ExpressionPill({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: AppColors.canvas,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppColors.border),
      ),
      child: Text(
        text,
        style: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w500,
          color: AppColors.inkPrimary,
        ),
      ),
    );
  }
}

class _LessonProgressBadge extends StatelessWidget {
  const _LessonProgressBadge({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final (label, bg, fg) = switch (status) {
      'completed' => ('已通关', AppColors.successBg, AppColors.successInk),
      'in_progress' => ('学习中', AppColors.brandAccentSoft, AppColors.brandAccent),
      _ => ('未开始', AppColors.surfaceMuted, AppColors.inkMuted),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: fg,
        ),
      ),
    );
  }
}

class _ScenarioCapstoneExamCard extends StatelessWidget {
  const _ScenarioCapstoneExamCard({
    required this.path,
    required this.onStartExam,
  });

  final LearningPathDetail path;
  final VoidCallback? onStartExam;

  @override
  Widget build(BuildContext context) {
    final unlocked = path.scenarioExamUnlocked;
    final passed = path.scenarioExamPassed;
    final remaining =
        (path.totalLessonCount - path.passedLessonCount).clamp(0, 99);
    final ratio = path.totalLessonCount <= 0
        ? 0.0
        : (path.passedLessonCount / path.totalLessonCount).clamp(0.0, 1.0);

    final (cardBg, cardBorder, iconBg, iconColor, statusText) = passed
        ? (
            AppColors.successBg,
            const Color(0xFFA6F4C5),
            AppColors.surface,
            AppColors.successInk,
            path.scenarioExamBestAssistance == 'none' ? '零提示通关' : '已通关',
          )
        : unlocked
            ? (
                AppColors.brandPrimarySoft,
                const Color(0xFFD0DFEF),
                AppColors.surface,
                AppColors.brandPrimary,
                '已解锁',
              )
            : (
                AppColors.surface,
                AppColors.border,
                AppColors.surfaceMuted,
                AppColors.inkMuted,
                '未解锁',
              );

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 36,
                height: 36,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  passed
                      ? Icons.workspace_premium_rounded
                      : unlocked
                          ? Icons.flag_rounded
                          : Icons.lock_outline_rounded,
                  size: 20,
                  color: iconColor,
                ),
              ),
              const SizedBox(width: 10),
              const Expanded(
                child: Text(
                  '场景综合大考',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkPrimary,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  statusText,
                  style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w700,
                    color: iconColor,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            passed
                ? '你已通过本场景全部 ${path.totalLessonCount} 个环节的综合语音实战考核，可随时复盘成绩单或再次挑战零提示通关。'
                : unlocked
                    ? '全部 ${path.totalLessonCount} 节小节已通关！进行一场连续多环节语音实战（最多 1 次关键词提示、禁参考表达），通关后点亮本场景。'
                    : '通过全部 ${path.totalLessonCount} 节小节通关考后解锁综合大考（当前已通关 ${path.passedLessonCount} 节，还差 $remaining 节）。',
            style: const TextStyle(
              fontSize: 13,
              color: AppColors.inkSecondary,
              height: 1.45,
            ),
          ),
          if (!unlocked) ...[
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: LinearProgressIndicator(
                value: ratio,
                minHeight: 6,
                backgroundColor: AppColors.border,
                valueColor:
                    const AlwaysStoppedAnimation<Color>(AppColors.brandPrimary),
              ),
            ),
          ],
          const SizedBox(height: 14),
          SizedBox(
            width: double.infinity,
            child: passed
                ? OutlinedButton.icon(
                    onPressed: onStartExam,
                    style: OutlinedButton.styleFrom(
                      backgroundColor: AppColors.surface,
                      side: const BorderSide(color: AppColors.successInk),
                      foregroundColor: AppColors.successInk,
                    ),
                    icon: const Icon(Icons.assignment_turned_in_outlined, size: 18),
                    label: const Text('查看大考成绩单 / 再次挑战'),
                  )
                : FilledButton.icon(
                    onPressed: onStartExam,
                    icon: Icon(
                      unlocked
                          ? Icons.workspace_premium_rounded
                          : Icons.lock_outline_rounded,
                      size: 18,
                    ),
                    label: Text(
                      unlocked
                          ? '开始场景综合大考'
                          : '还差 $remaining 节小节通关解锁',
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _TaskMasteryBadge extends StatelessWidget {
  const _TaskMasteryBadge({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final (label, bg, fg) = switch (status) {
      'independent' => ('独立达成', AppColors.successBg, AppColors.successInk),
      'assisted' => ('辅助达成', AppColors.brandPrimarySoft, AppColors.brandPrimary),
      'needs_retry' => ('待再练', AppColors.dangerBg, AppColors.dangerInk),
      _ => ('未实战', AppColors.surfaceMuted, AppColors.inkMuted),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 10.5,
          fontWeight: FontWeight.w700,
          color: fg,
        ),
      ),
    );
  }
}
