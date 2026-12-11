---
status: approved
module: review
slice: I10
---

# 递进间隔复习调度与每日学习任务（V0.3 收口）

## 1. 目标与非目标

- **目标**：
  - 将既有固定间隔（`3d / 7d`）升级为**纯确定性递进间隔复习调度**（`3d -> 7d -> 14d -> 30d -> 60d`），彻底解决长期个人使用 2–3 周后待复习队列无限膨胀的问题；
  - 引入**复习失误同日冷却（4 小时）**与**提前复验防跳级规则**，解决做错题在同一次复习中无限回队死循环、以及单日反复点击提前复验把间隔刷爆的真实缺陷；
  - 引入**可配置的每日复习定额（默认 15 条/日，范围 5–50）**与**听/说交替编排的今日复习批次**，让每天打开 APP 有明确、可完成的学习闭环，同时允许完成定额后继续加练积压项；
  - 在首页顶部提供**「今日学习任务」总览（含连续学习天数 `streakDays`、今日复习进度条与完成态、以及一键直达「继续学习」上次课程卡片）**，正式收口 V0.3 长期学习与知识资产闭环。
- **非目标**：
  - 不引入黑盒浮点参数算法（SM-2 / FSRS 个人调参）或额外复习日程快照表；所有间隔与今日完成计数均由不可变 `EvidenceRecord` 确定性派生或实时聚合；
  - 不新增底部多 Tab 导航栏或独立“我的”一级页面（每日复习定额设置直接复用既有 `ProfileSheet`）；
  - 不做基于掌握度的动态路径重排或跨场景教材个性化注入（归属 V0.4）；
  - 不做手机本地推送通知（Push Notification）或后台定时提醒任务；
  - 不改动既有 LLM Prompt、评测契约或新增任何 AI 模型调用（本切片纯确定性逻辑，零新增 LLM 成本）。

## 2. 用户流程与交互边界

1. **首页「今日学习任务」与「继续学习」（`ScenariosHomeScreen`）**：
   - 首页顶部展示聚合任务区（替代或整合原有独立复习卡）：
     - **连续学习徽标**：展示当前连续学习天数（如「连续学习 5 天」；若今日尚未学习但昨日有记录，保持昨日连续天数不提前清零）；
     - **今日复习进度**：展示 `已完成 / 今日目标`（如 `6 / 15`）及到期积压数；
       - 当 `dailyReviewGoalMet == false` 时，主按钮为「开始今日复习（剩余 N 条）」，点击进入 `/review` 并支持一键启动今日批次；
       - 当 `dailyReviewGoalMet == true` 且 `dueCount == 0` 时，展示「今日复习已全部清空」完成态；
       - 当 `dailyReviewGoalMet == true` 且仍有积压 `dueCount > 0` 时，展示「今日目标已达成」并保留轻量次按钮「继续加练（还有 N 条到期）」；
     - **继续学习直达卡**（当 `continueLesson != null` 时展示）：显示场景名、当前课程名、进度状态（如「进行中 · 听懂对方」或「下一节待开始」）与课时序号（如 `第 2/4 课`），点击直接跳转 `/lessons/:lessonId` 恢复上次小节。
2. **每日复习队列与今日批次（`/review`）**：
   - 队列页顶部展示今日进度（`今日已复验 X / Y`）与掌握度分布；
   - 主操作按钮「开始今日复习（N 题）」按服务端返回的 `dailyPlan.sessionItemIds` 启动听/说平衡编排的今日批次（最多取 `remainingLimit` 条；若今日已达标且仍有积压，按钮文案为「继续加练（N 题）」，取最多 `dailyLimit` 条）；
   - 本轮批次结束后展示「本轮复习完成」汇总态（本轮完成数、今日累计进度、是否达成今日目标），若仍有积压提供「继续加练」按钮，否则提供「返回首页」按钮；
   - 每次复习提交后，反馈卡除展示掌握状态跃迁外，明确展示**下次复习间隔**（如「下次复习：14 天后」「4 小时后重练」），让间隔调度透明可感知；
   - 复习过程中某条作答失败、部分通过或借助提示后，该条自动离开今日到期队列进入 4 小时冷却，不再在本轮死循环弹出；用户如想立刻重练，仍可从知识库/错题本点击「立即复验」直达 `/review?itemId=...`。
3. **每日复习目标设置（`ProfileSheet`）**：
   - 在既有学习档案设置弹窗中增加「每日复习目标」选项（快捷档位：`10` / `15` / `20` / `30` 条/天，对应服务端范围 `5..50`）；保存后立即刷新首页与复习队列的今日进度。
4. **重启与异常恢复**：
   - 今日已完成复习数、连续学习天数、递进间隔与 `continueLesson` 均实时从数据库派生/聚合；杀掉 APP 或切换设备重新登录，首页进度、今日目标状态与下次复习时间完全一致；
   - 复习作答网络超时或失败时，沿用既有幂等键重试机制，不重复扣减今日额度也不产生脏证据。

## 3. 业务规则与不变量

- **用户数据隔离**：所有汇总、队列、继续学习与档案更新强制绑定 `userId = currentUser.userId`，仅纳入未归档场景（`scenarios.archived_at == null`）与未归档课程（`lessons.archived_at == null`）作为 `continueLesson` 候选；已归档场景下沉淀的知识资产仍正常参与个人复习调度与连续学习统计。
- **确定性递进间隔调度规则（`deriveKnowledgeMastery` 纯函数）**：
  - 严格保留 I5 既有 `MasteryState` 演进与**辅助红线**（`hint / full_reference` 绝不晋升 `independent` 或 `retained`）；
  - 常量定义：
    - `INDEPENDENT_REVIEW_INTERVAL_DAYS = 3`（72 小时）
    - `RETAINED_INTERVAL_STEPS_DAYS = [7, 14, 30, 60]`
    - `REVIEW_RETRY_COOLDOWN_HOURS = 4`
  - 按 `createdAt asc, id asc` 顺序归约历史 `MasteryEvent[]`，同步维护 `retainedStreak`（`0..4`）与 `nextReviewAt`：
    1. **首次无提示独立通过**（`outcome = pass && assistanceLevel = none` 且未从 `independent/retained` 经 `review` 晋升）：
       - 状态置为 `independent`，`retainedStreak = 0`，`scheduledIntervalHours = 72`（3 天），`nextReviewAt = createdAt + 3d`。
    2. **由 `independent` 晋升 `retained`**（`sourceType = review && pass && none`）：
       - 状态升为 `retained`，`retainedStreak = 1`，`scheduledIntervalHours = 168`（7 天），`nextReviewAt = createdAt + 7d`。
    3. **在 `retained` 态再次完成无提示复习**（`sourceType = review && pass && none`）：
       - **到期考验判定（防刷间隔红线）**：仅当 `event.createdAt >= previousNextReviewAt`（真正跨过上一次预定复习时间）时，`retainedStreak = Math.min(retainedStreak + 1, 4)`；若未到期提前复验，保持 `retainedStreak` 不变；
       - 取 `days = RETAINED_INTERVAL_STEPS_DAYS[retainedStreak - 1]`（对应 `7 / 14 / 30 / 60` 天），`scheduledIntervalHours = days * 24`，`nextReviewAt = createdAt + days`。
    4. **在 `retained` 态于非复习渠道再次无提示使用**（如陪练 `conversation` 中再次正确主动使用）：
       - 保持 `retained` 与当前 `retainedStreak` 不变，`nextReviewAt` 取 `max(previousNextReviewAt, createdAt + currentStepDays)`（只顺延、不缩短、不跨级跳档）。
    5. **在 `independent` / `retained` 态使用 `hint` 通过**：
       - 保持既有状态不晋升也不降级、`retainedStreak` 不递增；按当前状态对应间隔从本次 `createdAt` 重新起算（`independent` -> `3d`；`retained` -> 当前阶梯天数）。
    6. **回退与冷却规则**：
       - 任何 `conversation_error`、或非 `review` 来源（`practice` / `conversation`）导致的 `assisted` / `partial` / `fail`：`retainedStreak = 0`，`scheduledIntervalHours = 0`，`nextReviewAt = createdAt`（立即可进入今日复习队列）；
       - 任何 `sourceType = review` 导致的 `fail`、`partial` 或回退/停留在 `assisted`（含 `full_reference` 封顶回退、`retained + partial -> independent`）：`retainedStreak = 0`，`scheduledIntervalHours = 4`，`nextReviewAt = createdAt + 4h`（离开本轮今日队列防死循环，4 小时后自动回到到期队列高优复验）。
  - **冷却期队列归属不变量**：处于 4 小时冷却期的 `assisted` 条目（`nextReviewAt > now`），既不出现在 `dueItems` 中，也不出现在 `masteredItems` 中；其在 `stats.assistedCount` 照常统计，并在知识库/错题本中照常可查可手动点击复验。
- **时区与本地自然日规则（`tzOffsetMinutes`）**：
  - 统一采用 UTC 偏移分钟数约定（东区为正，如 `Asia/Shanghai` = `480`，与 Flutter `DateTime.now().timeZoneOffset.inMinutes` 完全一致，禁止符号取反）；
  - 合法范围：整数 `-720..840`；缺省默认 `480`；超出范围返回 `400 VALIDATION_ERROR`；
  - 本地自然日边界：`localTimestamp = utcTimestamp + tzOffsetMinutes * 60_000`，以该时间戳的 UTC 年月日作为自然日键 `YYYY-MM-DD`。
- **今日复习计数与目标完成判定**：
  - `completedReviewCountToday`：统计当前本地自然日内 `evidence_records` 中 `source_type = 'review'` 且 `knowledge_item_id IS NOT NULL` 的**去重 `knowledge_item_id` 数量**（避免同一条知识点一天内手动复验多次虚增今日完成数）；
  - `remainingLimit = Math.max(0, dailyReviewLimit - completedReviewCountToday)`；
  - `dailyReviewGoalMet = completedReviewCountToday >= dailyReviewLimit || dueCount === 0`。
- **听/说平衡的今日批次算法（`selectDailyReviewSession` 纯函数）**：
  - 输入已排序的 `dueItems` 与批次上限 `batchSize`（若 `remainingLimit > 0` 取 `remainingLimit`，否则取 `dailyLimit`）；
  - 严格按优先级档位 `priorityRank = 1 (recent_error) -> 2 (needs_independent) -> 3 (scheduled_due)` 分桶，绝不跨优先级颠倒顺序；
  - 在每个优先级桶内，按 `kind` 拆分为 `expression` 与 `listening_intent` 两个保持原序的子队列，从桶内首项对应的 `kind` 起步交替轮取，直到某一方耗尽再顺接剩余项；总计截取前 `batchSize` 条输出 `sessionItemIds`。
- **连续学习天数（`streakDays`）规则**：
  - 活跃日定义：该本地自然日内存在至少 1 条当前用户的 `evidence_records`（任意 `source_type`），或至少 1 条 `lesson_progress.completed_at` 落在该自然日；
  - 从今天（`today`）开始向前检查：若今天活跃，则统计包含今天在内的连续活跃天数；若今天尚未活跃但昨天（`today - 1d`）活跃，则统计截止昨天的连续活跃天数；若今昨两日均无活动，返回 `0`；
  - 仅回溯最近 365 天记录，保证查询开销有界。
- **「继续学习」课程选择规则（`selectContinueLesson`）**：
  - 候选范围：当前用户所有 `scenarios.archived_at == null` 的场景 -> 各自最新一条 `status = succeeded` 的 `LearningPath` -> 其下 `archived_at == null` 的 `Lesson`；
  - 优先取 `lesson_progress.status = 'in_progress'` 中 `updated_at` 最新的一课；
  - 若无 `in_progress` 课程，则按场景最近活跃时间（该场景下最新 `lesson_progress.updated_at`，无进度时回退 `scenario.updated_at`）降序选取第一个仍有未开始（`not_started` 或尚无 `lesson_progress` 记录）课程的场景，返回该场景 `sortOrder` 最小的未开始课程；
  - 若无任何未完成课程（或尚无未归档场景），返回 `null`。

## 4. 状态流转与异常处理

- 本切片不涉及新增异步长耗时任务，所有接口均为同步短查询或既有短事务内派生。
- 异常矩阵：

| 异常场景 | HTTP / 状态表现 | 系统处理与恢复策略 |
| --- | --- | --- |
| `tzOffsetMinutes` 非整数或超出 `-720..840` | `400 VALIDATION_ERROR` | 拦截于 API 边界，不查库 |
| `PATCH /api/v1/profile` 的 `dailyReviewLimit` 非整数或超出 `5..50` | `400 VALIDATION_ERROR` | 拦截于 API 边界，不修改原配置 |
| 历史旧条目尚无 `EvidenceRecord`（仅 `exposed`） | 正常返回 | 不进入 `dueItems`，不影响 `streakDays` 与 `dailyPlan` |
| 所有场景均已归档或全部课程已完成 | `200`，`continueLesson: null` | 首页自动隐藏「继续学习」卡片，不报错 |
| 复习提交期间网络超时 | 客户端保留既有 `idempotencyKey` | 用户重试命中既有幂等回查，不重复增加 `completedReviewCountToday` |

## 5. 接口与数据变更

### 5.1 API 契约（前缀 `/api/v1`）

| 方法与路径 | 变更类型 | 核心请求 / 响应 |
| --- | --- | --- |
| `GET /api/v1/review/summary?tzOffsetMinutes=480` | 增量扩展 | 保留全部既有字段，新增：<br>- `dailyProgress`: `{ dailyReviewLimit, completedReviewCountToday, remainingReviewCountToday, dailyReviewGoalMet, streakDays }`<br>- `continueLesson`: `null \| { scenarioId, scenarioTitle, lessonId, lessonTitle, lastSection, progressStatus, lessonOrder, totalLessons }` |
| `GET /api/v1/review/queue?tzOffsetMinutes=480` | 增量扩展 | 保留 `stats`、`dueItems`、`masteredItems`，新增：<br>- `dailyPlan`: `{ dailyLimit, completedTodayCount, remainingLimit, totalDueCount, goalMet, sessionItemIds: string[] }` |
| `POST /api/v1/review/items/:knowledgeItemId/attempts` | 增量扩展 | 保留既有响应结构，新增只读字段 `scheduledIntervalHours: number \| null`（`4` 表示 4 小时冷却，`72/168/336/720/1440` 对应 `3/7/14/30/60` 天） |
| `GET /api/v1/profile` / `PATCH /api/v1/profile` | 增量扩展 | 响应新增 `dailyReviewLimit: number`；`PATCH` 请求体新增可选字段 `dailyReviewLimit?: number`（整数 `5..50`） |

### 5.2 数据模型与迁移（PostgreSQL，`snake_case`）

增量非破坏性迁移（支持现有本地库与云端库直接 `prisma migrate deploy`）：
- `user_profiles`：新增列 `daily_review_limit INTEGER NOT NULL DEFAULT 15`；
- `evidence_records`：新增索引 `@@index([userId, createdAt])`（加速当日复习去重统计与 `streakDays` 活跃日查询）。
- **既有数据兼容**：
  - 既有用户自动获得 `daily_review_limit = 15`；
  - `KnowledgeItem` 不新增物理列，既有条目的 `next_review_at` 随下次复习/练习自动按新阶梯重算，零存量数据破坏。

### 5.3 交付时需同步原地更新的上游文档

本 Spec 实现并验收时，按契约唯一事实源原则同步原地更新：
- [docs/modules/review/overview.md](../overview.md)：补充递进间隔调度、今日复习定额与首页继续学习聚合职责；
- [docs/modules/review/features/mastery-and-review.md](mastery-and-review.md)：同步第 3 节 `next_review_at` 调度规则（`3d -> 7d -> 14d -> 30d -> 60d` 与 `review` 4h 冷却）及第 5 节接口增量字段；
- [docs/product/roadmap.md](../../../product/roadmap.md)：在 V0.3 切片表新增 I10 行并更新 V0.3 收口状态。

## 6. AI 契约

无（本切片不新增或修改任何 LLM / STT / TTS 调用契约与 Prompt）。

## 7. 验收标准

- `[auto]` Given 某知识点初始为 `exposed`，When 依次在 `t0`（练习无提示通过）、`t0+3d`（复习无提示通过）、`t0+10d`（到期后复习无提示通过）、`t0+24d`（到期后复习无提示通过）、`t0+54d`（到期后复习无提示通过）、`t0+114d`（到期后复习无提示通过）产生证据，Then `deriveKnowledgeMastery` 依次产出间隔 `3d` -> `7d` -> `14d` -> `30d` -> `60d` -> `60d`（封顶 60 天）。
- `[auto]` Given 某知识点已为 `retained` 且 `nextReviewAt = t0 + 7d`，When 用户在 `t0 + 2d`（未到期）手动提交一次无提示复习通过，Then 状态保持 `retained`、`lastReviewedAt` 更新为 `t0 + 2d`，且间隔保持 `7d`（不跳级至 `14d`），`nextReviewAt = t0 + 9d`。
- `[auto]` Given 某知识点在 `sourceType = review` 中提交 `fail`、`partial` 或使用 `full_reference` / `hint` 落入 `assisted`，When 派生调度结果，Then `retainedStreak` 归零且 `nextReviewAt = createdAt + 4h`；在 `createdAt + 1h` 调用 `classifyReviewPriority` 时该条目不出现在 `dueItems` 也不出现在 `masteredItems`，在 `createdAt + 4h` 时自动回到 `dueItems` 首位（`recent_error` 或 `needs_independent`）。
- `[auto]` Given 某知识点因陪练 `conversation_error` 或课程 `practice` 失误进入 `assisted`，When 派生调度结果，Then `nextReviewAt = createdAt`（立即可进入今日复习队列，不施加 4h 冷却）。
- `[auto]` Given `dueItems` 在同一优先级档位内包含 6 条 `expression` 与 4 条 `listening_intent`，且用户 `dailyReviewLimit = 6`，When 调用 `selectDailyReviewSession`，Then 输出 `sessionItemIds` 长度为 6，严格保持高优档位在前且同档位内按 `expression` / `listening_intent` 交替穿插。
- `[auto]` Given 用户在本地自然日（`tzOffsetMinutes = 480`）内对同一条知识点复习 2 次、对另一条知识点复习 1 次，且昨日与今日均有作答证据，When 调用 `GET /api/v1/review/summary?tzOffsetMinutes=480`，Then `completedReviewCountToday = 2`（去重）、`streakDays >= 2`；若今日尚无记录但昨日有记录，`streakDays` 仍保留截止昨日的连续天数而非 0。
- `[auto]` Given 用户有未归档场景 A（第 2 课 `in_progress`）与场景 B（全部 `not_started`），When 调用 `GET /api/v1/review/summary`，Then `continueLesson` 精确返回场景 A 第 2 课；若场景 A 归档，Then 自动回退返回场景 B 第 1 课。
- `[auto]` Given 用户调用 `PATCH /api/v1/profile` 设置 `dailyReviewLimit = 20`，When 再次读取 `GET /api/v1/profile` 与 `GET /api/v1/review/queue`，Then `dailyReviewLimit` 持久为 `20`；若传入 `4` 或 `51`，Then 返回 `400 VALIDATION_ERROR`。
- `[manual]` Given 真机登录并完成至少 1 节课程学习与几条复习（包含至少 1 条答错题），When 回到首页与 `/review` 并杀掉 APP 重启，Then 首页展示「继续学习」直达卡、连续学习天数与今日复习进度条；答错题提交后反馈卡显示「4 小时后重练」且不再死循环留在今日到期队列；修改每日目标后进度条立即生效；重启后所有状态一致。

## 8. 待定事项

无（3 项参数均已确认：阶梯 `3/7/14/30/60` 天、复习冷却 `4` 小时、每日默认定额 `15` 条）。
