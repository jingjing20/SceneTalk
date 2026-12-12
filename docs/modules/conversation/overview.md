---
status: approved
module: conversation
---

# 陪练模块概要设计（Conversation）

## 1. 模块定位与职责

陪练模块承接场景模块（Scenario）定义的课程与沟通任务（`CommunicationTask`），结合学习模块（Learning）沉淀的核心表达，通过轮次式真实角色扮演对话检验学习者能否在动态语境中听懂并完成沟通目标。

- **负责**：基于单课沟通任务或全场景综合目标发起与恢复多轮对话会话（含 `practice` 语音陪练、`lesson_exam` 小节通关考与 `scenario_exam` 场景综合大考）、语音音频临时转写（STT）、AI 角色扮演回复与按需中文译文、模式差异化的渐进辅助、自然人声与客户端原生降级 TTS 播报协同，以及结束会话后的评估反馈、课程通关状态同步与不可变作答证据落库。
- **不负责**：场景创建与学习路径编排（归属 Scenario）、单课教材与静态单题主动练习（归属 Learning）、跨来源掌握度确定性状态机与间隔复习调度（归属 Assessment / Review）、高精度音素级发音打分与实时全双工语音通话（延后至后续版本）。

## 2. 功能组成

| 功能 | 所属迭代 | 对应 Spec |
| --- | --- | --- |
| 轮次式语音陪练、小节通关考与场景综合大考 | I4 | [voice-roleplay.md](features/voice-roleplay.md) |

## 3. 核心业务流程与数据归属

- **数据归属**：本模块拥有 `conversation_sessions` 与 `conversation_turns` 的权威写权限；在单次陪练结束并完成任务评估后，向共享事实表 `evidence_records`（`source_type = 'conversation'`）与 `error_records` 追加写入不可变证据记录。
- **核心不变量**：
  - **语音链路逐字忠实与无损恢复**：STT 层遵循反自动纠错硬约束，转写与提交发言解耦；任一步失败均不写入半成品轮次、不损坏已有对话历史；原始音频仅在服务端内存临时转写，不落盘、不存对象存储。
  - **辅助等级单调真实记录**：每轮记录用户真实使用的最高辅助等级（`none < hint < full_reference`），会话级 `highest_assistance_level` 取所有用户轮次的最大值；任何借用过完整参考表达的会话绝不能被伪装为无提示独立完成。
  - **Evidence 不可变与确定性派生协同**：重新开练或放弃会话绝不覆盖/删除历史 `evidence_records` 与 `error_records`；会话结束落库时在同一短事务内调用 Review 模块的 `MasteryDerivationService` 确定性重算受影响的主动表达掌握状态，绝不由 AI 直接覆写掌握度。
  - **不伪造发音分数**：仅基于转写文本与对话内容评估任务完成度与语言表达，绝不输出伪精确的发音评分。

## 4. 跨模块协作契约

- **依赖场景模块（Scenario）与个人中心（Profile）**：读取 `Scenario`、`Lesson`、`CommunicationTask` 与 `UserProfile`，构建角色身份、对话目标与难度约束，不修改路径结构。
- **按需读取学习模块（Learning）**：读取本课最新已生成的 `LessonMaterial` 与关联 `KnowledgeItem` 列表，优先引导用户在对话中运用本课核心表达；若本课尚未生成教材，仍可基于 `CommunicationTask` 与 `Lesson.previewExpressionsJson` 正常开练。
- **为 I5 评测与复习模块供数**：通过 `evidence_records`（含 `communication_task_id`、`lesson_id`、`conversation_session_id`、`assistance_level`、`outcome`）与 `error_records` 提供标准化陪练证据。

上游：[产品信息架构](../../product/information-architecture.md)、[核心学习机制](../../product/learning-mechanism.md)、[全局技术架构](../../architecture/overview.md)。
