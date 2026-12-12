---
status: approved
module: knowledge
---

# 个人知识库模块概要设计（Knowledge）

## 1. 模块定位与职责

个人知识库模块将学习（Learning）、陪练（Conversation）与复习（Review）沉淀下来的长期语言资产与错误记录，以可检索、可回溯证据链、可一键强化练习的方式呈现给学习者，使学习成果跨场景可见、可沉淀。

- **负责**：个人已学表达（`KnowledgeItem`）的多维查询/检索/掌握度汇总、单条表达的跨场景来源与作答证据时间线展示、个人错题本（`ErrorRecord`）按错因分类聚合与对照展示，以及一键拉起单条强化练习的入口衔接。
- **不负责**：表达的首次建档（归属 Learning）、掌握状态的派生与改写（归属 Assessment / Review）、复习出题与语义评测执行（归属 Review）、以及外部资料导入或动态路径重排（归属 V0.4）。

## 2. 功能组成

| 功能 | 所属迭代 | 对应 Spec |
| --- | --- | --- |
| 个人知识库（表达库 + 证据详情）与错题本 | I8 | [knowledge-and-errors.md](features/knowledge-and-errors.md) |

## 3. 核心业务流程与数据归属

- **只读聚合定位（I8）**：本模块在 I8 阶段为纯只读查询与聚合层，不写入 `knowledge_items`、`evidence_records` 或 `error_records`，不改变既有掌握度派生不变量。
- **核心不变量**：
  - **严格租户隔离**：所有查询强制绑定 `userId = currentUser.userId`；跨用户或非法 UUID 访问表达详情统一返回 `404 NOT_FOUND`，不泄露他人数据存在性。
  - **资产持久化于场景生命周期之外**：用户软删除场景（`scenarios.archived_at != null`）后，其下曾学过的表达、证据与错题仍归属个人知识资产，在知识库与错题本中照常可查可复验。
  - **单一掌握度真相源**：知识库展示的 `masteryState`、`lastReviewedAt`、`nextReviewAt` 直接读取 `knowledge_items` 上的权威派生值；任何复验完成后仍经 Review 模块确定性派生刷新，不在知识库侧维护第二套状态。

## 4. 跨模块协作契约

- **读取 Learning / Scenario / Review 既有表**：跨表关联 `knowledge_items`、`lesson_knowledge_items`、`lessons`、`learning_paths`、`scenarios`、`evidence_records`、`error_records` 完成只读组装；不直接调用 Learning 或 Conversation 服务。
- **向 Review 模块导流单条强化练习**：移动端从表达详情或错题卡片发起「强化练习」时，直接跳转 `/review?itemId=<knowledgeItemId>&mode=drill`，按 [I11](../review/features/evidence-and-mastery-calibration.md) 保留已有掌握度及正式排期，复用 Review 模块的 `POST /api/v1/review/items/:knowledgeItemId/prompt`、`transcribe` 与 `attempts` 链路。
- **复用 Speech 自然人声 TTS**：表达卡片、例句与错题正确表达的朗读统一复用 I7 落地的 `TtsService`（自然人声 + 双层缓存 + 原生静默降级）。

上游：[产品信息架构](../../product/information-architecture.md)、[核心学习机制](../../product/learning-mechanism.md)、[全局技术架构](../../architecture/overview.md)。
