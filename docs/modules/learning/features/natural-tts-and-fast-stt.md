---
status: approved
module: learning
slice: I7
---

# 自然人声 TTS（双层缓存与原生降级）与低延迟 STT 升级

## 1. 目标与非目标

- **目标**：
  - 将硅基流动默认语音转写模型 `SILICONFLOW_STT_MODEL` 从 `FunAudioLLM/SenseVoiceSmall` 升级为 `Qwen/Qwen3-ASR-1.7B`（实测 5/5 逐字忠实保留、平均耗时约 184ms），显著消除语音陪练、通关考、教材跟读与每日复习中的识别长尾等待；
  - 服务端落地 `TtsClient` 适配器（`SiliconFlowTtsClient`，调用硅基流动 `/audio/speech`，默认 `FunAudioLLM/CosyVoice2-0.5B` / `FunAudioLLM/CosyVoice2-0.5B:anna`），提供统一语音合成接口 `POST /api/v1/speech/synthesize`，内置输入校验、独立单日 TTS 配额保护（与核心 LLM/STT 配额隔离）与 Redis 二进制音频缓存（TTL 7 天，命中不重复计费）；
  - 移动端引入轻量音频播放依赖 `audioplayers`，升级共享的 `TtsService` 为「本地文件缓存（0ms）-> 服务端自然人声合成 -> 异常/超时静默降级 `FlutterTts`」三级播报策略，并在对话连播时后台预取下一句，让教材、跟读、陪练、通关考与复习 5 处朗读无感升级为自然人声。
- **非目标**：
  - 不实现实时双工语音流、流式打断或 WebSocket 音频传输；
  - 不引入云端对象存储（OSS/S3）持久化音频资产；
  - 不在移动端新增多音色选择商城或语音克隆功能（模型与音色统一由服务端环境变量控制）；
  - 不修改数据库表结构或新增 Prisma 迁移。

## 2. 用户流程与交互边界

本切片保持所有业务页面（教材、跟读、陪练、通关考、每日复习）的既有交互与入口 100% 不变：

1. **首次点击朗读或自动播报**：
   - `TtsService` 先按 `sha256(text + speed)` 查询本地临时缓存目录；
   - 未命中时携带 JWT 调用 `POST /api/v1/speech/synthesize`（客户端超时 8s）获取 MP3，写入本地缓存后通过 `audioplayers` 播报。
2. **二次及以上重复播放**：
   - 直接命中本地 MP3 缓存文件，0ms 即时播报、不发网络请求、不消耗配额。
3. **倍速切换（`1.0x / 0.75x`）**：
   - `SpeechSpeed.normal` 对应服务端 `speed = "normal"`（`1.0`），`SpeechSpeed.slow` 对应 `speed = "slow"`（`0.8`）；不同语速独立缓存，保持自然语调不失真。
4. **示范对话连播预取**：
   - `playSequence` 播放第 `i` 句期间，后台静默预拉第 `i + 1` 句至本地缓存，缩短句间等待停顿。
5. **中断与防叠音**：
   - 用户点击另一句、点击停止、开始录音、切后台或退出页面时，递增 `_playbackSession`，立刻停止 `audioplayers` 与 `FlutterTts`，丢弃在途下载回调，杜绝叠音或幽灵播报。
6. **静默降级**：
   - 离线、超时（8s）、未配置 `SILICONFLOW_API_KEY`、配额耗尽（`429`）或播放器异常时，自动回退系统原生 `FlutterTts` 朗读，绝不弹出阻塞报错打断学习。

## 3. 业务规则与不变量

- **鉴权与输入护栏**：
  - `POST /api/v1/speech/synthesize` 必须通过 JWT 鉴权；
  - `text` 经 `trim()` 后长度须在 **1–500 字符**之间，非法输入返回 `400 VALIDATION_ERROR`，不调上游、不扣配额；
  - `speed` 仅允许 `normal | slow`（默认 `normal`），分别映射至上游参数 `1.0` / `0.8`。
- **双层缓存与配额不变量**：
  - 服务端 Redis 缓存键：`scenetalk:tts:v1:${sha256(model + '|' + voice + '|' + speed + '|' + text)}`，值存 Base64 编码音频，TTL **7 天**；单条音频超过 **1 MB** 时跳过写入 Redis，避免挤占内存；
  - 命中服务端 Redis 缓存时直接返回 `200 audio/mpeg`（响应头 `X-Tts-Cache: hit`），**绝不消耗 TTS 配额**；仅缓存未命中触发上游合成前扣减独立 TTS 单日配额（`TTS_DAILY_REQUEST_LIMIT`，Redis 键 `scenetalk:tts:quota:<UTC_DATE>`），绝不占用 `AI_DAILY_REQUEST_LIMIT` 核心 LLM/STT 配额，避免朗读挤瘫陪练与评测；
  - 移动端本地缓存目录：`<TemporaryDirectory>/scenetalk_tts_cache/`，最多保留 **120** 个音频文件，超限时按最后修改时间清理最旧文件。
- **隐私、日志与权威状态隔离**：
  - 日志仅记录 `provider`、`model`、`speed`、`textLength`、`cache`、`latencyMs` 与状态码，绝不打印 `SILICONFLOW_API_KEY`；
  - 语音合成纯属无状态播放能力，不写入任何数据库表，不影响 `KnowledgeItem`、`EvidenceRecord` 或 `MasteryState`。

## 4. 状态流转与异常处理

- **执行模式**：同步 REST 请求，直接返回二进制 `audio/mpeg` 响应体，不引入 BullMQ 队列、不涉及数据库事务。

### 异常矩阵

| 异常场景 | HTTP / 状态表现 | 系统处理与恢复策略 |
| --- | --- | --- |
| 文本为空、超过 500 字或 `speed` 非法 | `400 VALIDATION_ERROR` | 拦截于 API 边界，不调 TTS、不扣配额 |
| 未登录或 Token 无效 | `401 UNAUTHORIZED` | 客户端静默降级至原生 `FlutterTts` |
| 单日 TTS 配额耗尽 | `429 TTS_QUOTA_EXCEEDED` | 拦截于配额层，不影响核心 LLM/STT 配额，客户端静默降级至原生 `FlutterTts` |
| `SILICONFLOW_API_KEY` 为空或上游返回非 2xx / 空音频 | `502 TTS_PROVIDER_ERROR` | 记录脱敏告警日志，客户端静默降级至原生 `FlutterTts` |
| 上游合成超时（12s）或客户端等待超时（8s） | `504 TTS_TIMEOUT` / 客户端超时 | 不重试避免拖慢体感，客户端立即降级至原生 `FlutterTts` |
| Redis 读写异常 | 降级跳过缓存 | 记录告警日志，继续走实时合成，不阻断播报 |

## 5. 接口与数据变更

### API 契约（前缀 `/api/v1`，需 JWT 鉴权）

| 方法与路径 | 说明 | 核心请求 / 响应 |
| --- | --- | --- |
| `POST /api/v1/speech/synthesize` | 合成单句自然人声英文音频（带 7 天 Redis 缓存） | 请求 JSON：`{ text: string (1..500), speed?: "normal" \| "slow" }`<br>响应 `200`：`Content-Type: audio/mpeg`，Body 为 MP3 二进制流；Header 含 `X-Tts-Cache: hit \| miss`、`Cache-Control: private, max-age=604800` |

### 配置变更（`.env.example`、`deploy/.env.example`、`compose.yaml`）

| 环境变量 | 用途 | 默认值 |
| --- | --- | --- |
| `SILICONFLOW_STT_MODEL` | 硅基流动语音转写模型（升级低延迟默认值） | `Qwen/Qwen3-ASR-1.7B` |
| `SILICONFLOW_TTS_BASE_URL` | 硅基流动语音合成地址 | `https://api.siliconflow.cn/v1` |
| `SILICONFLOW_TTS_MODEL` | 硅基流动语音合成模型 | `FunAudioLLM/CosyVoice2-0.5B` |
| `SILICONFLOW_TTS_VOICE` | 硅基流动预设人声 | `FunAudioLLM/CosyVoice2-0.5B:anna` |
| `TTS_DAILY_REQUEST_LIMIT` | 独立 TTS 单日合成配额上限（与核心 AI 配额隔离，0 表示禁用） | `500` |

复用现有 `SILICONFLOW_API_KEY`，线上 `.env.production` 无需新增密钥即可直接生效。

### 移动端依赖变更

- `apps/mobile/pubspec.yaml` 新增 `audioplayers`（仅用于播放服务端下发的本地缓存 MP3 文件）。

### 数据模型与迁移

无。本切片不新增或修改任何数据库表、列或索引。

## 6. AI 契约

### 能力 A：低延迟忠实语音转写（STT）

- 默认模型由 `FunAudioLLM/SenseVoiceSmall` 切换为 `Qwen/Qwen3-ASR-1.7B`，沿用 `OpenAiCompatibleSttClient` 的 `file + model` 请求格式与 20s 超时/1 次瞬态重试策略。
- 实测门禁：执行 `pnpm eval:stt-verbatim` 跑通 `evals/stt-verbatim/cases.yaml` 全部 5 条防自动纠错样例，要求保留率 >= 80% 且经维护者复核。

### 能力 B：自然人声语音合成（TTS）

- 通过 `TTS_CLIENT_TOKEN` 注入 `SiliconFlowTtsClient`（实现既有 `TtsClient` 接口），向 `${SILICONFLOW_TTS_BASE_URL}/audio/speech` 发送 `{ model, input: text, voice, response_format: "mp3", speed }`；
- 单次超时 **12 秒**、不重试（超时直接由客户端降级原生 TTS 保证响应速度）；校验响应状态 `200` 且返回非空音频字节流；
- 本能力为纯语音合成，不涉及 LLM 结构化文本输出，无需独立 `eval` 套件，由真机 `[manual]` 听感验收。

## 7. 验收标准

- `[auto]` Given `SiliconFlowTtsClient` 收到合法文本与配置，When 调用 `synthesize`，Then 请求命中 `${SILICONFLOW_TTS_BASE_URL}/audio/speech`、携带 `Authorization: Bearer ...` 与 `{ model, input, voice, response_format: "mp3", speed }`，返回 MP3 字节流；当 Key 为空、上游返回非 2xx、空响应或超时时抛出稳定 `TtsProviderError` / `TtsTimeoutError` 且日志不泄露 Key。
- `[auto]` Given `SpeechService` 收到相同 `text` 与 `speed` 的连续两次合成请求，When 第一次未命中 Redis 缓存、第二次命中缓存，Then 第一次扣减 1 次独立 TTS 配额（不消耗核心 LLM/STT 配额）并写入缓存返回 `cache: "miss"`，第二次直接返回缓存音频且 `TtsClient` 调用次数仍为 1、配额调用次数仍为 1；空文本或超 500 字返回 `400 VALIDATION_ERROR`。
- `[auto]` Given 本切片全部代码修改完成，When 执行 `pnpm check` 与 `pnpm build:server`，Then 服务端类型检查、全部单测与 Flutter 静态分析均 0 错误通过。
- `[eval]` Given 默认 `SILICONFLOW_STT_MODEL=Qwen/Qwen3-ASR-1.7B`，When 执行 `pnpm eval:stt-verbatim`，Then 5 条逐字防纠错样例保留率 >= 80%（目标 5/5）并刷新评测报告。
- `[manual]` Given 真机打开课程教材、跟读面板、语音陪练、小节通关考与每日复习，When 触发朗读、倍速切换、示范对话连播、连续点切新句与录音打断，Then 全部输出自然人声、同句二次播放瞬时出声、切换与录音无叠音；断开服务端后自动静默降级为系统朗读；语音陪练与考试的识别耗时明显缩短。

## 8. 待定事项

无。
