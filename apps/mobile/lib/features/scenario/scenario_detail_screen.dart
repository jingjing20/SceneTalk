import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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

  void _showLessonPreviewSheet(LessonItem lesson, int orderNumber) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (sheetContext) {
        return Container(
          decoration: const BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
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
              Text(
                'Lesson ${orderNumber.toString().padLeft(2, '0')}',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: AppColors.brandAccent,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                lesson.title,
                style: const TextStyle(
                  fontSize: 19,
                  fontWeight: FontWeight.w700,
                  color: AppColors.inkPrimary,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                lesson.summary,
                style: const TextStyle(
                  fontSize: 14,
                  color: AppColors.inkSecondary,
                  height: 1.5,
                ),
              ),
              if (lesson.communicationTask != null) ...[
                const SizedBox(height: 16),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        '实战沟通目标',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: AppColors.inkPrimary,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        lesson.communicationTask!.goalDescription,
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.inkSecondary,
                          height: 1.4,
                        ),
                      ),
                      const SizedBox(height: 10),
                      const Text(
                        '达成标准',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: AppColors.inkPrimary,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        lesson.communicationTask!.successCriteria,
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.inkSecondary,
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              if (lesson.previewExpressions.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Text(
                  '核心表达预览',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: AppColors.inkSecondary,
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: lesson.previewExpressions
                      .map((expr) => _ExpressionPill(text: expr))
                      .toList(),
                ),
              ],
              const SizedBox(height: 20),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: AppColors.brandPrimarySoft,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Row(
                  children: [
                    Icon(
                      Icons.schedule_rounded,
                      size: 18,
                      color: AppColors.brandPrimary,
                    ),
                    SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        '单课教材、语音跟读与实战练习将在 I2 切片开放',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                          color: AppColors.brandPrimary,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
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
                  '共 ${path.lessons.length} 节',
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
                      onTap: () => _showLessonPreviewSheet(
                        entry.value,
                        entry.key + 1,
                      ),
                    ),
                  ),
                ),
          ] else ...[
            ..._buildComplexModules(path),
          ],
          const SizedBox(height: 10),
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
              onTap: () => _showLessonPreviewSheet(lesson, currentOrder),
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
                        Text(
                          lesson.title,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: AppColors.inkPrimary,
                          ),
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
