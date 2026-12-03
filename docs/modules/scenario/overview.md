---
status: approved
module: scenario
---

# 场景模块概要设计（Scenario）

## 1. 模块定位与职责

场景模块负责承接用户的真实英语沟通需求，将其转化为结构化、可审阅、可调整的学习路径（Learning Path），作为后续课程学习（Learning）与场景陪练（Conversation）的业务入口。

- **负责**：高频预设场景入口、自定义场景创建与管理、AI 学习路径生成（含默认假设说明与长耗时状态恢复）、路径与课程顺序的审阅与微调。
- **不负责**：单课详细教材内容生成与播放（归属 Learning）、练习与陪练执行（归属 Learning / Conversation）、作答证据与掌握状态维护（归属 Assessment / Knowledge）。

## 2. 功能组成

| 功能 | 所属迭代 | 对应 Spec |
| --- | --- | --- |
| 场景创建与路径生成（含预设入口与路径微调） | I1 | [create-and-plan.md](features/create-and-plan.md) |
| 场景编辑、归档与更多预设扩展 | V0.1 P1 / 后续 | 按需建档 |
| 基于历史学习证据的动态路径重排 | V0.4 | 按需建档 |

## 3. 核心业务流程与数据归属

- **数据归属**：本模块拥有 `Scenario`、`LearningPath`、`LearningModule`、`Lesson`（大纲元数据）与 `CommunicationTask` 的权威写权限。
- **核心不变量**：
  - 预设场景与自定义场景共享同一套领域模型与数据结构，不为特定场景硬编码独立流程；
  - 简单场景可省略 `LearningModule` 层级，直接由 `LearningPath` 关联 `Lesson`；
  - 修改或重新生成路径不得物理删除已产生学习进度或作答证据（`Evidence`）的历史课程。

## 4. 跨模块协作契约

- **依赖个人中心（Profile）**：读取用户基础能力自评与学习目标，作为路径生成的上下文输入。
- **被学习（Learning）与陪练（Conversation）依赖**：对外提供只读查询契约（按 `user_id` 查询场景、课程大纲及关联沟通任务），下游模块不直接读写场景模块内部表。

上游：[产品信息架构](../../product/information-architecture.md)、[核心学习机制](../../product/learning-mechanism.md)、[全局技术架构](../../architecture/overview.md)。
