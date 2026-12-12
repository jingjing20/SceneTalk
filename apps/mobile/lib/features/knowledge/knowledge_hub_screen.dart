import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import '../../app/app_shell.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../learning/tts_service.dart';
import '../review/review_models.dart';
import '../review/review_repository.dart';
import 'knowledge_models.dart';
import 'knowledge_repository.dart';
import 'widgets/knowledge_badges.dart';

class KnowledgeHubScreen extends ConsumerStatefulWidget {
  const KnowledgeHubScreen({super.key, this.initialTab = 'items'});

  final String initialTab;

  @override
  ConsumerState<KnowledgeHubScreen> createState() => _KnowledgeHubScreenState();
}

class _KnowledgeHubScreenState extends ConsumerState<KnowledgeHubScreen>
    with SingleTickerProviderStateMixin {
  static const _pageSize = 30;

  late final TabController _tabController;
  late final TtsService _tts;

  final TextEditingController _itemsSearchController = TextEditingController();
  final TextEditingController _errorsSearchController = TextEditingController();

  Timer? _itemsDebounce;
  Timer? _errorsDebounce;
  String? _speakingKey;

  // Items tab state
  KnowledgeSummaryData? _summary;
  List<KnowledgeScenarioOptionData> _itemScenarios = const [];
  List<KnowledgeListItemData> _items = const [];
  String? _selectedItemScenarioId;
  String? _selectedKind;
  String? _selectedMasteryState;
  String _itemsQuery = '';
  bool _loadingItems = true;
  bool _loadingMoreItems = false;
  bool _itemsHasMore = false;
  String? _itemsError;
  String? _itemsLoadMoreError;
  int _itemsReqSeq = 0;

  // Errors tab state
  ErrorCategoryCountsData? _errorCounts;
  List<KnowledgeScenarioOptionData> _errorScenarios = const [];
  List<KnowledgeErrorItemData> _errors = const [];
  String? _selectedErrorScenarioId;
  String? _selectedErrorCategory;
  String _errorsQuery = '';
  bool _loadingErrors = true;
  bool _loadingMoreErrors = false;
  bool _errorsHasMore = false;
  String? _errorsError;
  String? _errorsLoadMoreError;
  int _errorsReqSeq = 0;

  @override
  void initState() {
    super.initState();
    _tts = TtsService(dio: ref.read(dioProvider));
    final initialIndex = widget.initialTab == 'errors' ? 1 : 0;
    _tabController = TabController(
      length: 2,
      vsync: this,
      initialIndex: initialIndex,
    );
    _tabController.addListener(_onTabChanged);
    unawaited(_loadItems(reset: true));
    unawaited(_loadErrors(reset: true));
  }

  @override
  void didUpdateWidget(covariant KnowledgeHubScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialTab != widget.initialTab) {
      final targetIndex = widget.initialTab == 'errors' ? 1 : 0;
      if (_tabController.index != targetIndex) {
        _tabController.animateTo(targetIndex);
      }
    }
  }

  @override
  void dispose() {
    _itemsReqSeq += 1;
    _errorsReqSeq += 1;
    _itemsDebounce?.cancel();
    _errorsDebounce?.cancel();
    _tabController.removeListener(_onTabChanged);
    _tabController.dispose();
    _itemsSearchController.dispose();
    _errorsSearchController.dispose();
    _tts.dispose();
    super.dispose();
  }

  void _onTabChanged() {
    if (_tabController.indexIsChanging) {
      unawaited(_stopSpeaking());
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

  Future<void> _loadItems({required bool reset}) async {
    final reqSeq = ++_itemsReqSeq;
    final offset = reset ? 0 : _items.length;

    setState(() {
      if (reset) {
        _loadingItems = true;
        _itemsError = null;
        _itemsLoadMoreError = null;
      } else {
        _loadingMoreItems = true;
        _itemsLoadMoreError = null;
      }
    });

    try {
      final page = await ref.read(knowledgeRepositoryProvider).fetchItems(
            query: _itemsQuery,
            scenarioId: _selectedItemScenarioId,
            kind: _selectedKind,
            masteryState: _selectedMasteryState,
            limit: _pageSize,
            offset: offset,
          );
      if (!mounted || reqSeq != _itemsReqSeq) return;
      setState(() {
        _summary = page.summary;
        _itemScenarios = page.scenarios;
        _items = reset ? page.items : [..._items, ...page.items];
        _itemsHasMore = page.hasMore;
        _loadingItems = false;
        _loadingMoreItems = false;
      });
    } on ApiFailure catch (error) {
      if (!mounted || reqSeq != _itemsReqSeq) return;
      setState(() {
        if (reset) {
          _loadingItems = false;
          _itemsError = error.message;
        } else {
          _loadingMoreItems = false;
          _itemsLoadMoreError = error.message;
        }
      });
    }
  }

  Future<void> _loadErrors({required bool reset}) async {
    final reqSeq = ++_errorsReqSeq;
    final offset = reset ? 0 : _errors.length;

    setState(() {
      if (reset) {
        _loadingErrors = true;
        _errorsError = null;
        _errorsLoadMoreError = null;
      } else {
        _loadingMoreErrors = true;
        _errorsLoadMoreError = null;
      }
    });

    try {
      final page = await ref.read(knowledgeRepositoryProvider).fetchErrors(
            scenarioId: _selectedErrorScenarioId,
            category: _selectedErrorCategory,
            query: _errorsQuery,
            limit: _pageSize,
            offset: offset,
          );
      if (!mounted || reqSeq != _errorsReqSeq) return;
      setState(() {
        _errorCounts = page.categoryCounts;
        _errorScenarios = page.scenarios;
        _errors = reset ? page.items : [..._errors, ...page.items];
        _errorsHasMore = page.hasMore;
        _loadingErrors = false;
        _loadingMoreErrors = false;
      });
    } on ApiFailure catch (error) {
      if (!mounted || reqSeq != _errorsReqSeq) return;
      setState(() {
        if (reset) {
          _loadingErrors = false;
          _errorsError = error.message;
        } else {
          _loadingMoreErrors = false;
          _errorsLoadMoreError = error.message;
        }
      });
    }
  }

  void _onItemsQueryChanged(String value) {
    _itemsDebounce?.cancel();
    _itemsDebounce = Timer(const Duration(milliseconds: 300), () {
      if (!mounted) return;
      _itemsQuery = value.trim();
      unawaited(_loadItems(reset: true));
    });
  }

  void _onErrorsQueryChanged(String value) {
    _errorsDebounce?.cancel();
    _errorsDebounce = Timer(const Duration(milliseconds: 300), () {
      if (!mounted) return;
      _errorsQuery = value.trim();
      unawaited(_loadErrors(reset: true));
    });
  }

  void _clearItemsFilters() {
    _itemsDebounce?.cancel();
    _itemsSearchController.clear();
    setState(() {
      _itemsQuery = '';
      _selectedItemScenarioId = null;
      _selectedKind = null;
      _selectedMasteryState = null;
    });
    unawaited(_loadItems(reset: true));
  }

  void _clearErrorsFilters() {
    _errorsDebounce?.cancel();
    _errorsSearchController.clear();
    setState(() {
      _errorsQuery = '';
      _selectedErrorScenarioId = null;
      _selectedErrorCategory = null;
    });
    unawaited(_loadErrors(reset: true));
  }

  Future<void> _pickScenario({
    required List<KnowledgeScenarioOptionData> scenarios,
    required String? selectedScenarioId,
    required ValueChanged<String?> onSelected,
  }) async {
    final chosen = await showModalBottomSheet<_ScenarioSelectionResult>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetContext) {
        return _ScenarioPickerSheet(
          scenarios: scenarios,
          selectedScenarioId: selectedScenarioId,
        );
      },
    );
    if (chosen == null || !mounted) return;
    if (chosen.scenarioId == selectedScenarioId) return;
    onSelected(chosen.scenarioId);
  }

  String? _scenarioTitleById(
    List<KnowledgeScenarioOptionData> scenarios,
    String? scenarioId,
  ) {
    if (scenarioId == null) return null;
    for (final s in scenarios) {
      if (s.scenarioId == scenarioId) return s.scenarioTitle;
    }
    return null;
  }

  Future<void> _openDetail(String knowledgeItemId) async {
    await _stopSpeaking();
    if (!mounted) return;
    await context.push('/knowledge/items/$knowledgeItemId');
    if (!mounted) return;
    ref.invalidate(reviewSummaryProvider);
    await Future.wait([
      _loadItems(reset: true),
      _loadErrors(reset: true),
    ]);
  }

  Future<void> _openSingleReview(String knowledgeItemId) async {
    await _stopSpeaking();
    if (!mounted) return;
    await context.push('/review?itemId=$knowledgeItemId&mode=drill');
    if (!mounted) return;
    ref.invalidate(reviewSummaryProvider);
    await Future.wait([
      _loadItems(reset: true),
      _loadErrors(reset: true),
    ]);
  }

  Future<void> _openReviewQueue() async {
    await _stopSpeaking();
    if (!mounted) return;
    await context.push('/review');
    if (!mounted) return;
    ref.invalidate(reviewSummaryProvider);
    await Future.wait([
      _loadItems(reset: true),
      _loadErrors(reset: true),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<int>(knowledgeTabRefreshTickProvider, (prev, next) {
      if (prev != null && prev != next && mounted) {
        unawaited(_loadItems(reset: true));
        unawaited(_loadErrors(reset: true));
      }
    });

    final totalItems = _summary?.totalCount;
    final totalErrors = _errorCounts?.total ?? _summary?.totalErrorCount;
    final dueCount =
        ref.watch(reviewSummaryProvider).asData?.value.dueCount ?? 0;

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 20,
        title: const Text(
          '知识库',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.4,
          ),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 16),
            child: InkWell(
              onTap: _openReviewQueue,
              borderRadius: BorderRadius.circular(18),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 11,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: dueCount > 0
                      ? AppColors.warningBg
                      : AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(18),
                ),
                child: Text(
                  dueCount > 0 ? '待复习 ($dueCount)' : '去复习',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: dueCount > 0
                        ? AppColors.warningInk
                        : AppColors.inkSecondary,
                  ),
                ),
              ),
            ),
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          labelColor: AppColors.brandPrimary,
          unselectedLabelColor: AppColors.inkSecondary,
          indicatorColor: AppColors.brandPrimary,
          indicatorWeight: 2.5,
          labelStyle: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w700,
          ),
          tabs: [
            Tab(text: totalItems == null ? '表达库' : '表达库 ($totalItems)'),
            Tab(text: totalErrors == null ? '错题本' : '错题本 ($totalErrors)'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildItemsTab(),
          _buildErrorsTab(),
        ],
      ),
    );
  }

  Widget _buildItemsTab() {
    final masteryFilters = <(String?, String)>[
      (null, '全部'),
      ('assisted', '辅助通过'),
      ('exposed', '已接触'),
      ('independent', '独立掌握'),
      ('retained', '长期巩固'),
      if ((_summary?.unseenCount ?? 0) > 0) ('unseen', '未接触'),
    ];
    const kindFilters = <(String?, String)>[
      (null, '全部'),
      ('expression', '我要说的'),
      ('listening_intent', '听懂对方'),
    ];
    final hasFilter =
        _itemsQuery.isNotEmpty ||
        _selectedItemScenarioId != null ||
        _selectedKind != null ||
        _selectedMasteryState != null;
    final selectedScenarioTitle = _scenarioTitleById(
      _itemScenarios,
      _selectedItemScenarioId,
    );

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Row(
            children: [
              Expanded(
                child: _SearchField(
                  controller: _itemsSearchController,
                  hintText: '搜场景、课程、表达或释义',
                  onChanged: _onItemsQueryChanged,
                  onClear: () {
                    _itemsDebounce?.cancel();
                    _itemsSearchController.clear();
                    _itemsQuery = '';
                    unawaited(_loadItems(reset: true));
                  },
                ),
              ),
              if (_itemScenarios.isNotEmpty || _selectedItemScenarioId != null) ...[
                const SizedBox(width: 8),
                _ScenarioPickerButton(
                  selectedTitle: selectedScenarioTitle,
                  onTap: () => _pickScenario(
                    scenarios: _itemScenarios,
                    selectedScenarioId: _selectedItemScenarioId,
                    onSelected: (scenarioId) {
                      setState(() => _selectedItemScenarioId = scenarioId);
                      unawaited(_loadItems(reset: true));
                    },
                  ),
                ),
              ],
            ],
          ),
        ),
        _FilterChipBar(
          options: kindFilters
              .map(
                (entry) => _FilterOption(
                  value: entry.$1,
                  label: entry.$2,
                  count: null,
                ),
              )
              .toList(),
          selectedValue: _selectedKind,
          onSelected: (value) {
            if (_selectedKind == value) return;
            setState(() => _selectedKind = value);
            unawaited(_loadItems(reset: true));
          },
        ),
        const SizedBox(height: 6),
        _FilterChipBar(
          options: masteryFilters
              .map(
                (entry) => _FilterOption(
                  value: entry.$1,
                  label: entry.$2,
                  count: _summary?.countForState(entry.$1),
                ),
              )
              .toList(),
          selectedValue: _selectedMasteryState,
          onSelected: (value) {
            if (_selectedMasteryState == value) return;
            setState(() => _selectedMasteryState = value);
            unawaited(_loadItems(reset: true));
          },
        ),
        const SizedBox(height: 6),
        Expanded(
          child: _buildItemsList(hasFilter: hasFilter),
        ),
      ],
    );
  }

  Widget _buildItemsList({required bool hasFilter}) {
    if (_loadingItems) {
      return const Center(child: CircularProgressIndicator(strokeWidth: 2));
    }
    if (_itemsError != null) {
      return _ErrorRetryPane(
        message: _itemsError!,
        onRetry: () => _loadItems(reset: true),
      );
    }
    if (_items.isEmpty) {
      return _EmptyStatePane(
        icon: Icons.menu_book_rounded,
        title: hasFilter ? '没有匹配的表达' : '还没有沉淀的表达',
        subtitle: hasFilter
            ? '试试更换关键词或清空当前筛选条件。'
            : '学完任意一节课程教材后，核心表达会自动沉淀到这里。',
        actionLabel: hasFilter ? '清空筛选' : null,
        onAction: hasFilter ? _clearItemsFilters : null,
      );
    }

    return RefreshIndicator(
      color: AppColors.brandPrimary,
      onRefresh: () => _loadItems(reset: true),
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 28),
        itemCount: _items.length + (_itemsHasMore ? 1 : 0),
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          if (index == _items.length) {
            return _LoadMoreFooter(
              loading: _loadingMoreItems,
              error: _itemsLoadMoreError,
              onLoadMore: () => _loadItems(reset: false),
            );
          }
          final item = _items[index];
          final speakKey = 'item:${item.knowledgeItemId}';
          return _KnowledgeItemCard(
            item: item,
            isPlaying: _speakingKey == speakKey,
            onSpeak: () => _speak(speakKey, item.expression),
            onTap: () => _openDetail(item.knowledgeItemId),
          );
        },
      ),
    );
  }

  Widget _buildErrorsTab() {
    const categoryFilters = <(String?, String)>[
      (null, '全部'),
      ('grammar', '语法'),
      ('word_choice', '选词'),
      ('chinglish', '中式表达'),
      ('missing_info', '遗漏信息'),
      ('tone', '语气'),
    ];
    final hasFilter =
        _errorsQuery.isNotEmpty ||
        _selectedErrorScenarioId != null ||
        _selectedErrorCategory != null;
    final selectedScenarioTitle = _scenarioTitleById(
      _errorScenarios,
      _selectedErrorScenarioId,
    );

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Row(
            children: [
              Expanded(
                child: _SearchField(
                  controller: _errorsSearchController,
                  hintText: '搜场景、原句或错因',
                  onChanged: _onErrorsQueryChanged,
                  onClear: () {
                    _errorsDebounce?.cancel();
                    _errorsSearchController.clear();
                    _errorsQuery = '';
                    unawaited(_loadErrors(reset: true));
                  },
                ),
              ),
              if (_errorScenarios.isNotEmpty ||
                  _selectedErrorScenarioId != null) ...[
                const SizedBox(width: 8),
                _ScenarioPickerButton(
                  selectedTitle: selectedScenarioTitle,
                  onTap: () => _pickScenario(
                    scenarios: _errorScenarios,
                    selectedScenarioId: _selectedErrorScenarioId,
                    onSelected: (scenarioId) {
                      setState(() => _selectedErrorScenarioId = scenarioId);
                      unawaited(_loadErrors(reset: true));
                    },
                  ),
                ),
              ],
            ],
          ),
        ),
        _FilterChipBar(
          options: categoryFilters
              .map(
                (entry) => _FilterOption(
                  value: entry.$1,
                  label: entry.$2,
                  count: _errorCounts?.countForCategory(entry.$1),
                ),
              )
              .toList(),
          selectedValue: _selectedErrorCategory,
          onSelected: (value) {
            if (_selectedErrorCategory == value) return;
            setState(() => _selectedErrorCategory = value);
            unawaited(_loadErrors(reset: true));
          },
        ),
        const SizedBox(height: 6),
        Expanded(
          child: _buildErrorsList(hasFilter: hasFilter),
        ),
      ],
    );
  }

  Widget _buildErrorsList({required bool hasFilter}) {
    if (_loadingErrors) {
      return const Center(child: CircularProgressIndicator(strokeWidth: 2));
    }
    if (_errorsError != null) {
      return _ErrorRetryPane(
        message: _errorsError!,
        onRetry: () => _loadErrors(reset: true),
      );
    }
    if (_errors.isEmpty) {
      return _EmptyStatePane(
        icon: Icons.fact_check_outlined,
        title: hasFilter ? '没有匹配的错题记录' : '目前还没有错题记录',
        subtitle: hasFilter
            ? '试试更换关键词或切换错因分类。'
            : '语音陪练或每日复习中产生的纠错记录会自动汇总到这里。',
        actionLabel: hasFilter ? '清空筛选' : null,
        onAction: hasFilter ? _clearErrorsFilters : null,
      );
    }

    return RefreshIndicator(
      color: AppColors.brandPrimary,
      onRefresh: () => _loadErrors(reset: true),
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 28),
        itemCount: _errors.length + (_errorsHasMore ? 1 : 0),
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          if (index == _errors.length) {
            return _LoadMoreFooter(
              loading: _loadingMoreErrors,
              error: _errorsLoadMoreError,
              onLoadMore: () => _loadErrors(reset: false),
            );
          }
          final err = _errors[index];
          final speakKey = 'err:${err.errorId}';
          return _KnowledgeErrorCard(
            item: err,
            isPlaying: _speakingKey == speakKey,
            onSpeakCorrected: () => _speak(speakKey, err.correctedText),
            onOpenDetail: err.knowledgeItemId == null
                ? null
                : () => _openDetail(err.knowledgeItemId!),
            onReviewNow: err.knowledgeItemId == null
                ? null
                : () => _openSingleReview(err.knowledgeItemId!),
          );
        },
      ),
    );
  }
}

class _ScenarioSelectionResult {
  const _ScenarioSelectionResult(this.scenarioId);

  final String? scenarioId;
}

class _ScenarioPickerButton extends StatelessWidget {
  const _ScenarioPickerButton({
    required this.selectedTitle,
    required this.onTap,
  });

  final String? selectedTitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final isActive = selectedTitle != null;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 124, minHeight: 44),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
          decoration: BoxDecoration(
            color: isActive ? AppColors.brandPrimarySoft : AppColors.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: isActive ? AppColors.brandPrimary : AppColors.border,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Flexible(
                child: Text(
                  selectedTitle ?? '全部场景',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: isActive
                        ? AppColors.brandPrimary
                        : AppColors.inkSecondary,
                  ),
                ),
              ),
              const SizedBox(width: 2),
              Icon(
                Icons.keyboard_arrow_down_rounded,
                size: 17,
                color: isActive
                    ? AppColors.brandPrimary
                    : AppColors.inkSecondary,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ScenarioPickerSheet extends StatelessWidget {
  const _ScenarioPickerSheet({
    required this.scenarios,
    required this.selectedScenarioId,
  });

  final List<KnowledgeScenarioOptionData> scenarios;
  final String? selectedScenarioId;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.6,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 16, 20, 12),
              child: Row(
                children: [
                  Text(
                    '按场景筛选',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                    ),
                  ),
                ],
              ),
            ),
            const Divider(),
            Flexible(
              child: ListView(
                shrinkWrap: true,
                children: [
                  ListTile(
                    title: const Text(
                      '全部场景',
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    trailing: selectedScenarioId == null
                        ? const Icon(
                            Icons.check_rounded,
                            color: AppColors.brandPrimary,
                          )
                        : null,
                    onTap: () => Navigator.of(
                      context,
                    ).pop(const _ScenarioSelectionResult(null)),
                  ),
                  for (final scenario in scenarios)
                    ListTile(
                      title: Row(
                        children: [
                          Expanded(
                            child: Text(
                              scenario.scenarioTitle,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 14.5),
                            ),
                          ),
                          if (scenario.scenarioArchived) ...[
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 7,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: AppColors.surfaceMuted,
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: const Text(
                                '已归档',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: AppColors.inkMuted,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                      trailing: selectedScenarioId == scenario.scenarioId
                          ? const Icon(
                              Icons.check_rounded,
                              color: AppColors.brandPrimary,
                            )
                          : null,
                      onTap: () => Navigator.of(
                        context,
                      ).pop(_ScenarioSelectionResult(scenario.scenarioId)),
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

class _SearchField extends StatelessWidget {
  const _SearchField({
    required this.controller,
    required this.hintText,
    required this.onChanged,
    required this.onClear,
  });

  final TextEditingController controller;
  final String hintText;
  final ValueChanged<String> onChanged;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<TextEditingValue>(
      valueListenable: controller,
      builder: (context, value, _) {
        return TextField(
          controller: controller,
          onChanged: onChanged,
          textInputAction: TextInputAction.search,
          style: const TextStyle(fontSize: 14, color: AppColors.inkPrimary),
          decoration: InputDecoration(
            hintText: hintText,
            hintStyle: const TextStyle(fontSize: 14, color: AppColors.inkMuted),
            isDense: true,
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 14,
              vertical: 11,
            ),
            prefixIcon: const Icon(
              Icons.search_rounded,
              size: 19,
              color: AppColors.inkMuted,
            ),
            suffixIcon: value.text.isEmpty
                ? null
                : IconButton(
                    tooltip: '清空',
                    onPressed: onClear,
                    icon: const Icon(
                      Icons.close_rounded,
                      size: 18,
                      color: AppColors.inkMuted,
                    ),
                  ),
          ),
        );
      },
    );
  }
}

class _FilterOption {
  const _FilterOption({
    required this.value,
    required this.label,
    required this.count,
  });

  final String? value;
  final String label;
  final int? count;
}

class _FilterChipBar extends StatelessWidget {
  const _FilterChipBar({
    required this.options,
    required this.selectedValue,
    required this.onSelected,
  });

  final List<_FilterOption> options;
  final String? selectedValue;
  final ValueChanged<String?> onSelected;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 36,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: options.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (context, index) {
          final option = options[index];
          final selected = option.value == selectedValue;
          final label = option.count == null
              ? option.label
              : '${option.label} ${option.count}';
          return InkWell(
            onTap: () => onSelected(option.value),
            borderRadius: BorderRadius.circular(18),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: selected ? AppColors.brandPrimary : AppColors.surface,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(
                  color: selected ? AppColors.brandPrimary : AppColors.border,
                ),
              ),
              child: Text(
                label,
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                  color: selected ? Colors.white : AppColors.inkSecondary,
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _KnowledgeItemCard extends StatelessWidget {
  const _KnowledgeItemCard({
    required this.item,
    required this.isPlaying,
    required this.onSpeak,
    required this.onTap,
  });

  final KnowledgeListItemData item;
  final bool isPlaying;
  final VoidCallback onSpeak;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final source = item.sourceLabel;

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(15),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            if (item.isListeningIntent)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 7,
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
                            MasteryBadge(state: item.masteryState),
                            if (item.errorCount > 0)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 7,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: AppColors.dangerBg,
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  '错题 ${item.errorCount}',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: AppColors.dangerInk,
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text(
                          item.expression,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: AppColors.inkPrimary,
                            height: 1.3,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  SpeakIconButton(
                    isPlaying: isPlaying,
                    onTap: onSpeak,
                    tooltip: '朗读表达',
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                item.meaningZh,
                style: const TextStyle(
                  fontSize: 13.5,
                  color: AppColors.inkSecondary,
                  height: 1.4,
                ),
              ),
              if (source != null || item.evidenceCount > 0) ...[
                const SizedBox(height: 10),
                Row(
                  children: [
                    if (source != null)
                      Expanded(
                        child: Text(
                          '来源：$source',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.inkMuted,
                          ),
                        ),
                      )
                    else
                      const Spacer(),
                    if (item.evidenceCount > 0)
                      Text(
                        '${item.evidenceCount} 次练习证据',
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.inkMuted,
                        ),
                      ),
                    const SizedBox(width: 2),
                    const Icon(
                      Icons.chevron_right_rounded,
                      size: 17,
                      color: AppColors.inkMuted,
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _KnowledgeErrorCard extends StatelessWidget {
  const _KnowledgeErrorCard({
    required this.item,
    required this.isPlaying,
    required this.onSpeakCorrected,
    required this.onOpenDetail,
    required this.onReviewNow,
  });

  final KnowledgeErrorItemData item;
  final bool isPlaying;
  final VoidCallback onSpeakCorrected;
  final VoidCallback? onOpenDetail;
  final VoidCallback? onReviewNow;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(15),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                ErrorCategoryBadge(category: item.errorCategory),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    item.sourceDisplay,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.inkMuted,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  formatKnowledgeDateTime(item.createdAt),
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: AppColors.inkMuted,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
              decoration: BoxDecoration(
                color: AppColors.dangerBg,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                item.wrongText,
                style: const TextStyle(
                  fontSize: 13.5,
                  color: AppColors.dangerInk,
                  decoration: TextDecoration.lineThrough,
                  decorationColor: AppColors.dangerInk,
                  height: 1.4,
                ),
              ),
            ),
            const SizedBox(height: 8),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(11, 8, 8, 8),
              decoration: BoxDecoration(
                color: AppColors.successBg,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      item.correctedText,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: AppColors.successInk,
                        height: 1.4,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  SpeakIconButton(
                    isPlaying: isPlaying,
                    onTap: onSpeakCorrected,
                    tooltip: '朗读地道表达',
                  ),
                ],
              ),
            ),
            const SizedBox(height: 9),
            Text(
              item.reasonZh,
              style: const TextStyle(
                fontSize: 13,
                color: AppColors.inkSecondary,
                height: 1.45,
              ),
            ),
            if (item.knowledgeItemId != null) ...[
              const SizedBox(height: 12),
              const Divider(),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.knowledgeExpression ?? '关联表达',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: AppColors.inkPrimary,
                          ),
                        ),
                        if (item.knowledgeMasteryState != null)
                          Text(
                            '当前：${masteryStateLabel(item.knowledgeMasteryState!)}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppColors.inkMuted,
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton(
                    onPressed: onOpenDetail,
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(0, 34),
                      padding: const EdgeInsets.symmetric(horizontal: 10),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      textStyle: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    child: const Text('看表达'),
                  ),
                  const SizedBox(width: 8),
                  FilledButton(
                    onPressed: onReviewNow,
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(0, 34),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      textStyle: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    child: const Text('强化练习（语音）'),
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

class _LoadMoreFooter extends StatelessWidget {
  const _LoadMoreFooter({
    required this.loading,
    required this.error,
    required this.onLoadMore,
  });

  final bool loading;
  final String? error;
  final VoidCallback onLoadMore;

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 14),
        child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
      );
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        children: [
          if (error != null) ...[
            Text(
              error!,
              style: const TextStyle(
                fontSize: 12.5,
                color: AppColors.dangerInk,
              ),
            ),
            const SizedBox(height: 6),
          ],
          OutlinedButton(
            onPressed: onLoadMore,
            child: Text(error != null ? '重新加载更多' : '加载更多'),
          ),
        ],
      ),
    );
  }
}

class _EmptyStatePane extends StatelessWidget {
  const _EmptyStatePane({
    required this.icon,
    required this.title,
    required this.subtitle,
    this.actionLabel,
    this.onAction,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 52,
              height: 52,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: AppColors.surfaceMuted,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Icon(icon, size: 26, color: AppColors.brandPrimary),
            ),
            const SizedBox(height: 14),
            Text(
              title,
              style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w700,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              subtitle,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 13.5,
                color: AppColors.inkSecondary,
                height: 1.5,
              ),
            ),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 16),
              OutlinedButton(
                onPressed: onAction,
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(140, 42),
                ),
                child: Text(actionLabel!),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _ErrorRetryPane extends StatelessWidget {
  const _ErrorRetryPane({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 14,
                color: AppColors.dangerInk,
              ),
            ),
            const SizedBox(height: 14),
            OutlinedButton(
              onPressed: onRetry,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(120, 42),
              ),
              child: const Text('重试'),
            ),
          ],
        ),
      ),
    );
  }
}
