---
status: approved
module: review
slice: I12
---

# 首次主动提取入队与考场听说辅助记录（V0.4 证据闭环补齐）

## 1. 目标与非目标

- **目标**：
  - **补齐学完课程后 `exposed` 知识点的首次主动提取闭环**：当某节课程通过 `lesson_exam` 判定「已通关」（`lesson_progress.status = 'completed'`）后，本课仍处于 `exposed` 且尚无任何作答证据（`next_review_at IS NULL`）的知识点，在通关 **24 小时后** 自动进入每日复习队列参与首次正式盲测（新增最低优先级第 4 档 `first_recall`，排在 `recent_error / needs_independent / scheduled_due` 之后，严格受 `daily_review_limit` 控制，绝不挤占正常到期复习与错题回炉）；
  - **零伪造、确定性派生首次盲测排期**：不伪造 `EvidenceRecord`，将首次盲测时间直接作为 `deriveKnowledgeMastery` 的确定性输入，并修复重复重考通关时覆写 `lesson_progress.completed_at` 的边界问题；
  - **透明记录陪练与考场的听说辅助事实**：在 `conversation_turns` 持久化伙伴英文原文展开（`transcript_revealed`）与中文译文查看（`translation_revealed`），结合既有的 `input_mode`（`voice / text`）在会话与会话级 `EvidenceRecord` 中聚合输出 `interactionMetrics`，并在考试成绩单与反馈页清晰区分「纯听说独立通关」与「含辅助通关」，同时保持现有通关判定与 `hintCount` 契约不被破坏。
- **非目标**：
  - 不在教材表达卡片内新增「试说造句」入口或额外练习步骤；
  - 不改变 `lesson_exam` / `scenario_exam` 的通关硬门槛（查看伙伴原文、译文或静音切文字输入均不阻断通关，也不计入 `hintCount` 或降级已验证的表达掌握度）；
  - 不在未通关课程中将仅浏览过教材的 `exposed` 知识点自动推入每日复习队列；
  - 不新增或修改任何 LLM Prompt、模型输出 Schema、STT/TTS 契约（本切片纯确定性逻辑，零新增 AI 成本）；
  - 不在高频读接口（`GET /review/summary`、`GET /review/queue`）或部署启动钩子中自动执行全量存量重算（存量已通关课程的 `exposed` 条目沿用独立维护命令 `mastery:recompute --dry-run` / `mastery:recompute` 手动回填）。

## 2. 用户流程与交互边界

1. **小节通关后自动激活首次盲测（无额外打断步骤）**：
   - 用户按既有主流程完成「学教材 -> 语音陪练 -> 小节通关考」；
   - 小节通关考通过（`passed = true`）后，系统在同一短事务内更新 `lesson_progress` 为 `completed`，并为本课关联的未覆盖 `exposed` 知识点计算 `nextReviewAt = completedAt + 24h`（已通过陪练/考场/课内听力产生过证据的知识点不受影响）；
   - **24 小时缓冲期内**：这些 `exposed` 条目处于冷却态，不出现在首页与 `/review` 的到期队列中（避免刚考完立刻被同课内容刷屏）；
   - **24 小时后**：这些条目自动以 `priorityReason = 'first_recall'` 进入 `/review` 待复习队列底部（位于近期出错、待独立验证、到期复验之后），并按 `daily_review_limit` 补足每日复习批次。
2. **首页与复习队列展示（严格保持 I11 盲测不泄题）**：
   - 首页今日复习进度卡（`HomeScreen`）的到期结构摘要胶囊新增分类 `首次盲测 N 条`（仅当 `dueBreakdown.firstRecallCount > 0` 时展示），全程不露出英文原句或中文释义；
   - 复习队列页（`ReviewQueueScreen` / `ReviewQueueListView`）对 `priorityReason = 'first_recall'` 卡片继续执行 I11 盲测遮罩：展示 `资产类型徽标`、`优先原因徽标（首次盲测）`、`当前掌握状态徽标（已接触）` 与 `来源课程标题`，点击后以 `reviewMode = 'blind'`、`assistanceLevel = 'none'` 进入正式闭卷作答。
3. **陪练与考场听说辅助记录与反馈展示（`VoiceRoleplayScreen` / `ConversationFeedbackView`）**：
   - **会话进行中**：
     - 考试模式（`lesson_exam` / `scenario_exam`）默认隐藏伙伴英文原文；用户点击任意 AI 消息气泡的「查看原文」或「译文」时，客户端记录该 AI 轮次 ID 到单调递增集合（即使随后再次点击隐藏也不撤销记录）；
     - 陪练模式（`practice`）伙伴英文默认可见，仅记录用户点击「译文」的 AI 轮次 ID；
     - 客户端在每次调用 `POST /turns` 与结束调用 `POST /finish` 时顺带上报已触发的 AI 轮次 ID 集合，不增加额外实时埋点请求；
     - 杀进程重启恢复 `active` 会话时，`GET /latest` 返回各 AI 轮次的 `transcriptRevealed` 与 `translationRevealed`，客户端自动恢复已记录状态。
   - **反馈与成绩单页**：
     - 统一展示本场交互渠道摘要胶囊（仅展示非零项或语音/文字分布，如 `语音 5 轮`、`文字 1 轮`、`查看原文 2 次`、`查看译文 1 次`）；
     - 考试模式通过（`passed = true`）时，顶部结果横幅按事实区分展示：
       - `hintCount == 0 && highestAssistanceLevel == 'none' && textTurnCount == 0 && transcriptRevealCount == 0 && translationRevealCount == 0` -> **「纯听说独立通关」**；
       - 其余通过情况 -> **「已通关（含听说/提示辅助）」**，下方紧跟具体辅助计数胶囊，不做模糊遮掩。

## 3. 业务规则与不变量

### 3.1 首次盲测排期派生规则（`firstRecallAt` 与 `deriveKnowledgeMastery`）

- **常量定义**：`FIRST_RECALL_DELAY_HOURS = 24`（1 天）。
- **锚点计算（`resolveFirstRecallAt`）**：
  - 对指定 `(userId, knowledgeItemId)`，查询其所有 `lesson_knowledge_items` 关联中，对应课程已存在当前用户 `lesson_progress` 且 `status = 'completed' && completed_at IS NOT NULL` 的记录（保留已归档场景下曾经通关过的课程，与 I10 个人知识资产归属一致）；
  - 对每条满足条件的关联记录，取 `anchorMs = max(lessonProgress.completedAt.getTime(), lessonMaterial.createdAt.getTime())`（正常学完考过时 `completedAt >= material.createdAt`，即为通关时刻；若在已通关课程上重新生成教材，则新增表达以新教材创建时刻起算 24h，避免刚生成立刻过期）；
  - 取所有关联中的最小 `anchorMs`，计算 `firstRecallAt = new Date(minAnchorMs + FIRST_RECALL_DELAY_HOURS * 3600_000)`；若无任何已通关关联课程，则 `firstRecallAt = null`。
- **与 `deriveKnowledgeMastery` 纯函数集成（零破坏 I11 规则）**：
  - `deriveKnowledgeMastery` 新增可选输入 `firstRecallAt?: Date | null`；
  - 全部历史事件（`EvidenceRecord` 与 `conversation_error`）按 I11 既定规则完整归约；
  - 归约结束后，**仅当 `result.masteryState === 'exposed' && result.nextReviewAt === null && input.firstRecallAt != null`** 时，设置：
    - `result.nextReviewAt = input.firstRecallAt`
    - `result.scheduledIntervalHours = FIRST_RECALL_DELAY_HOURS`
  - **关键不变量**：
    - `masteryState` 保持 `exposed`，`lastReviewedAt` 保持 `null`（绝不伪造复习时间或证据）；
    - 对已通过课内盲听、陪练、或知识库强化练习（`pass / partial`）进入 `assisted / independent / retained` 或已有 `nextReviewAt` 的条目，`firstRecallAt` 绝不覆盖既有排期；
    - 若用户在首次盲测前执行了一次失败或同义的 `drill`（I11 规则 1 保持 `exposed` 且不产生排期），归约末尾的 `firstRecallAt` 兜底仍保留原首次盲测排期，强化练习沙盒绝不冲销首次盲测任务；
    - 用户在首次盲测作答后，完全沿用 I11 规则流转（无提示目标命中 -> `independent (+3d)`；`partial / hint / full_reference` -> `assisted (+4h)`；`fail` -> `exposed (+4h)` 且 `hasUnresolvedError = true`；同义达意 -> `exposed (+1d)`；核验失败 -> `exposed (+4h)`）。
- **重复通关保留首次 `completedAt` 不变量**：
  - `lesson_exam` 判定 `passed = true` 更新 `lesson_progress` 时，若该课已存在非空 `completed_at`，保持原 `completed_at` 不变（防止重考通关推迟尚未首次盲测表达的 `firstRecallAt`）；当日连续活跃天数由新写入的 `conversation` 证据自然覆盖。
- **实时触发写入点**：
  1. `ConversationEvaluationService.finishConversation`：`lesson_exam` 判定 `passed = true` 时，在同一短事务内除重算本次 `touchedKnowledgeIds` 外，额外找出本课关联且当前 `masteryState = 'exposed' && nextReviewAt IS NULL` 的全部 `knowledgeItemId` 并调用 `MasteryDerivationService.recomputeKnowledgeItem`；
  2. `LessonMaterialExecutorService`（事务 B）：当重新生成教材的课程已存在 `lesson_progress(status = 'completed', completed_at IS NOT NULL)` 时，对本轮新写入且仍为 `exposed && nextReviewAt IS NULL` 的知识点执行 `recomputeKnowledgeItem`。

### 3.2 复习队列优先级与每日批次编排

- `ReviewPriorityReason` 枚举扩展新增 `'first_recall'`：
  - `recent_error`（Rank 1）：到期且 `hasUnresolvedError === true`；
  - `needs_independent`（Rank 2）：到期且 `masteryState === 'assisted'`；
  - `scheduled_due`（Rank 3）：到期且 `masteryState in ['independent', 'retained']`；
  - `first_recall`（Rank 4）：到期且 `masteryState === 'exposed'`；
  - `mastered`（Rank 5，非到期）：未到期且 `masteryState in ['independent', 'retained']`；
  - 未到期的 `exposed`（24h 缓冲期内）与未到期的 `assisted`（4h 冷却期内）返回 `null`，不进入 `dueItems` 也不进入 `masteredItems`。
- `selectDailyReviewSession` 自动按 `Rank 1 -> 2 -> 3 -> 4` 分桶，在 `Rank 4` 桶内同样沿用听/说交替编排，仅在更高优先级不足 `batchSize` 时补足当日批次。
- `ReviewSummaryResponse.dueBreakdown` 增量新增 `firstRecallCount: number`，满足不变量：`recentErrorCount + needsIndependentCount + scheduledDueCount + firstRecallCount === dueCount`。

### 3.3 陪练与考场听说辅助事实规则

- **单调持久化不变量**：
  - `conversation_turns.transcript_revealed` 与 `conversation_turns.translation_revealed` 仅允许从 `false -> true` 单调更新，绝不因前端再次折叠隐藏而回写 `false`；
  - 更新严格限定范围：`where: { sessionId: session.id, speaker: 'assistant', id: { in: ids } }`，跨会话或非 `assistant` 轮次 ID 自动忽略，杜绝越权篡改；
  - 在 `practice` 模式下，伙伴英文默认全量展示，服务端忽略 `revealedTranscriptTurnIds`（`transcript_revealed` 恒保持 `false`），仅持久化 `revealedTranslationTurnIds`。
- **确定性指标聚合（`computeInteractionMetrics` 纯函数）**：
  - `voiceTurnCount`：`speaker === 'user' && inputMode === 'voice'` 的轮次数；
  - `textTurnCount`：`speaker === 'user' && inputMode === 'text'` 的轮次数；
  - `partnerTurnCount`：`speaker === 'assistant'` 的总轮次数；
  - `transcriptRevealCount`：仅 `mode !== 'practice'` 时统计 `speaker === 'assistant' && transcriptRevealed === true` 的轮次数（`practice` 模式恒为 `0`）；
  - `translationRevealCount`：`speaker === 'assistant' && translationRevealed === true` 的轮次数。
- **不破坏既有通关与掌握契约**：
  - `computeExamPassed`、`hintCount`、`highestAssistanceLevel` 与 `demonstratedKnowledgeItems` 的掌握度写入规则保持与 I4/I9/I11 完全一致；
  - `interactionMetrics` 同时写入 `conversation_sessions.summary_feedback_json.interactionMetrics` 与会话级 `evidence_records.feedback_json.interactionMetrics`；
  - I12 前的历史已完成会话（`summary_feedback_json` 缺少 `interactionMetrics`）读取时从既有 `session.turns` 动态回算（`voiceTurnCount / textTurnCount / partnerTurnCount` 如实统计，`transcriptRevealCount = 0`、`translationRevealCount = 0`）。

## 4. 状态流转与异常处理

本切片不引入新的异步长耗时任务，所有读写均在既有同步短事务内完成。

```mermaid
stateDiagram-v2
    [*] --> exposed_unscheduled: 教材生成/浏览 (nextReviewAt=null)
    exposed_unscheduled --> exposed_cooldown: 小节通关考 passed=true (nextReviewAt=completedAt+24h)
    exposed_cooldown --> first_recall_due: 满 24h (Rank 4 进入待复习队列)
    first_recall_due --> independent: 盲测无提示目标命中 (+3d)
    first_recall_due --> assisted: 盲测 partial 或使用提示 (+4h)
    first_recall_due --> exposed_retry: 盲测 fail (+4h, Rank 1) / 核验失败 (+4h) / 同义退避 (+1d)
```

### 异常矩阵

| 异常场景 | HTTP / 状态表现 | 系统处理与恢复策略 |
| --- | --- | --- |
| `revealedTranscriptTurnIds` 或 `revealedTranslationTurnIds` 含非 UUID 或长度超过 30 | `400 VALIDATION_ERROR` | 拦截于 API 边界，不调模型、不改库 |
| 传入的轮次 ID 不属于当前会话或指向 `user` 轮次 | 正常返回 `200/201` | 更新条件限定 `sessionId + speaker='assistant'`，静默忽略无效 ID，不泄露跨会话数据 |
| 旧客户端调用 `POST /turns` 或 `POST /finish` 未传 `revealed*TurnIds` | 正常返回 `200/201` | 缺省视为空数组 `[]`，完全向后兼容 |
| 重复携带相同 `idempotencyKey` 提交 `POST /turns` 或 `POST /finish` | 返回首次已落库结果 | 命中幂等回查，`interactionMetrics` 与首次落库快照一致 |
| 历史已完成会话读取 `GET /latest` 时 `summaryFeedbackJson` 无 `interactionMetrics` | 正常返回 `200` | 服务端按 `turns` 实时派生基础计数并补零展开次数，零存量破坏 |
| 同一已通关课程被用户重新挑战并再次通关 | 正常返回 `200` | 保留原 `lesson_progress.completed_at`，不重置既有 `firstRecallAt` |

## 5. 接口与数据变更

### 5.1 API 契约（前缀 `/api/v1`，向后兼容）

| 方法与路径 | 变更类型 | 请求 / 响应契约与兼容性 |
| --- | --- | --- |
| `GET /api/v1/review/summary?tzOffsetMinutes=480` | 增量扩展 | `dueBreakdown` 新增 `firstRecallCount: number`；`dueCount` 含 `first_recall` 条目；`topDueItems[].priorityReason` 枚举新增 `"first_recall"` |
| `GET /api/v1/review/queue?tzOffsetMinutes=480` | 增量扩展 | `dueItems[].priorityReason` 枚举新增 `"first_recall"`；`dailyPlan.sessionItemIds` 在高优先级不足时按 Rank 4 补足 |
| `POST /api/v1/conversations/:sessionId/turns` | 增量扩展（可选字段） | 请求体新增可选 `revealedTranscriptTurnIds?: string[]`、`revealedTranslationTurnIds?: string[]`（UUID 数组，上限 30，默认 `[]`）；响应 `session` 增量返回 `interactionMetrics`，`userTurn / assistantTurn` 增量返回 `transcriptRevealed`、`translationRevealed` |
| `POST /api/v1/conversations/:sessionId/finish` | 增量扩展（可选字段） | 请求体新增可选 `revealedTranscriptTurnIds?: string[]`、`revealedTranslationTurnIds?: string[]`（默认 `[]`）；响应增量返回 `interactionMetrics: { voiceTurnCount, textTurnCount, partnerTurnCount, transcriptRevealCount, translationRevealCount }` |
| `GET /api/v1/lessons/:lessonId/conversations/latest`、`POST /api/v1/lessons/:lessonId/conversations`、`GET /api/v1/scenarios/:scenarioId/exam/latest`、`POST /api/v1/scenarios/:scenarioId/exam` | 增量扩展 | `ConversationSessionDto` 增量返回 `interactionMetrics`；`turns[]` 每项增量返回 `transcriptRevealed: boolean`、`translationRevealed: boolean` |

### 5.2 数据模型与迁移（PostgreSQL，`snake_case`）

非破坏性增量迁移（支持本地与云端直接 `prisma migrate deploy`，无锁表重写）：

1. `conversation_turns` 表新增两列：
   - `transcript_revealed BOOLEAN NOT NULL DEFAULT false`
   - `translation_revealed BOOLEAN NOT NULL DEFAULT false`
2. 不新增表或 `knowledge_items` 物理列；首次盲测排期直接写入既有 `knowledge_items.next_review_at` 列。
3. **存量数据维护**：
   - 已有已通关课程下处于 `exposed && next_review_at IS NULL` 的历史表达，通过既有 `pnpm --filter @scenetalk/server mastery:recompute --dry-run` 预览（统计展示 `exposed -> exposed (scheduled)` 计数）后，由维护者手动运行 `pnpm --filter @scenetalk/server mastery:recompute` 幂等补齐排期；部署脚本不自动执行全量重算。

### 5.3 交付时需同步原地更新的上游文档

本 Spec 确认并实现验收后，同步原地更新：
- [docs/README.md](../../../README.md)：在 L3 索引表新增 I12 条目；
- [docs/product/roadmap.md](../../../product/roadmap.md)：在 V0.4 切片表新增 I12 行并维护交付状态；
- [docs/modules/review/features/mastery-and-review.md](mastery-and-review.md) 与 [docs/modules/review/features/spaced-repetition-and-daily-plan.md](spaced-repetition-and-daily-plan.md)：补充 `first_recall` 第 4 优先级与 `dueBreakdown.firstRecallCount`；
- [docs/modules/conversation/features/voice-roleplay.md](../../conversation/features/voice-roleplay.md)：补充 `transcript_revealed` / `translation_revealed`、`interactionMetrics` 契约及考试成绩单纯听说/含辅助展示说明。

## 6. AI 契约

无（本切片纯确定性逻辑，不新增或修改任何 LLM / STT / TTS 调用、Prompt 或输出 Schema）。

## 7. 验收标准

- `[auto]` **小节通关触发首次盲测 24h 排期与跨课取最早锚点**：Given 某课有 3 条 `exposed` 主动表达（A 在考场被验证命中、B 与 C 未在考场使用）及 1 条未作答的 `listening_intent` D，When 该课 `lesson_exam` 判定 `passed = true`（`completedAt = t0`），Then A 推进至 `independent (+3d)`，B、C、D 保持 `masteryState = 'exposed'`、`lastReviewedAt = null` 且 `nextReviewAt = t0 + 24h`；When 在 `t0 + 12h` 调用 `GET /api/v1/review/queue`，Then B、C、D 不出现在 `dueItems` 中；When 在 `t0 + 24h` 调用 `GET /api/v1/review/queue` 与 `GET /api/v1/review/summary`，Then B、C、D 均以 `priorityReason = 'first_recall'` 进入 `dueItems` 且 `dueBreakdown.firstRecallCount === 3`。
- `[auto]` **优先级隔离与每日定额保护**：Given 待复习队列中同时存在 `recent_error`、`needs_independent`、`scheduled_due` 与 `first_recall` 条目，且 `daily_review_limit = 5`，When 调用 `GET /api/v1/review/queue`，Then `dueItems` 严格按 `recent_error -> needs_independent -> scheduled_due -> first_recall` 排序，`dailyPlan.sessionItemIds` 仅在高优先级不足 5 条时用 `first_recall` 补足，且在 `first_recall` 桶内按 `expression / listening_intent` 交替编排。
- `[auto]` **重复通关、重生成教材与 `drill` 沙盒边界**：
  - Given 某课在 `t0` 首次通过 `lesson_exam`，When 用户在 `t0 + 48h` 重考再次通过，Then `lesson_progress.completed_at` 保持 `t0` 不被覆写；
  - Given 已在 `t0` 通关的课程于 `t0 + 72h` 重新生成教材新增表达 E，Then E 的 `firstRecallAt = (t0 + 72h) + 24h`（不立即过期）；
  - Given 已排期 `firstRecallAt = t0 + 24h` 的 `exposed` 表达 B，When 用户执行一次失败的 `reviewMode = 'drill'`，Then B 保持 `exposed` 且 `nextReviewAt` 仍为 `t0 + 24h`（不被沙盒抹除）。
- `[auto]` **存量重算幂等与 `--dry-run` 预览**：Given 存在历史已通关课程下的 `exposed && nextReviewAt = null` 条目，When 运行 `mastery:recompute --dry-run`，Then 输出预计新增排期数且零写库；When 正式执行 `mastery:recompute`，Then 准确回填 `nextReviewAt` 且重复运行幂等。
- `[auto]` **陪练与考场听说辅助单调持久化、越权隔离与统计口径**：
  - Given `lesson_exam` 会话有 3 轮 AI 发言，When 用户在提交第 2 轮时上报 `revealedTranscriptTurnIds = [turn0Id]`、在 `POST /finish` 上报 `revealedTranslationTurnIds = [turn0Id, foreignTurnId]`，且第 1 轮为 `voice`、第 2 轮为 `text`，Then `turn0` 持久化 `transcriptRevealed = true`、`translationRevealed = true`，`foreignTurnId` 被静默忽略；`interactionMetrics` 返回 `{ voiceTurnCount: 1, textTurnCount: 1, partnerTurnCount: 3, transcriptRevealCount: 1, translationRevealCount: 1 }`，并写入 `summaryFeedbackJson` 与会话级 `EvidenceRecord.feedbackJson`；且通关判定 `passed` 与 `hintCount` 不受影响；
  - Given `practice` 会话，When 上报 `revealedTranscriptTurnIds` 与 `revealedTranslationTurnIds`，Then `transcriptRevealCount` 恒为 `0`，`translationRevealCount` 如实统计；
  - Given 旧客户端不传 `revealed*TurnIds` 调用 `POST /turns` 与 `POST /finish`，Then 请求正常通过不报 `400`；读取 I12 前历史已完成会话时，正常从 `turns` 回算基础 `interactionMetrics`。
- `[manual]` Given 真机完成一节小节通关考（分别测试纯语音盲听通关与查看原文/切文字通关），Then 成绩单准确区分「纯听说独立通关」与「已通关（含听说/提示辅助）」并展示对应次数，杀进程重开会话后统计与展开记录不丢失；在首页与 `/review` 中可看到到期 `first_recall` 条目的盲测遮罩卡片（不泄题）并能顺利完成首次盲测。

## 8. 待定事项

无。
