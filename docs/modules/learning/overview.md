---
status: approved
module: learning
---

# 学习模块概要设计（Learning）

## 1. 模块定位与职责

学习模块承接场景模块（Scenario）生成的学习路径与课程大纲，负责将抽象的沟通目标落地为可理解、可跟读、可练习的单课学习体验，并维护课程学习进度与个人知识资产的首次建档。

- **负责**：按需生成单课教材（主动表达分组、对方意图变体与情景示范对话）、教材状态恢复与重新生成、自然人声与客户端原生降级 TTS 朗读控制、教材单句跟读热身、课内「听懂对方」盲听理解练习、课程阅读进度持久化与断点续学，以及通用单题语义评测引擎（`PracticeEvaluatorService`）。
- **不负责**：场景创建与学习路径编排（归属 Scenario）、轮次式语音陪练与通关考（归属 Conversation）、独立掌握度派生与间隔复习调度（归属 Assessment / Review）。

## 2. 功能组成

| 功能 | 所属迭代 | 对应 Spec |
| --- | --- | --- |
| 课程教材生成、TTS 播放与学习进度 | I2 | [lesson-material.md](features/lesson-material.md) |
| 单题语义评测引擎、结构化纠错与作答证据落库基线 | I3 | [active-practice.md](features/active-practice.md) |
| 教材跟读热身与每日复习语音化 | I6 | [shadowing-and-voice-review.md](features/shadowing-and-voice-review.md) |
| 自然人声 TTS 与低延迟 STT 升级 | I7 | [natural-tts-and-fast-stt.md](features/natural-tts-and-fast-stt.md) |
| 听懂对方：对方意图、多说法变体与听力理解练习 | I9 | [listening-comprehension.md](features/listening-comprehension.md) |

## 3. 核心业务流程与数据归属

- **数据归属**：本模块拥有 `lesson_materials`、`lesson_progress` 与 `lesson_knowledge_items` 的权威写权限；按全局核心数据不变量负责将教材主动表达与对方意图规范化去重写入 `knowledge_items`，并在课内盲听练习提交时向共享事实表 `evidence_records` 追加证据。
- **核心不变量**：
  - **按需生成**：仅在用户进入或触发某节课程时生成该课教材（预置初学者场景除外），不随路径规划一次性生成全部自定义教材；
  - **知识资产跨场景去重与类型隔离**：同一用户按 `(user_id, kind, normalized_text, usage_slot)` 唯一建档（区分主动表达 `expression` 与对方意图 `listening_intent`），不同场景/课程复用同一条 `knowledge_items` 记录并通过 `lesson_knowledge_items` 关联出处；
  - **课程通关与教材浏览严格隔离**：浏览教材、勾选表达或跟读热身仅将 `lesson_progress.status` 推进至 `in_progress`、将未接触的主动表达推进至 `exposed`（`lesson_progress.status = completed` 严格由小节通关考通过驱动），绝不直接将知识点标为 `assisted` 或 `independent`。

## 4. 跨模块协作契约

- **依赖场景模块（Scenario）与个人中心（Profile）**：读取 `Scenario`、`LearningPath`、`Lesson`、`CommunicationTask` 及 `UserProfile` 作为教材生成上下文，不修改场景路径结构。
- **为场景模块提供进度摘要**：向场景详情页提供各课程的 `progressStatus` 与 `hasMaterial` 只读摘要，展示路径完成度。
- **为陪练（Conversation）与复习（Review）提供知识与评测输入**：对外提供单课教材关联的主动表达与对方意图变体作为陪练上下文，并导出 `PracticeEvaluatorService` 与 `SpeechTranscriptionService` 供复习模块复用。

上游：[产品信息架构](../../product/information-architecture.md)、[核心学习机制](../../product/learning-mechanism.md)、[全局技术架构](../../architecture/overview.md)。
