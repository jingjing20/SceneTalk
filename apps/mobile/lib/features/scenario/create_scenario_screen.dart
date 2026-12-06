import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import 'scenario_models.dart';
import 'scenario_providers.dart';
import 'scenario_repository.dart';

class CreateScenarioScreen extends ConsumerStatefulWidget {
  const CreateScenarioScreen({super.key, this.initialPreset});

  final ScenarioPreset? initialPreset;

  @override
  ConsumerState<CreateScenarioScreen> createState() =>
      _CreateScenarioScreenState();
}

class _CreateScenarioScreenState extends ConsumerState<CreateScenarioScreen> {
  static const _uuid = Uuid();
  static const _examples = [
    '下周去日本旅游，只需要机场过关和买车票，零基础',
    '海外前端工程师技术面试，介绍我的微前端架构重构项目并应对追问',
    '给美国 PM 演示新版 checkout flow 并收集产品反馈',
  ];

  late final TextEditingController _inputController;
  String? _activePresetCode;
  String? _activeIdempotencyKey;
  bool _submitting = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _activePresetCode = widget.initialPreset?.presetCode;
    _inputController = TextEditingController(
      text: widget.initialPreset?.defaultInput ?? '',
    );
    _inputController.addListener(_onTextChanged);
  }

  void _onTextChanged() {
    _activeIdempotencyKey = null;
    if (_errorMessage != null) {
      setState(() => _errorMessage = null);
    } else {
      setState(() {});
    }
  }

  @override
  void dispose() {
    _inputController.removeListener(_onTextChanged);
    _inputController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final text = _inputController.text.trim();
    if (text.length < 2) {
      setState(() => _errorMessage = '请至少输入 2 个字符描述你的学习场景');
      return;
    }
    if (text.length > 500) {
      setState(() => _errorMessage = '场景描述不能超过 500 个字符');
      return;
    }

    _activeIdempotencyKey ??= _uuid.v4();

    setState(() {
      _submitting = true;
      _errorMessage = null;
    });

    try {
      final result = await ref.read(scenarioRepositoryProvider).createScenario(
            rawInput: text,
            presetCode: _activePresetCode,
            idempotencyKey: _activeIdempotencyKey!,
          );
      ref.invalidate(scenarioListProvider);
      if (mounted) {
        context.pushReplacement('/scenarios/${result.scenarioId}');
      }
    } on ApiFailure catch (e) {
      if (mounted) {
        setState(() => _errorMessage = e.message);
      }
    } finally {
      if (mounted) {
        setState(() => _submitting = false);
      }
    }
  }

  bool get _isUsingPrebuiltBundle {
    final preset = widget.initialPreset;
    if (preset == null || !preset.hasPrebuiltBundle) return false;
    return _activePresetCode == preset.presetCode &&
        _inputController.text.trim() == preset.defaultInput.trim();
  }

  @override
  Widget build(BuildContext context) {
    final length = _inputController.text.trim().length;
    final canSubmit = length >= 2 && length <= 500 && !_submitting;
    final isPrebuilt = _isUsingPrebuiltBundle;

    return Scaffold(
      appBar: AppBar(
        title: const Text('创建学习场景'),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
                children: [
                  const Text(
                    '你想攻克什么英语沟通场景？',
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkPrimary,
                      letterSpacing: -0.3,
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    '简短输入（如“餐厅点餐”）或详细需求都可以。AI 会亮明默认假设并直接生成可调整的学习路径。',
                    style: TextStyle(
                      fontSize: 14,
                      color: AppColors.inkSecondary,
                      height: 1.5,
                    ),
                  ),
                  const SizedBox(height: 20),
                  if (_activePresetCode != null &&
                      widget.initialPreset != null) ...[
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 5,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.brandPrimarySoft,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              Icons.bookmark_rounded,
                              size: 14,
                              color: AppColors.brandPrimary,
                            ),
                            const SizedBox(width: 6),
                            Text(
                              '基于预设：${widget.initialPreset!.title}',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: AppColors.brandPrimary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    if (isPrebuilt) ...[
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppColors.successBg,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Padding(
                              padding: EdgeInsets.only(top: 1),
                              child: Icon(
                                Icons.bolt_rounded,
                                size: 16,
                                color: AppColors.successInk,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                '内置实用入门精品包（共 ${widget.initialPreset!.prebuiltLessonCount} 课）：完整路径与全部课时教材已提前备好，点击即可秒开；如需定制，修改下方描述即可由 AI 重新规划。',
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  color: AppColors.successInk,
                                  height: 1.45,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 12),
                  ],
                  TextField(
                    controller: _inputController,
                    minLines: 5,
                    maxLines: 8,
                    maxLength: 500,
                    autofocus: widget.initialPreset == null,
                    style: const TextStyle(
                      fontSize: 15,
                      color: AppColors.inkPrimary,
                      height: 1.5,
                    ),
                    decoration: const InputDecoration(
                      hintText:
                          '例如：下个月去新加坡出差，想练习机场入境、酒店入住和和客户吃晚饭时的轻松寒暄...',
                      alignLabelWithHint: true,
                    ),
                  ),
                  if (_errorMessage != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.dangerBg,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        _errorMessage!,
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.dangerInk,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 22),
                  const Text(
                    '或者试试这些真实需求示例',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.inkSecondary,
                    ),
                  ),
                  const SizedBox(height: 10),
                  ..._examples.map(
                    (example) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: InkWell(
                        onTap: () {
                          setState(() {
                            _activePresetCode = null;
                            _inputController.text = example;
                          });
                        },
                        borderRadius: BorderRadius.circular(12),
                        child: Container(
                          width: double.infinity,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 12,
                          ),
                          decoration: BoxDecoration(
                            color: AppColors.surface,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: AppColors.border),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  example,
                                  style: const TextStyle(
                                    fontSize: 13,
                                    color: AppColors.inkSecondary,
                                    height: 1.4,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              const Icon(
                                Icons.north_west_rounded,
                                size: 16,
                                color: AppColors.inkMuted,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 14),
              decoration: const BoxDecoration(
                color: AppColors.canvas,
                border: Border(top: BorderSide(color: AppColors.border)),
              ),
              child: FilledButton(
                onPressed: canSubmit ? _submit : null,
                child: _submitting
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : Text(isPrebuilt ? '立即开始学习（免等待）' : '生成学习路径'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
