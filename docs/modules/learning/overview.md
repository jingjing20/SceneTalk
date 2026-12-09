---
status: approved
module: learning
---

# 学习模块概要设计（Learning）

## 1. 模块定位与职责

学习模块承接场景模块（Scenario）生成的学习路径与课程大纲，负责将抽象的沟通目标落地为可理解、可跟读、可练习的单课学习体验，并维护课程学习进度与个人知识资产的首次建档。

- **负责**：按需生成单课教材（核心表达分组与情景示范对话）、教材状态恢复与重新生成、移动端原生 TTS 朗读控制、课程学习进度持久化与断点续学，以及后续 I3 主动练习。
- **不负责**：场景创建与学习路径编排（归属 Scenario）、轮次式语音陪练（归属 Conversation）、独立掌握度派生与间隔复习调度（归属 Assessment / Review）。

## 2. 功能组成

| 功能 | 所属迭代 | 对应 Spec |
| --- | --- | --- |
| 课程教材生成、TTS 播放与学习进度 | I2 | [lesson-material.md](features/lesson-material.md) |
| 主动练习、语义纠错与作答证据落库 | I3 | [active-practice.md](features/active-practice.md) |
| 教材跟读热身与每日复习语音化 | I6 | [shadowing-and-voice-review.md](features/shadowing-and-voice-review.md) |
| 自然人声 TTS 与低延迟 STT 升级 | I7 | [natural-tts-and-fast-stt.md](features/natural-tts-and-fast-stt.md) |

## 3. 核心业务流程与数据归属

- **数据归属**：本模块拥有 `lesson_materials`、`lesson_progress` 与 `lesson_knowledge_items` 的权威写权限；按全局核心数据不变量负责将教材核心表达规范化去重写入 `knowledge_items`。
- **核心不变量**：
  - **按需生成**：仅在用户进入或触发某节课程时生成该课教材，不随路径规划一次性生成全部教材；
  - **知识资产跨场景去重**：同一用户在不同场景/课程学到相同英文表达（按规范化文本 + 词性/语义槽位）时，复用同一条 `knowledge_items` 记录，仅通过 `lesson_knowledge_items` 关联出处；
  - **课程完成与知识掌握严格隔离**：完成教材阅读与播放仅标记 `lesson_progress.status = completed`，相关 `knowledge_items` 最高只推进至 `exposed`，绝不直接标为 `assisted` 或 `independent`。

## 4. 跨模块协作契约

- **依赖场景模块（Scenario）与个人中心（Profile）**：读取 `Scenario`、`LearningPath`、`Lesson`、`CommunicationTask` 及 `UserProfile` 作为教材生成上下文，不修改场景路径结构。
- **为场景模块提供进度摘要**：向场景详情页提供各课程的 `progressStatus` 与 `hasMaterial` 只读摘要，展示路径完成度。
- **为 I3 练习与 I4 陪练提供知识输入**：对外暴露单课教材内容与关联的 `KnowledgeItem` 列表，作为后续主动练习出题和陪练提示的数据来源。

上游：[产品信息架构](../../product/information-architecture.md)、[核心学习机制](../../product/learning-mechanism.md)、[全局技术架构](../../architecture/overview.md)。
