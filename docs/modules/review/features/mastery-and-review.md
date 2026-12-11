---
status: approved
module: review
slice: I5
---

# 掌握度确定性派生、待复习队列与首页聚合入口

## 1. 目标与非目标

- **目标**：
  - 落地 `MasteryState` 确定性派生引擎，严格基于 `evidence_records` 与 `error_records` 历史推导每个 `KnowledgeItem` 的掌握状态（`unseen -> exposed -> assisted -> independent -> retained`）与下次复习时间（`next_review_at`），并同步接入 I3 主动练习、I4 语音陪练与 I5 复习；
  - 严守独立/辅助达成隔离：带 `hint` 或 `full_reference` 提示的作答绝不误判为 `independent`，同时在场景课程列表展示沟通任务的独立/辅助达成状态；
  - 提供按薄弱优先级排序的待复习列表、变化语境复习出题与语义复验流程（复用 I3 语义评测与三档辅助），作答后即时展示掌握度跃迁或回退；
  - 在现有首页顶部嵌入紧凑的「今日复习与掌握概况」聚合卡片，完成 V0.1 最小学习闭环（创建场景 -> 学教材 -> 主动练习 -> 语音陪练 -> 复习复验）。
- **非目标**：
  - 不新建多 Tab 底部导航或空壳“知识库/AI 陪练/我的”一级页面（遵循 V0.1 仅开放已有完整能力入口的原则）；
  - 不实现全量知识库搜索、收藏标签与跨场景错题筛选管理界面（归属 V0.3）；
  - 不引入复杂多参数间隔算法（SM-2/FSRS）或基于掌握度的动态路径重排（归属 V0.3/V0.4）。

## 2. 用户流程与交互边界

1. **首页复习聚合入口（`ScenariosHomeScreen`）**：
   - 首页顶部展示「今日复习与掌握概况」卡片：显示待复习条数、已独立掌握数（`independent + retained`）、待无提示验证/薄弱条数，以及最多 2–3 条最急需巩固的表达预览；
   - 点击「开始复习」进入 `/review`；若尚无任何待复习表达，展示简洁掌握概况或引导先完成一课练习。
2. **场景详情页任务达成区分（`ScenarioDetailScreen`）**：
   - 在已有课程卡片上，当该课存在陪练证据时轻量展示沟通任务达成徽章（`实战独立达成` / `实战辅助达成` / `待再练`），直观区分“教材已完成”与“能独立开口沟通”。
3. **待复习队列页（`/review`）**：
   - 顶部展示个人知识掌握度分布（待巩固/薄弱、辅助通过、独立掌握、长期巩固）；
   - 主列表按确定性优先级展示今日待复习表达，每张卡片标注来源课程、当前掌握状态、优先原因（`近期出错` / `待无提示验证` / `到期复验`）及最近一次错因摘要；支持单条点击立即复习或点击顶部「开始本轮复习」顺序复验；
   - 底部折叠区提供「已独立掌握（可提前复验）」，允许用户主动复验冲刺 `retained`。
4. **按类型分支的复习作答与状态跃迁**：
   - 复习队列将到期的 `expression`（主动表达）与 `listening_intent`（对方意图，卡片标注“听懂对方”）统一按优先级混排；
   - **主动表达（`kind = expression`）**：调用 `POST /api/v1/review/items/:knowledgeItemId/prompt` 生成变化微情境短题（`speaking_recall` / `listening_response`），沿用语音/文字作答、三档渐进辅助与语义纠错；
   - **对方意图（`kind = listening_intent`）**：`POST /prompt` 不调模型、不扣配额，按“排除最近一次变体、取最久未用、无历史取 `v2`”返回 `itemType = "listening_comprehension"` 与 4 个中文选项；客户端常速盲听四选一，`POST /attempts`（`answerType = "listening_choice"`）确定性判定对错并沿用同一掌握度派生规则（详见 [听懂对方](../../learning/features/listening-comprehension.md)）。
   - 类型错配（对 `expression` 提交 `listening_choice` 或对 `listening_intent` 调用语音转写/表达评测）统一返回 `409 KNOWLEDGE_KIND_MISMATCH` 且不扣配额。
5. **重启与异常恢复**：
   - 复习结果即时落库并更新掌握状态；杀掉 APP 重进后首页待复习计数、队列排序及状态标签与服务端完全一致；出题或评测超时不损坏原状态，允许直接重试。

## 3. 业务规则与不变量

- **用户数据隔离**：复习摘要、队列查询、出题与作答全部校验 `user_id` 归属；访问非当前用户知识点统一返回 `404`。
- **KnowledgeItem 确定性派生规则（纯函数，按 `createdAt asc, id asc` 顺序归约）**：
  - 初始状态：若知识点已关联课程教材或已有曝光则为 `exposed`，否则 `unseen`。
  - 遇到 `practice`、`review` 或带有效 `knowledgeItemId` 的 `conversation` 作答证据（来自语音陪练/考试中准确主动使用的 `demonstratedKnowledgeItemIds`）：
    - `outcome = pass` 且 `assistanceLevel = none`：
      - 若 `sourceType = review` 且当前状态已是 `independent` 或 `retained` -> 升至 `retained`；
      - 否则 -> 升至 `independent`。
    - `outcome = pass` 且 `assistanceLevel = hint | full_reference`：
      - **硬红线**：绝不升至 `independent` 或 `retained`；
      - 若当前为 `unseen` / `exposed` -> 升至 `assisted`；
      - 若为复习复验（`sourceType = review`）且使用了 `full_reference` -> 视为未能回忆，封顶回退至 `assisted`。
    - `outcome = partial`：
      - `unseen / exposed -> assisted`；`retained -> independent`；若 `sourceType = review` 且当前为 `independent` -> 回退至 `assisted`。
    - `outcome = fail`：
      - `unseen -> exposed`；`independent / retained -> assisted`（触发立即复习）。
  - 遇到 `conversation` 错题信号（`error_records` 关联了该 `knowledgeItemId` 且时间晚于上一次独立通过）：
    - `independent / retained -> assisted`，使其自动重新进入待复习列表。
- **下次复习时间（`next_review_at`）确定性递进调度**（完整规则见 [递进间隔复习调度与每日学习任务](spaced-repetition-and-daily-plan.md)）：
  - 首次无提示独立通过（`independent`）-> `referenceTime + 3 天`；
  - 由 `independent` 经复习无提示通过晋升 `retained` -> `referenceTime + 7 天`；此后每次到期后再次无提示复习通过沿固定阶梯递进：`7 -> 14 -> 30 -> 60 天`（封顶 60 天；未到期提前复验不跳级）；
  - 因 `conversation_error` 或课程内 `practice` 失误/辅助落入 `assisted` -> `next_review_at = referenceTime`（立即可进入今日待复习队列）；
  - 在 `/review` 复习中作答 `fail` / `partial` 或借助提示落入 `assisted` -> 归零连续巩固阶梯并设 `next_review_at = referenceTime + 4 小时`（防同轮死循环，4 小时后高优回队；知识库/错题本仍可随时手动复验）；
  - 无任何作答证据且无错题（仅 `unseen / exposed`）-> `next_review_at = null`（不挤占待复习队列）。
- **待复习队列优先级排序**：
  1. `recent_error`（最新作答为 `fail / partial` 或刚因错题回退）
  2. `needs_independent`（状态为 `assisted`，曾借助提示或参考表达，待无提示验证）
  3. `scheduled_due`（状态为 `independent / retained` 且 `next_review_at <= now`）
  同优先级内按 `next_review_at asc, updated_at asc` 排序。
- **CommunicationTask 达成态确定性派生**：
  - 基于该任务 `source_type = 'conversation'` 历史证据：`pass && assistanceLevel === 'none'` -> `independent`；存在 `pass`（带提示）或 `partial` -> `assisted`；仅 `fail` -> `needs_retry`；无记录 -> `not_practiced`。
- **出题缓存与幂等**：
  - 所有作答证据写入路径（复习、语音陪练、考试）均在同一事务内同步触发 `MasteryDerivationService` 确定性重算，读接口（`GET /review/summary`、`GET /review/queue`）保持纯只读，不挂历史回填写操作；
  - `POST /api/v1/review/items/:knowledgeItemId/prompt` 按 `(user_id, knowledge_item_id)` 在 Redis 缓存未作答的当前题目（TTL 24 小时）：用户在提交作答前退出重进或返回列表重开，直接复用缓存题目，不重复调用模型、不重复扣配额；提交一次有效复验（`POST /attempts`）后立即失效该缓存，确保下次复验生成新的变化微情境；
  - 同一 `(user_id, knowledge_item_id, source_type, idempotency_key)` 重复或并发提交复习作答，通过唯一约束冲突回查直接返回已落库结果，不重复落库、不返回 500。

## 4. 状态流转与异常处理

```mermaid
stateDiagram-v2
    [*] --> unseen
    unseen --> exposed: 教材曝光 / 首次接触
    exposed --> assisted: 借助提示通过 / partial / fail
    exposed --> independent: 无提示 pass
    assisted --> independent: 无提示 pass
    independent --> retained: 复习无提示 pass
    retained --> independent: 复习 partial
    retained --> assisted: 复习 fail / 复习看完整参考 / 陪练出错
    independent --> assisted: 复习 fail / 复习 partial / 复习看完整参考 / 陪练出错
```

### 异常矩阵

| 异常场景 | HTTP / 状态表现 | 系统处理与恢复策略 |
| --- | --- | --- |
| 复习作答为空、少于 2 字或超过 400 字 | `400 VALIDATION_ERROR` | 拦截于 API 边界，不调模型、不改状态 |
| 知识点不存在或属于其他用户 | `404 NOT_FOUND` | 严格用户隔离 |
| 单日 AI 配额耗尽 | `429 AI_QUOTA_EXCEEDED` | 拦截于配额层，不写脏记录 |
| 复习出题或评测超时（20s） | `504 AI_TIMEOUT` | 保留客户端输入与原掌握状态，允许直接重试 |
| 出题或评测连续 2 次输出非法 | `502 AI_INVALID_OUTPUT` | 不落脏证据、不改掌握状态，提示重试 |

## 5. 接口与数据变更

### API 契约（前缀 `/api/v1`）

| 方法与路径 | 说明 | 核心请求 / 响应 |
| --- | --- | --- |
| `GET /api/v1/review/summary?tzOffsetMinutes=480` | 获取首页今日任务、继续学习与复习聚合数据 | 响应 `200`：`{ dueCount, recentErrorCount, assistedCount, independentCount, retainedCount, totalKnowledgeCount, topDueItems, dailyProgress, continueLesson }` |
| `GET /api/v1/review/queue?tzOffsetMinutes=480` | 获取按优先级排序的待复习列表、听/说平衡今日批次与已掌握可复验列表 | 响应 `200`：`{ stats, dailyPlan: { dailyLimit, completedTodayCount, remainingLimit, totalDueCount, goalMet, sessionItemIds }, dueItems: ReviewQueueItemDto[], masteredItems: ReviewQueueItemDto[] }` |
| `POST /api/v1/review/items/:knowledgeItemId/prompt` | 按 `kind` 分支返回复习题：`expression` 走模型出题并复用 24h Redis 缓存；`listening_intent` 确定性轮换变体，不调模型、不扣配额 | 请求：`{}`；`expression` 响应不变；`listening_intent` 返回 `{ itemType: "listening_comprehension", knowledgeItemId, masteryState, variantId, variantText, options }` |
| `POST /api/v1/review/items/:knowledgeItemId/attempts` | 按 `kind` 分支提交复习作答、写入 `Evidence` 并派生更新掌握度与递进间隔 | `expression` 与 `listening_intent` 响应均附带 `scheduledIntervalHours`；类型错配返回 `409 KNOWLEDGE_KIND_MISMATCH` |
| `GET /api/v1/scenarios/:id`（增量扩展） | 课程列表项追加 `taskMastery` 只读字段 | 在现有 `lessons[]` 中增量返回 `taskMastery: "not_practiced" \| "needs_retry" \| "assisted" \| "independent"`，对已有调用方完全向后兼容 |

### 数据模型与迁移（PostgreSQL，`snake_case`）

对已有表的增量非破坏性迁移：
- `knowledge_items`：新增可空列 `last_reviewed_at` (`TIMESTAMPTZ(6)`)、`next_review_at` (`TIMESTAMPTZ(6)`)，新增索引 `(user_id, next_review_at)`。
- `evidence_records`：新增唯一索引 `(user_id, knowledge_item_id, source_type, idempotency_key)` 用于复习作答幂等防重（与现有练习、陪练唯一索引互不冲突）。

## 6. AI 契约

### 能力 A：变化语境复习出题（Review Prompt Generation）

- **上下文输入**：`user_profiles.self_assessed_level`、`KnowledgeItem`（`expression`, `usageSlot`, `meaningZh`, `usageNote`, `exampleEn`）、最近一次关联的 `ErrorRecord`（如有：`wrongText`, `correctedText`, `reasonZh`）及来源场景/课程标题。
- **结构化输出 Schema（Zod 强校验）**：
```json
{
  "itemType": "speaking_recall | listening_response",
  "promptZh": "string (10-180 chars, 变化后的真实微情境提示，不得直接照抄原例句英文)",
  "partnerLineEn": "string | null (listening_response 必填且含英文；speaking_recall 必须为 null)",
  "hintKeywords": ["string (2-4 个英文关键词或短语)"],
  "hintPattern": "string (4-140 chars, 句型骨架，不泄露完整参考答案)",
  "referenceAnswerEn": "string (4-220 chars, 自然地道英文参考表达，含英文)"
}
```
- **确定性红线**：
  - `promptZh` 不得直接泄露目标完整英文表达；
  - `listening_response` 必须含有效英文 `partnerLineEn`，`speaking_recall` 必须为 `null`；
  - `referenceAnswerEn` 与 `hintKeywords` 必须包含英文 `[A-Za-z]`；
  - 超时 20s，校验失败自动纠错重试最多 1 次。

### 能力 B：复习作答语义评测

- 直接复用 I3 已验收的 `PracticeEvaluatorService`（语义优先 + 有依据纠错 + `<user_answer>` 防注入），不重复建设两套评测契约。

### Eval 样例规划

样例路径：`evals/review-prompt/cases.yaml` + `pnpm eval:review-prompt`（4 个样例，覆盖初级日常短语、含历史中式英语错因的针对性变体出题、中级职场面试句型、以及听辨回应场景，校验不泄露答案与语境变化质量）。

## 7. 验收标准

- `[auto]` Given 某知识点初始为 `exposed`，When 仅提交带 `full_reference` 或 `hint` 的 `pass` 证据，Then 确定性派生引擎产出 `assisted`（绝不产出 `independent`）；When 随后提交无提示（`none`）`pass` 证据，Then 跃迁至 `independent` 并设置 `next_review_at = +3d`；When 再经 `source_type = review` 提交无提示 `pass`，Then 跃迁至 `retained` 并设置 `next_review_at = +7d`。
- `[auto]` Given 某知识点已为 `retained` 或 `independent`，When 复习作答为 `fail`、或在复习中依赖 `full_reference`、或语音陪练产生关联该知识点的 `ErrorRecord`，Then 状态确定性回退至 `assisted` 且 `next_review_at` 置为立即可复习，自动回到待复习队列首位。
- `[auto]` Given 用户完成一轮 I3 主动练习提交或 I4 语音陪练结束，When 事务提交完成，Then 受影响知识点的 `mastery_state` 与 `next_review_at` 同步完成确定性更新，且 `GET /api/v1/scenarios/:id` 准确返回对应课程的 `taskMastery`（带提示陪练通过为 `assisted`，无提示通过为 `independent`）。
- `[auto]` Given 同一条待复习知识点，When 客户端以相同 `idempotencyKey` 重复提交 `POST /api/v1/review/items/:id/attempts`，Then 返回既有 `evidenceId` 且模型调用计数严格为 1，不产生重复证据。
- `[auto]` Given 用户 A 拥有知识点 K，When 用户 B 调用 `POST /review/items/:id/prompt` 或 `POST /review/items/:id/attempts`，Then 返回 `404`；且用户 B 的 `GET /review/summary` 与 `GET /review/queue` 不泄露任何用户 A 数据。
- `[eval]` Given 运行 `pnpm eval:review-prompt` 执行 `evals/review-prompt/cases.yaml` 全部 4 个样例，When 真实模型生成变化语境复习题，Then 100% 通过 Zod Schema 与“不泄露目标答案”红线断言，并经维护者人工复核自然有效。
- `[manual]` Given 在 iOS 模拟器完成过 I3 练习（含至少 1 题用完整参考表达通过、1 题答错）和 I4 陪练，When 返回首页查看「今日复习」卡片、进入 `/review` 完成 1 次无提示复习并杀掉 APP 重进，Then 带参考表达的项显示为「辅助通过」而非「独立掌握」，无提示复验通过后即时跃迁为「独立掌握」且重启后状态持久保持。

## 8. 待定事项

无（均已确认）。
