---
status: approved
module: conversation
slice: I4
---

# 轮次式语音陪练、渐进提示与单次任务反馈

## 1. 目标与非目标

- **目标**：
  - 围绕单节课程的沟通任务（`CommunicationTask`），提供 **4–8 轮**的轮次式角色扮演语音陪练（`客户端录音 -> 服务端 STT -> LLM 角色回复 -> 客户端原生 TTS 播报`），同时保留文字输入兜底；
  - 支持通过服务端环境变量选择 Groq 或硅基流动转写。每个启用的供应商及模型组合都须通过独立实测，验证其逐字忠实转写能力；
  - 在对话中提供与 I3 一致的三档渐进辅助（`无提示 none` -> `关键词/句型提示 hint` -> `完整参考表达 full_reference`），以及 AI 台词的按需中文译文与重听控制；
  - 对话结束（AI 判定任务达成、达到轮次上限或用户主动结束）后生成有依据的单次任务反馈，并追加写入不可变的 `evidence_records`（`source_type = 'conversation'`）与 `error_records`，为 I5 掌握度派生提供权威事实依据。
- **非目标**：
  - 不实现实时全双工语音流、打断播报或 WebSocket 音频传输（归属 V0.2）；
  - 不实现音素级高精度发音评分，绝不基于转写文本伪造发音分数；
  - 不实现教学 / 练习 / 实战三种独立陪练模式的完整交互差异（V0.1 统一采用“默认真实沟通 + 按需渐进提示”模式）；
  - 不实现 `MasteryState` 确定性状态机派生与待复习列表（归属 I5）；
  - 不持久化原始录音文件至本地永久存储或云端对象存储。

## 2. 用户流程与交互边界

1. **陪练入口与会话恢复**：
   - 在课程学习页（`LessonLearningScreen`）底部操作区提供“语音陪练”入口，点击进入 `/lessons/:lessonId/conversation`；
   - 进入页面先查询 `GET /api/v1/lessons/:lessonId/conversations/latest`：
     - 若存在 `status = active` 的未完成会话，直接恢复全部历史轮次与当前轮渐进辅助内容，并自动触发原生 TTS 朗读最新一条 AI 轮次台词，支持断点续练；
     - 若存在 `status = completed` 的会话，默认展示上次任务反馈页，并提供“再来一轮陪练”按钮；
     - 若尚无会话，自动携带新 UUID `idempotencyKey` 调用 `POST /api/v1/lessons/:lessonId/conversations` 开场（展示简洁加载卡，2–5s 返回 AI 角色设定、首句开场白与首轮提示包，并自动触发原生 TTS 朗读）。
2. **轮次式语音交互与转写确认**：
   - 顶部栏展示课程标题、语速切换（`1.0x / 0.75x`）、轮次进度（如 `第 2 / 8 轮`）及“结束并反馈”按钮（`turnCount >= 1` 时可用）；上方为可折叠的本课沟通任务卡（对方角色 + 任务目标）。
   - AI 消息气泡默认仅显示英文台词，附带“重听”和“查看译文”开关；收到 AI 新回复后自动调用客户端 `flutter_tts` 朗读。
   - 用户发言区默认采用语音模式：点击“开始录音 / 结束录音”（`m4a` AAC，16kHz 单声道，单次上限 60 秒；首次使用时请求麦克风权限，拒绝时给出清晰引导并允许切换文字兜底）。
   - 结束录音后调用 `POST /api/v1/conversations/:sessionId/transcribe`：
     - 成功后在底部展示待发送转写卡片（只读展示识别文本，不开放手工编辑改写以避免伪造口语证据），提供“重录”与“发送”按钮；
     - 若 STT 失败，保留本轮本地临时音频文件，展示错误信息与“重新识别 / 重录”按钮，不污染会话记录。
   - 同时在输入区右侧提供“切至文字输入”切换按钮，方便静音环境或无麦克风设备跑通完整流程（标记 `inputMode = text`）。
3. **当前轮渐进辅助**：
   - 底部常驻“关键词提示”与“看参考表达”胶囊按钮，直接展开当前最新 AI 轮次下发的 `nextTurnAssist`（零额外网络等待）；
   - 点击“关键词提示”将本轮 `assistanceLevel` 升至 `hint`，点击“看参考表达”升至 `full_reference`；发送新轮次后下一轮自动重置为 `none`。
4. **提交发言、AI 回复与任务结束**：
   - 点击“发送”携带本轮 `assistanceLevel`、`inputMode` 与新 UUID `idempotencyKey` 调用 `POST /api/v1/conversations/:sessionId/turns`；
   - 若 LLM 回复超时或报错，待发送文本保留在客户端，用户点击“重试发送”直接复用相同 `idempotencyKey` 重试，无需重录、不重复消耗 STT；
   - 当 AI 标记 `shouldWrapUp = true` 或达到 `maxTurns`（8 轮）时，顶部/底部明确提示“本次对话已到收尾节点，点击查看任务反馈”；用户亦可随时在完成至少 1 轮发言后点击“结束并反馈”。
5. **单次任务反馈与重启恢复**：
   - 调用 `POST /api/v1/conversations/:sessionId/finish`（携带 `idempotencyKey`），2–6s 返回任务级评估报告：
     - 任务结果（`任务达成 pass` / `基本达成，有改进点 partial` / `尚未达成 fail`）与整场最高辅助等级标签（`全程独立完成` / `借助提示` / `借助完整参考`）；
     - 总体评价、沟通亮点（1–3 条）、具体语言改进点（`你的表达 -> 更地道说法 + 原因`，支持点击 TTS 朗读推荐表达）；
   - 底部提供“再来一轮陪练”（`forceNew = true`）与“返回课程”。重启 APP 后重进本页可直接恢复上次状态或反馈。

## 3. 业务规则与不变量

- **用户数据隔离**：查询、建会话、转写、提交轮次、结束评估全部校验 `user_id` 归属；访问他人资源统一返回 `404`。
- **课程前置边界**：
  - 课程必须属于当前用户且未归档，并存在关联的 `CommunicationTask`（否则返回 `404` 或 `409 TASK_NOT_FOUND`）；
  - 不强制要求课程已完成 I2 教材生成或 I3 主动练习：若已有 `succeeded` 教材，将本课核心表达作为陪练上下文注入；若无教材，退化使用 `Lesson.previewExpressionsJson` 与 `CommunicationTask` 正常开练。
- **会话唯一活跃与幂等**：
  - 同一 `(user_id, lesson_id, idempotency_key)` 重复创建会话直接返回既有 `ConversationSession`；
  - 默认若该课已存在 `status = active` 的会话且未传 `forceNew = true`，直接返回该活跃会话（`200`），避免重复扣费；传 `forceNew = true` 时在短事务内将旧 `active` 会话标记为 `abandoned`（保留历史记录不删除），再创建新会话；
  - 同一 `(session_id, idempotency_key)` 重复提交用户轮次时，直接返回已落库的该轮用户消息与对应 AI 回复，不重复调用模型、不产生重复轮次；
  - 同一会话重复调用 `finish`（或已处于 `completed` 状态）时，直接返回已落库的反馈与 `evidenceId`，绝不重复写入 `evidence_records` 或 `error_records`。
- **轮次与配额护栏**：
  - 单会话最大用户轮次 `maxTurns = 8`；已达上限时 `POST /turns` 返回 `409 SESSION_TURN_LIMIT_REACHED` 并引导结束评估；
  - STT 转写与每次 LLM 调用均计入 `AiQuotaService` 单日配额保护；
  - 原始音频文件上限 **5 MB**、允许格式 `m4a / mp4 / wav / mp3 / webm`，服务端收到后仅存于内存缓冲区转发至 `SttClient`，请求结束即释放，严禁写入磁盘、数据库或常规日志。
- **辅助等级单调与 Evidence 不可变不变量**：
  - `session.highestAssistanceLevel` 按 `none < hint < full_reference` 单调递增，每次有效用户轮次提交时更新为 `max(session.highestAssistanceLevel, turn.assistanceLevel)`；
  - 结束会话时必须追加写入 1 条不可变 `evidence_records`（`source_type = 'conversation'`，`lesson_id`，`communication_task_id`，`conversation_session_id`，`assistance_level = session.highestAssistanceLevel`，`outcome`，`feedback_json`），并将有效纠错逐条写入 `error_records`；
  - 删除/放弃会话不得删除历史 `evidence_records`（外键 `onDelete: SetNull`）；
  - 与 I5 边界：若反馈命中本课某个 `knowledge_item_id` 且其当前状态为 `unseen`，仅推进至 `exposed`，绝不直接标为 `independent`。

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
| `GET /api/v1/lessons/:lessonId/conversations/latest` | 获取课程最近一次陪练会话、全部轮次与任务反馈 | 响应 `200`：`{ lesson: { id, title, communicationTask }, session: { id, status, partnerRole, sceneContextZh, maxTurns, turnCount, highestAssistanceLevel, evidenceId, summaryFeedback, startedAt, completedAt, turns: [{ id, turnIndex, speaker, textEn, translationZh, inputMode, assistanceLevel, coachHint, createdAt }] } \| null }` |
| `POST /api/v1/lessons/:lessonId/conversations` | 开始新陪练（或返回现有 `active` 会话） | 请求：`{ idempotencyKey, forceNew? }`；已有活跃会话且非强制返回 `200`，新建返回 `201`，结构同上 `session` |
| `POST /api/v1/conversations/:sessionId/transcribe` | 临时转写用户语音（不落盘、不改会话状态） | 请求：`multipart/form-data`（字段 `audio`）；响应 `200`：`{ transcript, durationMs, model }`，供应商未返回时长时 `durationMs` 为 `null` |
| `POST /api/v1/conversations/:sessionId/turns` | 提交单轮发言并获取 AI 角色回复与下一轮辅助包 | 请求：`{ textEn, inputMode: "voice" \| "text", assistanceLevel: "none" \| "hint" \| "full_reference", sttDurationMs?, idempotencyKey }`；响应 `201`：`{ session: { id, status, turnCount, maxTurns, highestAssistanceLevel }, userTurn, assistantTurn, shouldWrapUp }` |
| `POST /api/v1/conversations/:sessionId/finish` | 结束当前会话并生成单次任务反馈，追加写入 `Evidence` 与 `ErrorRecord` | 请求：`{ idempotencyKey }`；响应 `200`：`{ sessionId, status: "completed", evidenceId, highestAssistanceLevel, outcome, overallFeedback, strengths, corrections, completedAt }` |

### 配置变更（`.env.example`）

| 环境变量 | 用途 | 默认值 |
| --- | --- | --- |
| `STT_PROVIDER` | 选择 `groq` 或 `siliconflow` | `groq` |
| `STT_BASE_URL` | Groq 或现有 OpenAI 兼容转写地址 | `https://api.groq.com/openai/v1` |
| `STT_API_KEY` | Groq 或现有兼容接口密钥 | 空 |
| `STT_MODEL` | Groq 或现有兼容接口模型 | `whisper-large-v3` |
| `SILICONFLOW_STT_BASE_URL` | 硅基流动转写地址 | `https://api.siliconflow.cn/v1` |
| `SILICONFLOW_API_KEY` | 硅基流动密钥 | 空 |
| `SILICONFLOW_STT_MODEL` | 硅基流动转写模型 | `FunAudioLLM/SenseVoiceSmall` |

服务和 `pnpm eval:stt-verbatim` 使用同一套选择规则。未设置 `STT_PROVIDER` 的部署继续读取既有 `STT_*` 配置。部署时配置选中供应商的密钥，修改选择后重新创建服务端容器。转写适配器仅使用选中供应商的地址、模型和密钥。无效的选择在加载配置时报告。选中的密钥为空时，语音转写返回 `502 STT_PROVIDER_ERROR`，文字陪练仍可用。密钥仅存服务端环境配置。

### 数据模型与迁移（PostgreSQL，`snake_case`）

新增枚举：
- `ConversationSessionStatus`: `active | completed | abandoned`
- `ConversationSpeaker`: `assistant | user`
- `ConversationInputMode`: `voice | text`

新增表与变更：
- `conversation_sessions`：`id`, `user_id`, `lesson_id`, `communication_task_id`, `idempotency_key`, `status`, `partner_role`, `scene_context_zh`, `max_turns` (default `8`), `turn_count` (default `0`), `highest_assistance_level` (`AssistanceLevel`, default `none`), `summary_feedback_json` (nullable), `evidence_id` (nullable), `started_at`, `completed_at` (nullable), `created_at`, `updated_at`；唯一索引 `(user_id, lesson_id, idempotency_key)`；索引 `(user_id, lesson_id, created_at)`。
- `conversation_turns`：`id`, `session_id`, `turn_index`, `speaker`, `text_en`, `translation_zh` (nullable), `input_mode` (nullable), `assistance_level` (nullable), `idempotency_key` (nullable), `stt_duration_ms` (nullable), `coach_hint_json` (nullable), `created_at`；唯一索引 `(session_id, turn_index)`、`(session_id, idempotency_key)`。
- `evidence_records`（增量变更，兼容已有数据）：新增可空列 `conversation_session_id`（外键指向 `conversation_sessions.id`，`onDelete: SetNull`）及唯一索引 `(user_id, conversation_session_id, idempotency_key)`。

## 6. AI 契约

### 能力 A：语音转写（STT Verbatim Adapter）

- **接口抽象**：业务通过 `SttClient` 调用选中的供应商。适配器校验响应的 `text` 后返回转写文本和模型。请求失败时沿用异常矩阵，重试仍发给同一供应商。两种供应商均采用单次 20 秒超时，仅对 429、5xx 或网络抖动重试 1 次。
- **Groq 请求**：向 `${STT_BASE_URL}/audio/transcriptions` 发送 `file`、`model`、`language = "en"`、`temperature = 0`、`response_format = "verbose_json"` 和逐字转写提示。供应商返回音频时长时，将秒转换为毫秒。
- **硅基流动请求**：向 `${SILICONFLOW_STT_BASE_URL}/audio/transcriptions` 发送 `file` 和 `model`。接口以 `{ "text": "…" }` 返回转写结果，服务端响应的 `durationMs` 为 `null`。[硅基流动转写接口](https://docs.siliconflow.cn/docs/api/audio-transcriptions-post)
- **选型实测门禁（`pnpm eval:stt-verbatim`）**：使用 5 条含典型学习者语法错误或中式直译的英文音频。候选供应商须接受客户端使用的 M4A/AAC 录音，并在关键错误形态保留率达到 80% 且经维护者复核后才可启用。允许标点、大小写与轻微口语词差异。达不到门槛时，部署继续使用原配置。

### 能力 B：开场生成与多轮角色回复（Roleplay Turn Generation）

- **上下文输入**：`user_profiles.self_assessed_level`、`scenarios.title`、`lessons`（`title`, `summary`, `preview_expressions_json`）、`communication_tasks`（`goal_description`, `success_criteria`）、本课最新 `lesson_materials` 核心表达（如有，最多取前 8 条）、最近对话历史（全量，最多 16 条消息，超长单条截断至 500 字符），并将用户发言包裹于 `<user_utterance>...</user_utterance>` 防注入。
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
  "overallFeedback": "string (10-260 chars, 中文总评，基于沟通目标达成度先肯定再给重点建议)",
  "strengths": ["string (1-3 条中文亮点，说明做对的沟通动作或自然表达)"],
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
  - 当 `outcome` 为 `partial` 或 `fail` 时，`corrections` 长度必须 `>= 1`；
  - 严禁在 `overallFeedback` 或 `corrections` 中编造发音打分或音标评价；
  - `knowledgeItemId` 若非空必须命中本课有效知识点 ID，否则服务端安全归置为 `null`；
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
- `[auto]` Given 替身 Groq 和硅基流动接口与各自的测试密钥，When 分别使用默认配置和 `STT_PROVIDER=siliconflow` 进行转写，Then 请求命中对应地址、使用对应密钥和 multipart 字段，硅基流动的 `text` 响应被映射为转写文本且 `durationMs` 为 `null`。空文本和供应商错误沿用现有业务错误，未选中的供应商调用次数为 0。
- `[eval]` Given 配置所选供应商的真实密钥后运行 `pnpm eval:stt-verbatim`，When 转写 5 条含典型语法错误或中式直译的英文 M4A/AAC 音频，Then 至少 4 条保留关键错误形态，且经维护者人工复核通过。
- `[eval]` Given 运行 `pnpm eval:voice-roleplay` 执行 6 个陪练回复与任务评估样例，When 真实模型运行完成，Then 100% 通过 Zod Schema 与硬断言（含防注入、无依据不判错、不伪造发音分），并经维护者人工复核。
- `[manual]` Given 在 iOS 模拟器中从课程页进入“语音陪练”，When 完成一次包含语音录音转写（含 1 次故意带语法错误的表达）、原生 TTS 自动播报、使用 1 次渐进提示、1 次文字兜底回复并点击“结束并反馈”的完整沟通任务，Then 转写文本忠实呈现、任务反馈清晰合理，重启 APP 后能恢复上次会话/反馈。

## 8. 待定事项

无。
