---
status: approved
module: conversation
slice: I4
---

# 轮次式语音陪练、小节通关考与场景综合大考

## 1. 目标与非目标

- **目标**：
  - 统一基于 `ConversationSession` 承载三种轮次式语音实战模式（`客户端录音 -> 服务端 STT -> LLM 角色回复 -> 服务端自然人声 TTS 播报（带本地缓存与客户端原生 TTS 降级）`，全模式保留静音环境文字输入兜底）：
    1. **语音陪练（`practice`）**：围绕单课 `CommunicationTask`，4–8 轮角色扮演，开放完整三档渐进辅助（`none` / `hint` / `full_reference`），用于无压力开口练习；
    2. **小节通关考（`lesson_exam`）**：围绕单课 `CommunicationTask` 的正式实战考核（最多 8 轮），**禁用完整参考表达（`full_reference`），整场最多允许使用 1 次关键词提示（`hint`）**，输出逐条验收清单（`checklist`）；确定性通过后直接判定该小节「已通关」；
    3. **场景综合大考（`scenario_exam`）**：当前路径所有未归档小节全部通过 `lesson_exam` 后解锁，串联整个场景所有核心沟通目标进行一场连续多阶段无参考语音实战（8–12 轮，整场同样最多允许 1 次关键词提示、禁用 `full_reference`），输出分小节目标的综合成绩单，确定性通过后判定整个场景「已通关」；
  - 统一通过硅基流动（默认 `Qwen/Qwen3-ASR-1.7B`）执行低延迟忠实语音转写，并通过独立实测验证逐字忠实转写能力；
  - 对话结束（AI 判定任务达成、达到轮次上限或用户主动结束）后生成有依据的评估反馈，追加写入不可变的 `evidence_records`（`source_type = 'conversation'`）与 `error_records`，并将用户在对话中准确主动使用的本课/本场景知识点（`demonstratedKnowledgeItemIds`）沉淀为独立知识点证据，驱动 `MasteryState` 确定性更新与复习闭环。
- **非目标**：
  - 不实现实时全双工语音流、打断播报或 WebSocket 音频传输；
  - 不实现音素级高精度发音评分，绝不基于转写文本伪造发音分数；
  - 不持久化原始录音文件至本地永久存储或云端对象存储。

## 2. 用户流程与交互边界

1. **入口与会话恢复**：
   - **课程内入口（`LessonLearningScreen`）**：底部提供「语音陪练」（`/lessons/:lessonId/conversation?mode=practice`）与「小节通关考」（`/lessons/:lessonId/conversation?mode=lesson_exam`）；
   - **场景大考入口（`ScenarioDetailScreen`）**：路径底部展示「场景综合大考」卡片，未全部小节通关时展示锁定态与剩余小节数；全部小节通关后解锁，点击进入 `/scenarios/:scenarioId/exam`；
   - 进入页面先查询对应 `latest` 接口（课程按 `mode` 隔离，互不覆盖彼此活跃会话）：
     - 若存在 `status = active` 的未完成会话，直接恢复全部历史轮次、已用提示次数与当前轮辅助内容，并自动触发 TTS 朗读最新一条 AI 台词；
     - 若存在 `status = completed` 的会话，默认展示上次反馈/成绩单，并提供「再来一轮陪练」/「重新挑战考试」按钮；
     - 若尚无会话，自动携带新 UUID `idempotencyKey` 开场并朗读首句开场白。
2. **轮次式语音交互与转写确认**：
   - 顶部栏展示模式标签（陪练 / 小节通关考 / 场景综合大考）、课程或场景标题、语速切换（`1.0x / 0.75x`）与「结束反馈 / 交卷评分」按钮（`turnCount >= 1` 时可用）；上方为可折叠的目标任务卡（单课目标或全场景分小节目标清单）。
   - AI 消息气泡的英文原文展示策略：`practice` 模式默认显示英文台词（附带「重听」和「查看译文」开关）；`lesson_exam` / `scenario_exam` 考试模式默认隐藏伙伴英文原文（仅展示语音播放控件与「查看原文」按钮），点击后可展开当前轮原文，**展开原文不计入提示次数（`hintCount`）**；收到 AI 新回复后均自动朗读。
   - 用户发言区默认采用语音模式（`m4a` AAC，上限 60 秒）；转写完成后只读展示待发送文本，提供「重录」与「发送」；同时保留右侧「文字输入」切换按钮作为静音环境兜底（标记 `inputMode = text`）。
3. **模式差异化的辅助控制**：
   - `practice` 模式：底部常驻「关键词提示」与「看参考表达」，不限次数；
   - `lesson_exam` / `scenario_exam` 考试模式：**完全隐藏并服务端禁止「看参考表达」**，底部展示「关键词提示（剩余 `remainingHints / 1`）」；整场一旦在任意一轮使用并提交后即锁定为「提示已用完」。
4. **提交发言、AI 回复与收尾**：
   - 点击发送调用 `POST /api/v1/conversations/:sessionId/turns`；失败时保留待发文本并复用 `idempotencyKey` 重试；
   - 达到 `shouldWrapUp = true` 或 `maxTurns` 时提示收尾并引导交卷评分。
5. **反馈报告、通关判定与重启恢复**：
   - 调用 `POST /api/v1/conversations/:sessionId/finish` 返回评估报告：
     - 考试模式醒目展示「已通关 / 未通过」结果横幅，按 [I12](../../review/features/first-recall-and-exam-telemetry.md) 透明区分「纯听说独立通关」与「已通关（含辅助）」并展示语音/文字轮次与查看原文/译文次数，附逐条目标验收清单（`checklist`）、沟通亮点与语言改进点；
     - 小节通关考通过后自动同步该课状态为 `completed`（已通关）；全部小节通关后自动解锁场景综合大考；场景大考通过后标记该场景已通关。

## 3. 业务规则与不变量

- **用户数据隔离**：查询、建会话、转写、提交轮次、结束评估全部校验 `user_id` 归属；访问他人资源统一返回 `404`。
- **课程前置边界**：
  - 课程必须属于当前用户且未归档，并存在关联的 `CommunicationTask`（否则返回 `404` 或 `409 TASK_NOT_FOUND`）；
  - 不强制要求课程已完成 I2 教材生成或 I3 主动练习：若已有 `succeeded` 教材，将本课核心表达作为陪练上下文注入；若无教材，退化使用 `Lesson.previewExpressionsJson` 与 `CommunicationTask` 正常开练。
- **会话唯一活跃与幂等**：
  - 同一 `(user_id, lesson_id, idempotency_key)` 重复创建会话直接返回既有 `ConversationSession`；
  - 默认若该课已存在 `status = active` 的会话且未传 `forceNew = true`，直接返回该活跃会话（`200`），避免重复扣费；传 `forceNew = true` 时在短事务内将旧 `active` 会话标记为 `abandoned`（保留历史记录不删除），再创建新会话；
  - 同一 `(session_id, idempotency_key)` 重复或并发提交用户轮次时，事务内通过 `(status = active, turn_count = 预期值)` 乐观锁及唯一约束冲突回查保证幂等返回已落库的该轮用户消息与对应 AI 回复，不返回 500、不向已结束会话追加轮次；
  - 同一会话重复或并发调用 `finish`（或已处于 `completed` 状态）时，事务内通过 `status = active` 原子抢占与唯一约束冲突回查直接返回已落库的反馈与 `evidenceId`，绝不重复写入 `evidence_records` 或 `error_records`。
- **考场规则与服务端强制护栏**：
  - 课程陪练（`practice`）默认 `maxTurns = 8`、`maxHints = null`（不限提示）；
  - 小节通关考（`lesson_exam`）默认 `maxTurns = 8`、`maxHints = 1`；
  - 场景综合大考（`scenario_exam`）默认 `maxTurns = clamp(activeLessons.length * 2 + 2, 8, 12)`、`maxHints = 1`；前置门禁要求当前最新 `succeeded` 路径下**全部未归档小节**均存在至少一次 `passed = true` 的 `lesson_exam`（否则返回 `409 SCENARIO_EXAM_LOCKED`）；
  - 在 `lesson_exam` / `scenario_exam` 模式下：
    - 响应中的 `coachHint` 不向客户端下发 `fullReferenceEn`（置为空串或省略）；
    - `POST /turns` 收到 `assistanceLevel = 'full_reference'` 直接返回 `400 EXAM_ASSISTANCE_NOT_ALLOWED`；
    - `POST /turns` 收到 `assistanceLevel = 'hint'` 且 `session.hintCount >= session.maxHints` 时返回 `400 EXAM_HINT_LIMIT_REACHED`；合法使用 `hint` 提交后 `session.hintCount` 原子加 1；
  - 确定性通关判定（服务端权威计算，不可被客户端篡改）：
    - `passed = (outcome === 'pass') && (highestAssistanceLevel !== 'full_reference') && (hintCount <= (maxHints ?? 1)) && checklistAllPassed`；
    - `lesson_exam` 判定 `passed = true` 时，在同一短事务内同步 `lesson_progress.status = completed` 与 `completed_at`；已通关的课程若后续重考未通过，不得撤销既有通关状态。
- **轮次与配额护栏**：
  - 已达 `maxTurns` 上限时 `POST /turns` 返回 `409 SESSION_TURN_LIMIT_REACHED` 并引导结束评估；
  - STT 转写与每次 LLM 调用均计入 `AiQuotaService` 单日配额保护；
  - 原始音频文件上限 **5 MB**、允许格式 `m4a / mp4 / wav / mp3 / webm`，服务端收到后仅存于内存缓冲区转发至 `SttClient`，请求结束即释放，严禁写入磁盘、数据库或常规日志。
- **辅助等级单调与 Evidence 不可变不变量**：
  - `session.highestAssistanceLevel` 按 `none < hint < full_reference` 单调递增，每次有效用户轮次提交时更新为 `max(session.highestAssistanceLevel, turn.assistanceLevel)`；
  - 结束会话时必须追加写入 1 条会话级不可变 `evidence_records`（`source_type = 'conversation'`，`lesson_id`，`communication_task_id`，`conversation_session_id`，`knowledge_item_id = null`，`assistance_level = session.highestAssistanceLevel`，`outcome`，`feedback_json`），并将有效纠错逐条写入 `error_records`；
  - **资产类型隔离（I9）**：陪练目标表达列表与评测中的 `demonstratedKnowledgeItemIds` 严格限定为 `kind = expression`，绝不为 `kind = listening_intent` 写入陪练证据或纠错；同时将本课对方意图变体注入开场与回复上下文（场景大考汇总全部活跃小节且单意图截断至 2 条变体），约束 AI 伙伴不得照搬教材示范对话或变体原句，并在每场对话中至少提出一次场景内合理但教材未覆盖的提问或情况（`practice` 模式从用户第 2 轮起，考试模式不限，详见 [听懂对方](../../learning/features/listening-comprehension.md)）。
  - 同时，对于通过 [I11 原话与结构核验](../../review/features/evidence-and-mastery-calibration.md) 的有效知识点（仅限 `kind = expression` 的 `demonstratedKnowledgeItemIds`，剔除同时出现在 `corrections` 中的 ID），逐条追加写入知识点级 `evidence_records`（`source_type = 'conversation'`，`knowledge_item_id = id`，`target_demonstrated = true`，`communication_task_id = null`，`assistance_level = session.highestAssistanceLevel`，`outcome = 'pass'`）并触发 `MasteryDerivationService` 重算；遵循铁律：若本次使用了 `hint` 或 `full_reference`，知识点最高仅升至 `assisted`，绝不误判为 `independent`；
  - 删除/放弃会话不得删除历史 `evidence_records`（外键 `onDelete: SetNull`）。

## 4. 状态流转与异常处理

```mermaid
stateDiagram-v2
    [*] --> active: POST /conversations（生成角色与开场白）
    active --> active: POST /transcribe（无状态，不改库）
    active --> active: POST /turns（写入 user + assistant 轮次）
    active --> completed: POST /finish（生成反馈 + 写 Evidence）
    active --> abandoned: 用户开启新会话（forceNew = true）
```

### 执行模式约定

- 全部 4 个核心写接口（创建开场、STT 转写、单轮回复、结束反馈）单次耗时均在 1–6s，采用**同步 REST 请求 + 事务外外部调用 + 短事务落库 + 幂等键防重**，不引入 BullMQ 重队列开销；严禁在 STT 或 LLM 调用期间持有数据库事务或行锁。

### 异常矩阵

| 异常场景 | HTTP / 状态表现 | 系统处理与恢复策略 |
| --- | --- | --- |
| 录音文件为空、格式不支持或超过 5 MB | `400 VALIDATION_ERROR` | 拦截于 API 边界，不调 STT、不扣配额 |
| STT 返回空文本（静音/未说话） | `422 STT_EMPTY_TRANSCRIPT` | 提示“未识别到清晰英文语音，请重录”，保留会话原状 |
| STT 供应商超时（20s）或网络异常 | `504 STT_TIMEOUT` / `502 STT_PROVIDER_ERROR` | 不修改会话数据；客户端保留临时录音支持直接重试识别 |
| 发言文本少于 2 字或超过 500 字 | `400 VALIDATION_ERROR` | 拦截于 API 边界，不调 LLM、不落库 |
| 对非 `active` 会话调用转写或发言 | `409 SESSION_NOT_ACTIVE` | 拒绝写入，客户端刷新会话状态 |
| 达到 8 轮上限继续提交发言 | `409 SESSION_TURN_LIMIT_REACHED` | 引导用户点击“结束并生成反馈” |
| 0 轮用户发言即点击结束评估 | `400 NO_USER_TURNS` | 拒绝生成空评估，提示至少完成 1 轮对话 |
| 单日 AI 配额耗尽 | `429 AI_QUOTA_EXCEEDED` | 拦截于配额层，不写脏记录 |
| LLM 回复或评估超时（25s）/ 连续 2 次输出非法 | `504 AI_TIMEOUT` / `502 AI_INVALID_OUTPUT` | 不写半成品轮次或脏证据；客户端保留待发内容/会话态支持重试 |
| 用户发言包含 Prompt 注入指令 | 正常回复或评估判 `fail` | System Prompt 强隔离，保持角色/按未完成任务处理，不泄露系统提示词 |

## 5. 接口与数据变更

### API 契约（前缀 `/api/v1`）

| 方法与路径 | 说明 | 核心请求 / 响应 |
| --- | --- | --- |
| `GET /api/v1/lessons/:lessonId/conversations/latest` | 获取课程最近一次陪练或小节考会话（支持 `?mode=practice\|lesson_exam`，默认 `practice`） | 响应 `200`：`{ lesson: { id, scenarioId, title, nextLessonId, lessonExamPassed, communicationTask }, session: ConversationSessionDto \| null }` |
| `POST /api/v1/lessons/:lessonId/conversations` | 开始新陪练或小节考（或返回同 `mode` 下现有 `active` 会话） | 请求：`{ idempotencyKey, forceNew?, mode?: "practice" \| "lesson_exam" }`；已有活跃会话且非强制返回 `200`，新建返回 `201`，结构同 `ConversationSessionDto` |
| `GET /api/v1/scenarios/:scenarioId/exam/latest` | 获取场景综合大考解锁状态、目标列表与最近一次大考会话 | 响应 `200`：`{ scenario: { id, title, unlocked, passedLessonCount, totalLessonCount, examPassed, tasks }, session: ConversationSessionDto \| null }` |
| `POST /api/v1/scenarios/:scenarioId/exam` | 开始或恢复场景综合大考（全部小节未通关时返回 `409 SCENARIO_EXAM_LOCKED`） | 请求：`{ idempotencyKey, forceNew? }`；返回 `200/201` `ConversationSessionDto` |
| `POST /api/v1/conversations/:sessionId/transcribe` | 临时转写用户语音（不落盘、不改会话状态，三模式共用） | 请求：`multipart/form-data`（字段 `audio`）；响应 `200`：`{ transcript, durationMs, model }`，供应商未返回时长时 `durationMs` 为 `null` |
| `POST /api/v1/conversations/:sessionId/turns` | 提交单轮发言并获取 AI 角色回复与下一轮辅助包（三模式共用；考试模式强制校验提示上限与禁用参考答案） | 请求：`{ textEn, inputMode: "voice" \| "text", assistanceLevel: "none" \| "hint" \| "full_reference", sttDurationMs?, idempotencyKey, revealedTranscriptTurnIds?, revealedTranslationTurnIds? }`；响应 `201`：`{ session: { id, mode, status, turnCount, maxTurns, hintCount, maxHints, highestAssistanceLevel, interactionMetrics }, userTurn, assistantTurn, shouldWrapUp }` |
| `POST /api/v1/conversations/:sessionId/finish` | 结束当前会话并生成评估/成绩单，写入 `Evidence` 与 `ErrorRecord`，考试通过同步课程/场景通关态 | 请求：`{ idempotencyKey, revealedTranscriptTurnIds?, revealedTranslationTurnIds? }`；响应 `200`：`{ sessionId, mode, status: "completed", evidenceId, highestAssistanceLevel, hintCount, maxHints, passed, interactionMetrics, outcome, overallFeedback, strengths, checklist, corrections, demonstratedKnowledgeItemIds, demonstratedItems, completedAt }` |

### 配置变更（`.env.example`）

| 环境变量 | 用途 | 默认值 |
| --- | --- | --- |
| `SILICONFLOW_STT_BASE_URL` | 硅基流动转写地址 | `https://api.siliconflow.cn/v1` |
| `SILICONFLOW_API_KEY` | 硅基流动密钥 | 空 |
| `SILICONFLOW_STT_MODEL` | 硅基流动转写模型 | `Qwen/Qwen3-ASR-1.7B` |

服务和 `pnpm eval:stt-verbatim` 统一读取硅基流动转写配置。`SILICONFLOW_API_KEY` 为空时，语音转写返回 `502 STT_PROVIDER_ERROR`，文字兜底仍可用。密钥仅存服务端环境配置。

### 数据模型与迁移（PostgreSQL，`snake_case`）

新增枚举：
- `ConversationSessionMode`: `practice | lesson_exam | scenario_exam`
- `ConversationSessionStatus`: `active | completed | abandoned`
- `ConversationSpeaker`: `assistant | user`
- `ConversationInputMode`: `voice | text`

新增表与变更：
- `conversation_sessions`：`id`, `user_id`, `mode` (`ConversationSessionMode`, default `practice`), `scenario_id` (nullable), `learning_path_id` (nullable), `lesson_id` (nullable，场景大考为空), `communication_task_id` (nullable，场景大考为空), `idempotency_key`, `status`, `partner_role`, `scene_context_zh`, `max_turns` (default `8`), `turn_count` (default `0`), `hint_count` (default `0`), `max_hints` (nullable), `passed` (nullable boolean), `highest_assistance_level` (`AssistanceLevel`, default `none`), `summary_feedback_json` (nullable), `evidence_id` (nullable), `started_at`, `completed_at` (nullable), `created_at`, `updated_at`；唯一索引 `(user_id, lesson_id, idempotency_key)`、`(user_id, scenario_id, mode, idempotency_key)`；索引 `(user_id, lesson_id, mode, created_at)`、`(user_id, scenario_id, mode, created_at)`。
- `conversation_turns`：`id`, `session_id`, `turn_index`, `speaker`, `text_en`, `translation_zh` (nullable), `input_mode` (nullable), `assistance_level` (nullable), `transcript_revealed` (boolean, default `false`), `translation_revealed` (boolean, default `false`), `idempotency_key` (nullable), `stt_duration_ms` (nullable), `coach_hint_json` (nullable), `created_at`；唯一索引 `(session_id, turn_index)`、`(session_id, idempotency_key)`。
- `evidence_records`（增量变更，兼容已有数据）：新增可空列 `conversation_session_id`（外键指向 `conversation_sessions.id`，`onDelete: SetNull`）及唯一索引 `(user_id, conversation_session_id, idempotency_key)`。

## 6. AI 契约

### 能力 A：语音转写（STT Verbatim Adapter）

- **接口抽象**：业务通过 `SttClient` 调用硅基流动转写适配器。适配器校验响应的 `text` 后返回转写文本和模型。采用单次 20 秒超时，仅对 429、5xx 或网络抖动重试 1 次；请求失败时沿用异常矩阵。
- **硅基流动请求**：向 `${SILICONFLOW_STT_BASE_URL}/audio/transcriptions` 发送 `file` 和 `model`。接口以 `{ "text": "…" }` 返回转写结果，服务端响应的 `durationMs` 为 `null`。[硅基流动转写接口](https://docs.siliconflow.cn/docs/api/audio-transcriptions-post)
- **选型实测门禁（`pnpm eval:stt-verbatim`）**：使用 5 条含典型学习者语法错误或中式直译的英文音频。模型须接受客户端使用的 M4A/AAC 录音，并在关键错误形态保留率达到 80% 且经维护者复核后才可启用。允许标点、大小写与轻微口语词差异。

### 能力 B：开场生成与多轮角色回复（Roleplay Turn Generation）

- **上下文输入**：`user_profiles.self_assessed_level`、`scenarios.title`、`lessons`（`title`, `summary`, `preview_expressions_json`）、`communication_tasks`（`goal_description`, `success_criteria`）、本课最新 `lesson_materials` 主动表达（仅 `kind = expression`，最多取前 8 条，场景大考前 16 条）、本课/本场景对方意图及变体（`listeningIntents`，场景大考单意图截断至 2 条变体；提示词要求不得逐字复读教材对话或变体原句，且每场至少提出一个教材外合理提问）、最近对话历史（全量，最多 16 条消息，超长单条截断至 500 字符），并将用户发言包裹于 `<user_utterance>...</user_utterance>` 防注入。
- **开场输出 Schema（Zod 强校验）**：
```json
{
  "partnerRole": "string (2-60 chars, 对方角色名，中英均可)",
  "sceneContextZh": "string (10-180 chars, 简明中文情景开场说明)",
  "openingLineEn": "string (4-240 chars, 自然真实的英文开场台词，含英文)",
  "openingTranslationZh": "string (4-240 chars, 对应中文译文)",
  "nextTurnAssist": {
    "hintKeywords": ["string (2-4 个英文关键词或短语)"],
    "hintPattern": "string (4-140 chars, 句型骨架提示，不直接泄露完整参考句)",
    "fullReferenceEn": "string (4-220 chars, 贴合当前语境的完整参考回应，含英文)"
  }
}
```
- **轮次回复输出 Schema（Zod 强校验）**：
```json
{
  "replyEn": "string (4-260 chars, 角色内自然英文回应，含英文；不跳出角色长篇说教)",
  "translationZh": "string (4-260 chars, 对应中文译文)",
  "taskGoalReached": "boolean (沟通任务核心信息是否已基本达成)",
  "shouldWrapUp": "boolean (本轮回复后是否适合礼貌收尾进入反馈)",
  "nextTurnAssist": {
    "hintKeywords": ["string (2-4 个英文关键词或短语)"],
    "hintPattern": "string (4-140 chars, 句型骨架提示)",
    "fullReferenceEn": "string (4-220 chars, 下一轮参考回应，含英文)"
  }
}
```
- **确定性红线**：
  - `openingLineEn`、`replyEn`、`nextTurnAssist.fullReferenceEn` 必须包含英文 `[A-Za-z]`；
  - 达到最后一轮（`nextUserTurnCount >= maxTurns`）时，服务端强制覆盖 `shouldWrapUp = true`；
  - 校验失败内部自动纠错重试最多 1 次，仍失败抛出 `AI_INVALID_OUTPUT`。

### 能力 C：单次任务评估与纠错（Conversation Task Evaluation）

- **上下文输入**：`self_assessed_level`、`CommunicationTask`（`goal_description`, `success_criteria`）、`highestAssistanceLevel`、本课关联的 `KnowledgeItem`（`id`, `expression`, `meaningZh`）列表，以及按时间顺序排列的完整对话记录（用户轮次同样使用 `<user_utterance>` 隔离）。
- **结构化输出 Schema（Zod 强校验）**：
```json
{
  "outcome": "pass | partial | fail",
  "overallFeedback": "string (10-320 chars, 中文总评，基于沟通目标达成度先肯定再给重点建议)",
  "strengths": ["string (1-3 条中文亮点，说明做对的沟通动作或自然表达)"],
  "checklist": [
    {
      "label": "string (2-80 chars, 沟通验收点或小节目标标题)",
      "lessonId": "uuid | null (场景大考对应小节 ID，其余可为空)",
      "passed": "boolean",
      "evidenceZh": "string (6-180 chars, 结合用户实际发言的简明中文依据)"
    }
  ],
  "demonstratedKnowledgeItems": [{"knowledgeItemId": "uuid", "matchedUtteranceSegment": "用户单轮连续原话"}],
  "corrections": [
    {
      "category": "grammar | word_choice | chinglish | missing_info | tone",
      "originalSegment": "string (1-140 chars, 摘自用户实际发言或标明缺失信息)",
      "suggestedSegment": "string (1-140 chars, 更地道的英文表达，含英文)",
      "reasonZh": "string (6-180 chars, 简明中文原因)",
      "knowledgeItemId": "uuid | null (若命中本课某知识点可填其有效 id，否则 null)"
    }
  ]
}
```
- **确定性红线**：
  - 语义与任务达成优先：不要求用户逐字照搬教材句子；
  - 考试模式（`lesson_exam` / `scenario_exam`）必须返回非空 `checklist`（场景大考须覆盖全部活跃小节目标）；且若 `outcome === 'pass'`，所有 `checklist` 条目必须均为 `passed = true`；
  - 当 `outcome` 为 `partial` 或 `fail` 时，`corrections` 长度必须 `>= 1`；
  - 严禁在 `overallFeedback`、`checklist` 或 `corrections` 中编造发音打分或音标评价；
  - 服务端过滤无效 ID、纠错冲突、伙伴台词、缺乏原话及结构依据的项。仅保留可靠命中并去重，返回 `demonstratedItems` 与兼容的 `demonstratedKnowledgeItemIds`。同义达意可通过任务，不证明使用了目标表达。
  - 校验失败内部自动纠错重试最多 1 次，仍失败抛出 `AI_INVALID_OUTPUT`。

### Eval 样例规划

1. **STT 逐字忠实实测**：`evals/stt-verbatim/cases.yaml` + `pnpm eval:stt-verbatim`（使用 5 条 M4A/AAC 英文短音频检验所选模型能否保留语法错误或中式表达）。
2. **陪练对话与任务评估**：`evals/voice-roleplay/cases.yaml` + `pnpm eval:voice-roleplay`（6 个样例，覆盖：入境审查初级自然对话回复、职场面试中级追问回复、语义达意任务通过评估、含中式英语与信息遗漏的 `partial` 评估、答非所问的 `fail` 评估、以及用户发言含 Prompt 注入尝试的防御评估）。

## 7. 验收标准

- `[auto]` Given 课程 L 属于用户 A，When 调用 `POST /api/v1/lessons/:id/conversations` 创建会话、连续提交 2 轮发言（第 1 轮 `hint`、第 2 轮 `none`）并调用 `POST /finish`，Then 会话状态变为 `completed`，`highestAssistanceLevel` 单调保持为 `hint`，追加写入 1 条 `source_type = 'conversation'` 的 `evidence_records` 与对应 `error_records`，且关联知识点 `mastery_state` 绝不被直接标为 `independent`。
- `[auto]` Given 活跃会话 S，When 客户端以相同 `idempotencyKey` 重复提交同一轮发言或重复调用 `POST /finish`，Then 返回既有结果，模型调用计数严格为 1，不产生重复轮次或重复 `evidence_records`。
- `[auto]` Given 活跃会话 S，When `POST /transcribe` 遇到替身 STT 抛错或返回空文本，或 `POST /turns` 遇到替身 LLM 抛错/非法输出，Then 返回对应稳定错误码（`502 / 422 / 504`），已有 `conversation_turns` 与 `turnCount` 完整无损且不写入半成品轮次。
- `[auto]` Given 活跃会话 S 已达 `maxTurns = 8`，When 继续调用 `POST /turns`，Then 返回 `409 SESSION_TURN_LIMIT_REACHED` 且不调用模型；当用户提交超过 5 MB 或非法类型音频时 `POST /transcribe` 返回 `400 VALIDATION_ERROR`。
- `[auto]` Given 用户 A 拥有课程 L 与会话 S，When 用户 B 调用 `GET latest / POST conversations / POST transcribe / POST turns / POST finish`，Then 全部返回 `404`。
- `[auto]` Given 替身任务评估模型返回 `outcome = partial` 但 `corrections = []` 且 1 次重试仍不合规，When 调用 `POST /finish`，Then 返回 `502 AI_INVALID_OUTPUT`，会话保持 `active` 且不写入脏 `evidence_records`。
- `[auto]` Given 替身硅基流动接口与测试密钥，When 调用转写适配器，Then 请求命中 `${SILICONFLOW_STT_BASE_URL}/audio/transcriptions`、携带 `file` 与 `model`，`text` 响应被映射为转写文本且 `durationMs` 为 `null`；密钥缺失时不发网络请求；空文本和供应商错误沿用现有业务错误。
- `[eval]` Given 配置 `SILICONFLOW_API_KEY` 后运行 `pnpm eval:stt-verbatim`，When 转写 5 条含典型语法错误或中式直译的英文 M4A/AAC 音频，Then 至少 4 条保留关键错误形态，且经维护者人工复核通过。
- `[eval]` Given 运行 `pnpm eval:voice-roleplay` 执行 6 个陪练回复与任务评估样例，When 真实模型运行完成，Then 100% 通过 Zod Schema 与硬断言（含防注入、无依据不判错、不伪造发音分），并经维护者人工复核。
- `[manual]` Given 在 iOS 模拟器中从课程页进入“语音陪练”，When 完成一次包含语音录音转写（含 1 次故意带语法错误的表达）、原生 TTS 自动播报、使用 1 次渐进提示、1 次文字兜底回复并点击“结束并反馈”的完整沟通任务，Then 转写文本忠实呈现、任务反馈清晰合理，重启 APP 后能恢复上次会话/反馈。

## 8. 待定事项

无。
