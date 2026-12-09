---
status: approved
module: review
---

# 评测派生与复习模块概要设计（Assessment & Review）

## 1. 模块定位与职责

本模块负责将学习模块（I2/I3）与陪练模块（I4）沉淀下来的不可变作答证据（`EvidenceRecord`）与错误记录（`ErrorRecord`），通过确定性程序规则转化为可信的掌握状态（`MasteryState`），并驱动间隔复习与薄弱点复验闭环，同时向首页提供聚合入口。

- **负责**：`KnowledgeItem` 掌握状态确定性派生、遗忘与错误回退、`CommunicationTask` 独立/辅助达成态派生、待复习队列优先级排序、变化语境复习出题与语义复验、以及首页今日复习聚合摘要。
- **不负责**：教材与课程练习题集生成（归属 Learning）、多轮角色扮演语音对话（归属 Conversation）、完整个人知识库检索/收藏管理页面与复杂 SM-2/FSRS 长期调参（归属 V0.3）。

## 2. 功能组成

| 功能 | 所属迭代 | 对应 Spec |
| --- | --- | --- |
| 掌握度确定性派生、待复习队列与首页聚合入口 | I5 | [mastery-and-review.md](features/mastery-and-review.md) |
| 每日复习语音转写入口（复用公共转写服务） | I6 | [shadowing-and-voice-review.md](../learning/features/shadowing-and-voice-review.md) |

## 3. 核心业务流程与数据归属

- **数据归属**：本模块负责维护 `knowledge_items` 上的派生掌握状态（`mastery_state`、`last_reviewed_at`、`next_review_at`），并在复习提交时向共享事实表 `evidence_records`（`source_type = 'review'`）与 `error_records` 追加不可变记录。
- **核心不变量**：
  - **AI 与权威状态严格隔离**：AI 仅负责单次复习出题与语义评价；`mastery_state` 与 `next_review_at` 必须且只能由服务端确定性纯函数基于历史证据派生，禁止模型直接输出或覆写掌握状态。
  - **独立/辅助达成红线**：任何依赖 `hint` 或 `full_reference` 产生的通过证据，最高仅可推至 `assisted`，绝不能推至 `independent` 或 `retained`；仅无提示（`none`）通过才可达到 `independent`，且需经复习无提示再验才可进入 `retained`。
  - **遗忘与错误可回退**：复习或陪练再次出错或依赖完整参考表达时，允许从 `retained` / `independent` 回退，自动重新浮出至待复习队列。

## 4. 跨模块协作契约

- **被 Learning（I3）与 Conversation（I4）调用**：在主动练习作答落库与语音陪练任务评估落库的同一短事务内，调用本模块的确定性派生服务同步刷新受影响 `KnowledgeItem` 的 `mastery_state` 与 `next_review_at`。
- **为 Scenario 详情页提供任务达成摘要**：按 `CommunicationTask` 的陪练历史证据派生 `not_practiced | needs_retry | assisted | independent`，帮助学习者区分“完成课程阅读”与“真正独立沟通”。
- **为首页提供聚合摘要**：提供只读聚合接口返回待复习数量、掌握度分布与优先薄弱表达预览，不另建空壳导航页面。

上游：[产品信息架构](../../product/information-architecture.md)、[核心学习机制](../../product/learning-mechanism.md)、[全局技术架构](../../architecture/overview.md)。
