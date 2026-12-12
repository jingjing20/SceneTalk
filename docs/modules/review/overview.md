---
status: approved
module: review
---

# 评测派生与复习模块概要设计（Assessment & Review）

## 1. 模块定位与职责

本模块负责将学习模块（I2/I3）与陪练模块（I4）沉淀下来的不可变作答证据（`EvidenceRecord`）与错误记录（`ErrorRecord`），通过确定性程序规则转化为可信的掌握状态（`MasteryState`），并驱动间隔复习与薄弱点复验闭环，同时向首页提供聚合入口。

- **负责**：`KnowledgeItem` 掌握状态确定性派生、递进间隔复习调度与遗忘回退、`CommunicationTask` 独立/辅助达成态派生、待复习队列优先级排序与听/说平衡今日批次编排、变化语境复习出题与语义复验、以及首页今日复习进度、连续学习天数与「继续学习」课程聚合摘要。
- **不负责**：教材与课程练习题集生成（归属 Learning）、多轮角色扮演语音对话（归属 Conversation）、个人知识库检索与错题本页面（归属 Knowledge）、以及动态路径重排或黑盒多参数调参（归属 V0.4）。

## 2. 功能组成

| 功能 | 所属迭代 | 对应 Spec |
| --- | --- | --- |
| 掌握度确定性派生、待复习队列与首页聚合入口 | I5 | [mastery-and-review.md](features/mastery-and-review.md) |
| 每日复习语音转写入口（复用公共转写服务） | I6 | [shadowing-and-voice-review.md](../learning/features/shadowing-and-voice-review.md) |
| 递进间隔复习调度与每日学习任务 | I10 | [spaced-repetition-and-daily-plan.md](features/spaced-repetition-and-daily-plan.md) |
| 学习证据可信度与掌握机制校准 | I11 | [evidence-and-mastery-calibration.md](features/evidence-and-mastery-calibration.md) |

## 3. 核心业务流程与数据归属

- **数据归属**：本模块负责维护 `knowledge_items` 上的派生掌握状态（`mastery_state`、`last_reviewed_at`、`next_review_at`），并在复习提交时向共享事实表 `evidence_records`（`source_type = 'review'`）与 `error_records` 追加不可变记录。
- **核心不变量**：
  - **AI 与权威状态严格隔离**：AI 仅负责单次复习出题与语义评价；`mastery_state` 与 `next_review_at` 必须且只能由服务端确定性纯函数基于历史证据派生，禁止模型直接输出或覆写掌握状态。
  - **独立/辅助达成红线**：任何依赖 `hint` 或 `full_reference` 产生的通过证据，最高仅可推至 `assisted`，绝不能推至 `independent` 或 `retained`；按 [I11](features/evidence-and-mastery-calibration.md) 区分强化练习和正式盲测，执行目标表达核验，仅无提示独立证据可达到 `independent`，到达晋升资格时间后须经可靠盲测才可进入 `retained`。
  - **遗忘与错误可回退**：复习或陪练再次出错或依赖完整参考表达时，允许从 `retained` / `independent` 回退，自动重新浮出至待复习队列。

## 4. 跨模块协作契约

- **被 Learning（I3）与 Conversation（I4）调用**：在主动练习作答落库与语音陪练任务评估落库的同一短事务内，调用本模块的确定性派生服务同步刷新受影响 `KnowledgeItem` 的 `mastery_state` 与 `next_review_at`。
- **为 Scenario 详情页提供任务达成摘要**：按 `CommunicationTask` 的陪练历史证据派生 `not_practiced | needs_retry | assisted | independent`，帮助学习者区分“完成课程阅读”与“真正独立沟通”。
- **为首页与个人中心提供聚合摘要**：提供只读聚合接口返回待复习数量、掌握度分布、优先薄弱表达摘要、今日复习进度（含可配置每日定额与连续学习天数）及「继续学习」直达课程，供移动端四栏底部导航的「首页」与「我的」页面消费。

上游：[产品信息架构](../../product/information-architecture.md)、[核心学习机制](../../product/learning-mechanism.md)、[全局技术架构](../../architecture/overview.md)。
