---
status: approved
module: learning
slice: I6
---

# 教材跟读热身与每日复习语音化

## 1. 目标与非目标

- **目标**：
  - 将服务端语音转写校验、配额控制、忠实转写调用与错误映射收拢为统一的 `SpeechTranscriptionService`（位于 `apps/server/src/ai/`），供 `Conversation`、`Learning` 与 `Review` 模块复用，避免跨模块重复实现；
  - 在课程教材页（`LessonLearningScreen`）为「开口表达（`speaking`）」及「示范对话」中的学习者台词（`isLearner = true`）提供轻量**跟读热身**：先听原句 -> 开口复述 -> 忠实转写并给出确定性逐词对照高亮（命中 / 漏词 / 多余词），降低初学者从“看懂”到“进语音陪练/通关考”的开口门槛；
  - 在每日复习页（`ReviewQueueScreen`）将默认作答方式升级为**语音作答**（录音 -> 忠实转写 -> 只读确认/重录 -> 提交既有语义评测），同时保留静音环境文字输入兜底，使复习形态与真实口语输出一致。
- **非目标**：
  - 不接入付费云端 TTS 或音频对象存储（归属 V0.2 后续切片）；
  - 不提供音素级/声调级发音打分，严禁基于转写文本伪造“发音分数”；
  - 教材跟读热身不写入 `evidence_records` 或 `error_records`，不推动 `knowledge_items.mastery_state` 或 `lesson_progress.status`；
  - 不变更数据库表结构或新增 Prisma 迁移。

## 2. 用户流程与交互边界

### 流程 A：教材跟读热身（`LessonLearningScreen`）

1. **入口**：每张 `speaking` 核心表达卡与示范对话中 `isLearner = true` 的台词旁增加轻量「跟读」按钮；点击弹出底部跟读面板（展示目标英文句、中文释义、听原句按钮与当前语速 `1.0x / 0.75x`）。
2. **听与录**：
   - 用户可先点击「听原句」播放 TTS，再点击「开始跟读」录音（`m4a` AAC，单句上限 30 秒）；开始录音前自动停止正在播放的 TTS；
   - 点击停止录音后，展示「正在识别并核对...」加载态，向服务端发起单次 `POST /api/v1/lessons/:lessonId/shadowing/check`。
3. **逐词对照反馈**：
   - 返回后展示用户忠实转写文本（`transcript`）与目标句逐词高亮条：命中词呈绿色、漏说或偏离词呈红色并列出缺失词提示；
   - 按覆盖率展示中性热身提示（如 `isCloseMatch = true` 提示「这句已经说顺了」，否则提示「漏了几个词，听一遍再试」），绝不展示百分制发音评分；
   - 提供「听原句」与「再读一遍」按钮，不打断原有教材浏览与对话连播。
4. **失败与恢复**：STT 空转写、超时或网络失败时在面板内展示明确错误与「重试识别 / 重录」按钮（保留临时录音文件直到用户重录或关闭面板），不产生任何脏数据。

### 流程 B：每日复习语音作答（`ReviewQueueScreen`，按资产类型分支）

1. **按类型分支**：每日复习中的 `kind = expression` 条目走以下语音/文字表达复验流程；`kind = listening_intent`（对方意图）不走语音转写与语义评测流程，不显示录音按钮与文字输入框，转而走盲听四选一听力复验（详见 [听懂对方](listening-comprehension.md) 第 2.2 节）。
2. **默认语音作答态（仅 `expression`）**：生成变化语境复习题后，作答区默认显示语音录制按钮（「点击开始说话」，上限 60 秒）与右侧「文字输入」切换图标；上方三档渐进辅助（「关键词提示」「看参考表达」）交互与规则保持完全不变。
3. **转写确认态**：停止录音后调用 `POST /api/v1/review/items/:knowledgeItemId/transcribe`；成功后以只读卡片展示转写英文文本，提供「重录」与「确认提交」按钮；点击「确认提交」调用既有 `POST /api/v1/review/items/:knowledgeItemId/attempts` 完成语义纠错与掌握度派生。
4. **文字输入兜底**：静音或不方便说话时点击键盘图标切回既有 `TextField` +「提交复验」，行为与 I5 完全一致。
5. **失败与恢复**：转写失败时保留当前临时录音，面板内显示错误并提供「重试识别」或切换文字输入；提交评测失败时保留当前转写文本并复用 `idempotencyKey` 重试，不重复写入证据。

## 3. 业务规则与不变量

- **用户数据与资源归属隔离**：
  - `POST /api/v1/lessons/:lessonId/shadowing/check` 校验 `lessonId` 为合法 UUID 且属于当前用户未归档课程及未归档场景；否则返回 `404 NOT_FOUND`。
  - `POST /api/v1/review/items/:knowledgeItemId/transcribe` 校验 `knowledgeItemId` 为合法 UUID 且属于当前用户；否则返回 `404 NOT_FOUND`。若目标条目为 `kind = listening_intent`，直接返回 `409 KNOWLEDGE_KIND_MISMATCH` 且不调用 STT、不扣配额。
- **类型隔离**：跟读热身仅作用于 `kind = expression` 的主动表达与学习者示范台词，不作用于对方意图（`listening_intent`）。
- **音频隐私与配额护栏**：
  - 统一由 `SpeechTranscriptionService` 校验音频非空、大小不超过 **5 MB**、格式属于 `m4a / mp4 / wav / mp3 / webm / aac`；
  - 音频仅存于内存缓冲区转发至 `SttClient`，请求结束立即释放，严禁写入磁盘、数据库或常规日志；
  - 每次有效转写计入 `AiQuotaService` 单日配额保护。
- **确定性逐词对齐规则（`compareShadowingTranscript(targetText, transcript)` 纯函数）**：
  - 规范化：转小写、展开有限白名单英文常见缩略（如 `i'm -> i am`、`don't -> do not`、`can't -> cannot`、`won't -> will not`、`it's -> it is`、`that's -> that is`、`we're -> we are`、`you're -> you are`、`i'll -> i will`、`i'd -> i would`、`let's -> let us`、`isn't -> is not`、`aren't -> are not`、`haven't -> have not`），去除标点后按空白分词；
  - 目标词展示保留原始可读词形（用于前端展示），对齐计算基于展开后的规范词序列执行 LCS（最长公共子序列）匹配：
    - 目标句中的每个原始词若其对应展开词全部命中 LCS，标记 `status = 'matched'`，否则标记 `status = 'missing'`；
    - 转写文本中未匹配 LCS 的规范词收集至 `extraWords`；
    - `matchRatio = round(matchedTargetWords / totalTargetWords, 2)`；
    - `isCloseMatch = matchRatio >= 0.85`。
- **权威状态严格隔离**：
  - 跟读热身接口严格只读校验，不写 `evidence_records`、`error_records`、`knowledge_items` 或 `lesson_progress`；
  - 复习语音转写接口无状态不改库；复习证据写入与 `MasteryState` 派生继续完全复用 I5 既有规则（使用 `hint` 或 `full_reference` 绝不升至 `independent`）。

## 4. 状态流转与异常处理

- **执行模式**：两个新增接口单次耗时 0.5–5s，采用**同步 REST 请求 + 无事务外部 STT 调用**，不引入 BullMQ 队列；严禁在 STT 调用期间持有数据库事务。

### 异常矩阵

| 异常场景 | HTTP / 状态表现 | 系统处理与恢复策略 |
| --- | --- | --- |
| 录音文件为空、格式不支持或超过 5 MB | `400 VALIDATION_ERROR` | 拦截于 `SpeechTranscriptionService`，不调 STT、不扣配额 |
| `shadowing/check` 缺少 `targetText` 或超过 300 字符 / 无英文词 | `400 VALIDATION_ERROR` | 拦截于边界校验，不调 STT、不扣配额 |
| 课程或知识点不存在 / 非当前用户所有 / 已归档 | `404 NOT_FOUND` | 拒绝访问，不调 STT、不扣配额 |
| 单日 AI 配额耗尽 | `429 AI_QUOTA_EXCEEDED` | 拦截于 `AiQuotaService`，不调 STT |
| STT 返回空文本（静音或杂音） | `422 STT_EMPTY_TRANSCRIPT` | 提示「未识别到清晰英文语音，请重录后再试」 |
| STT 供应商超时（20s） | `504 STT_TIMEOUT` | 客户端保留临时录音，支持直接点击「重试识别」 |
| STT 供应商异常或网络失败 | `502 STT_PROVIDER_ERROR` | 提示重试；复习页支持直接切换文字兜底 |

## 5. 接口与数据变更

### API 契约（前缀 `/api/v1`，需 JWT 鉴权）

| 方法与路径 | 说明 | 核心请求 / 响应 |
| --- | --- | --- |
| `POST /api/v1/lessons/:lessonId/shadowing/check` | 教材单句跟读转写与确定性逐词对照 | 请求：`multipart/form-data`（`audio`: 音频文件，`targetText`: 目标英文句 1–300 字）<br>响应 `200`：`{ targetText, transcript, durationMs, model, matchRatio, isCloseMatch, tokens: [{ text, status: "matched" \| "missing" }], missingWords: string[], extraWords: string[] }` |
| `POST /api/v1/review/items/:knowledgeItemId/transcribe` | 每日复习语音转写（无状态不改库） | 请求：`multipart/form-data`（`audio`: 音频文件）<br>响应 `200`：`{ transcript, durationMs, model }` |
| `POST /api/v1/conversations/:sessionId/transcribe` | 既有陪练/考试转写接口（内部切换复用 `SpeechTranscriptionService`） | 请求与响应协议 100% 保持不变 |

### 数据模型与迁移

无。本切片不新增或修改任何数据库表、列或索引，与现有数据完全兼容。

## 6. AI 契约（非 AI 功能填“无”）

- **上下文输入组装**：不新增 LLM Prompt。语音转写统一复用 I4 既有 `SttClient`（`language = 'en'`，音频缓冲区内存透传）。
- **结构化输出 Schema**：无新增 LLM 输出 Schema；跟读对齐由服务端确定性纯函数产出固定 JSON 结构。
- **确定性校验与失败策略**：音频格式/大小前置校验；STT 空转写拦截为 `422`，超时/上游失败不重试重复扣配额（沿用 `OpenAiCompatibleSttClient` 既有 1 次短暂网络/5xx 重试策略）。
- **Eval 样例**：沿用既有 `evals/stt-verbatim/cases.yaml`（硅基流动 SenseVoiceSmall 5/5 已实测通过），本切片不修改 STT 转写参数，无需新增独立 eval 套件。

## 7. 验收标准

- `[auto]` Given `compareShadowingTranscript` 接收目标句 `"I'm here for sightseeing."` 与转写 `"I am here for sightseeing"`，When 执行确定性词级对齐，Then `matchRatio === 1`、`isCloseMatch === true`、`missingWords` 为空且所有展示词状态为 `matched`。
- `[auto]` Given 目标句 `"Could I get a table for two, please?"` 与漏词/替词转写 `"Can I get table for two"`，When 执行确定性词级对齐，Then 漏词与未匹配词准确标记为 `missing`、多余词记录在 `extraWords`，且 `isCloseMatch === false`。
- `[auto]` Given `SpeechTranscriptionService` 收到超 5MB 文件、不支持扩展名、STT 空转写或 STT 超时，When 调用转写，Then 分别返回 `400 VALIDATION_ERROR`、`422 STT_EMPTY_TRANSCRIPT`、`504 STT_TIMEOUT`，且非法文件不消耗 `AiQuotaService` 配额。
- `[auto]` Given 用户 B 调用用户 A 的课程 `shadowing/check` 或知识点 `review/items/:id/transcribe`，When 服务端校验归属，Then 统一返回 `404 NOT_FOUND` 且不调用 `SttClient`；合法跟读请求返回 `200` 且不写任何数据库记录。
- `[auto]` Given 本切片全部代码修改完成，When 执行 `pnpm check` 与 `pnpm build:server`，Then 服务端类型检查、全部单测与 Flutter 静态分析均 0 错误通过。
- `[manual]` Given 真机打开任意已生成教材的课程，When 点击开口表达卡或示范对话学习者句旁的「跟读」并复述（含刻意漏说 2 个词的测试），Then 能展示忠实转写与红/绿逐词高亮，且不出现伪造发音评分、不改动课程完成态或知识点掌握度。
- `[manual]` Given 真机进入每日复习页并开始一条待复习表达，When 默认使用语音作答并确认提交，Then 成功走通语义纠错与掌握度跃迁；切换右侧键盘按钮可正常使用文字兜底；静音录音可看到友好提示并重录。

## 8. 待定事项

无。
