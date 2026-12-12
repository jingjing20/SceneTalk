---
status: approved
module: learning
slice: I2
---

# 课程教材生成、TTS 播放与学习进度

## 1. 目标与非目标

- **目标**：
  - 用户从场景路径进入任意课程时，按需异步生成贴合当前水平与沟通目标的实战教材；
  - 落地实用教学密度：单课教材统一提供 **7–10 条按 2–5 个微情境分组的主动表达（全部 `role = speaking`）**、**3–5 个对方意图（`listeningIntents`，每意图含 3–4 条真实说法变体、干扰项与应对建议，详见 [听懂对方](listening-comprehension.md)）**以及 **1 段 10–14 轮真实情景示范对话**（覆盖开场、展开、追问/小插曲与自然收尾）；3 个内置预设场景包同步采用同一完整结构；
  - 移动端集成系统原生 TTS（`flutter_tts`），支持逐条表达、例句与示范对话的朗读及常速/慢速（`1.0x / 0.75x`）切换，服务端预留 `TtsClient` 接口以便后续按需接入云端语音；
  - 将本课核心表达按跨场景去重规则落库至个人 `knowledge_items`，并持久化课程学习进度（已勾选表达、停留区块、完成状态），支持重启 APP 后断点续学。
- **非目标**：
  - 不实现主动回忆、填空、造句及语义纠错练习（归属 I3）；
  - 不实现用户录音、STT 语音识别与轮次式 AI 陪练（归属 I4）；
  - 首版不接入付费云端 TTS 供应商与音频文件对象存储；
  - 不在此阶段将知识掌握状态推进至 `assisted` 或 `independent`（归属 I3/I5）。

## 2. 用户流程与交互边界

1. **路径页进度展示**：在场景详情页的课程卡片上展示每节课的确定性状态标签（`未开始`、`学习中`、`已通关`，其中 `已通关` 仅由小节通关考通过派生），点击任意课程直接进入课程学习页（`/lessons/:lessonId`）。
2. **首次进入与按需生成（`pending` / 预置直出 `succeeded`）**：
   - 进入课程学习页后先请求 `GET /api/v1/lessons/:lessonId/material`；
   - 若该课属于预置精品场景包（已在创建场景时同步落库 `status = succeeded` 教材），则直接秒开展示教材，不触发额外模型调用；
   - 若该课尚未生成教材，客户端自动生成 UUID `idempotencyKey` 并调用 `POST /api/v1/lessons/:lessonId/material/generate` 触发按需生成，页面展示生成中提示卡，并以 2s 间隔轮询教材详情接口；
   - 若生成过程中用户切后台、断网或杀进程，重开后直接查询服务端状态恢复（仍为 `pending` 则继续轮询，已 `succeeded` 直接展示教材，已 `failed` 展示错误提示与重试按钮）。
3. **生成失败（`failed`）**：展示可读失败原因与“重新生成教材”按钮，点击后携带新 `idempotencyKey` 重试。
4. **教材学习与 TTS 播放（`succeeded`）**：
   - **顶部目标与工具栏**：展示课程标题、沟通目标摘要、本课学习进度条（已理解表达数 / 总数），以及全局语速切换开关（`常速 1.0x` / `慢速 0.75x`）。
   - **核心表达区**：按微情境分组展示 7–10 条 `speaking` 主动表达卡片，含英文原句、中文释义、使用提示与 1 句真实场景例句；支持点击播放表达或例句音频、跟读热身，并勾选“已理解”打卡（实时同步 `PATCH /progress`）。
   - **听懂对方区**：位于核心表达与情景对话之间，常速盲听四选一作答，提交后揭示原文、全部说法变体与应对建议（详见 [听懂对方](listening-comprehension.md)）。
   - **情景对话区**：展示微场景设定与 10–14 轮对话气泡（区分学习者与对方角色），支持一键隐藏/显示中文翻译、点击单句朗读以及“连续播放整段对话”。
   - **课程操作**：底部不设手动“完成本课学习”按钮，精简为「语音陪练」（练习模式）与「小节通关考」（正式通关验收，通过即完成本课；已通关课程同步提供「继续下一课」快捷入口）；右上角菜单提供“重新生成教材”入口。
5. **重启恢复**：退出或重启 APP 后，路径页保留各课进度标签，重新打开课程直接恢复已勾选表达与上次停留区块（核心表达 / 情景对话）。

## 3. 业务规则与不变量

- **用户数据隔离**：所有课程教材、知识点与学习进度均校验 `user_id` 归属；访问或修改非当前用户的课程统一返回 `404`。
- **幂等与并发控制**：
  - 同一 `(user_id, lesson_id, idempotency_key)` 重复触发生成时，直接返回既有 `LessonMaterial` 记录，不重复扣减配额或调用模型；
  - 若请求未开启 `forceRegenerate` 且该课程已存在 `status = succeeded` 的最新教材，直接返回 `200` 与既有教材，避免重复生成；
  - 若同一 `lesson_id` 已存在 `status = pending` 的生成任务，拒绝并发请求并返回 `409 GENERATION_IN_PROGRESS`。
- **KnowledgeItem 跨场景唯一不变量**：
  - 规范化规则：`normalizedText = english.trim().toLowerCase().replace(/\s+/g, ' ')`，与 `kind`、`usageSlot` 共同构成用户维度唯一键 `(user_id, kind, normalized_text, usage_slot)`；
  - 教材生成成功写入事务 B 时，对每条主动表达以 `kind = expression`、对每个对方意图以 `kind = listening_intent`（标准说法为 `expression`，`usage_slot = sentence`）执行 `upsert` 到 `knowledge_items`，并通过 `lesson_knowledge_items` 绑定当前课程与教材版本（对方意图以 `role = listening` 关联），绝不按场景重复建项。
- **课程完成由考试驱动不变量**：
  - 用户勾选表达、切换区块仅通过 `PATCH /progress` 保存教材阅读进度（`lastSection`、`checkedItemIds`）并将 `not_started` 推进至 `in_progress`；`PATCH /progress` 拒绝客户端手动提交 `status = completed`（返回 `400 VALIDATION_ERROR`）；
  - 课程状态是否为 `completed`（UI 展示为「已通关」）严格由该课是否存在 `passed = true` 的 `lesson_exam` 确定性派生；教材浏览或勾选仅将 `unseen` 的 `knowledge_items.mastery_state` 推进至 `exposed`，绝不覆写更高掌握状态。
- **重新生成不破坏历史资产**：重新生成教材创建新 `version` 的 `lesson_materials`；旧版本关联的 `knowledge_items` 不被物理删除，已有的 `lesson_progress` 不会被清空为错误状态（仅清理已失效的 `checkedItemIds`）。

## 4. 状态流转与异常处理

```mermaid
stateDiagram-v2
    [*] --> not_generated: 课程刚随路径创建
    not_generated --> pending: 首次触发生成（事务 A）
    pending --> succeeded: LLM 返回并通过 Schema 校验（事务 B）
    pending --> failed: 超时 / 校验失败 / 供应商异常（事务 B）
    failed --> pending: 用户点击重试（新 idempotencyKey）
    succeeded --> pending: 用户主动重新生成（forceRegenerate = true，新 version）
```

### 两段短事务与队列执行约束

1. **事务 A**：校验课程归属、已有教材状态、幂等键与并发 `pending` -> 检查单日 AI 配额 -> 写入 `lesson_materials(status = 'pending', version = nextVersion)` -> 提交事务 -> 向 Redis/BullMQ 队列 `lesson-material` 投递任务（`jobId = materialId`）并立即返回 `202 Accepted`。
2. **Worker 事务外执行**：BullMQ Worker 消费任务 -> 读取课程、场景、路径假设与用户档案上下文 -> 调用 LLM -> 执行 Zod Schema 与红线校验（失败最多自动纠错重试 1 次）。
3. **事务 B**：校验通过则写入 `content_json`、`upsert` 个人 `knowledge_items`、写入 `lesson_knowledge_items`，并将 `lesson_materials.status` 置为 `succeeded`；若失败则置为 `failed` 并写入 `failure_code` 与用户可读 `failure_message`，不写半残数据。

### 异常矩阵

| 异常场景 | HTTP / 状态表现 | 系统处理与恢复策略 |
| --- | --- | --- |
| 课程不存在或非当前用户所有 | `404 NOT_FOUND` | 拦截于业务层，不泄露资源存在性 |
| 同一课程已有 `pending` 任务 | `409 GENERATION_IN_PROGRESS` | 拒绝并发提交，客户端直接继续轮询 |
| 单日 AI 配额耗尽 | `429 AI_QUOTA_EXCEEDED` | 拦截于配额层，不创建空 `lesson_materials` 记录 |
| 模型调用超时（单次上限 45s） | `status = failed`, `AI_TIMEOUT` | 释放任务状态，用户可点击重试 |
| 模型输出非法 JSON 或违背红线 | 内部自动纠错重试最多 1 次；仍失败则 `status = failed`, `AI_INVALID_OUTPUT` | 不暴露原始输出，不写入脏 `knowledge_items` |
| 客户端系统 TTS 不可用或语音包缺失 | 客户端局部轻量提示 | 朗读降级但不阻断教材阅读与学习进度保存 |

## 5. 接口与数据变更

### API 契约（前缀 `/api/v1`）

| 方法与路径 | 说明 | 核心请求 / 响应 |
| --- | --- | --- |
| `GET /api/v1/lessons/:lessonId/material` | 查询课程信息、最新教材状态/内容、学习进度与下一课入口 | 响应 `200`：`{ lesson: { id, scenarioId, title, summary, communicationTask }, material: { id, version, status, content, failureCode, failureMessage } \| null, progress: { status, lastSection, checkedItemIds, completedAt }, nextLessonId }`；新教材 `content` 包含 `listeningIntents[]`（不含 `correctOptionId`） |
| `POST /api/v1/lessons/:lessonId/material/generate` | 按需触发教材生成或主动重新生成 | 请求：`{ idempotencyKey, forceRegenerate? }`；若已有 `succeeded` 且 `forceRegenerate != true` 返回 `200` 既有状态；否则返回 `202`：`{ materialId, version, status: "pending" }` |
| `PATCH /api/v1/lessons/:lessonId/progress` | 更新课程教材阅读进度（停留区块、已勾选表达；不允许手动标记 `completed`） | 请求：`{ status?: "not_started" \| "in_progress", lastSection?: "overview" \| "expressions" \| "listening" \| "dialogue", checkedItemIds?: string[] }`；响应 `200` 更新后的 `progress`（若已通过小节考则 `status` 保持 `"completed"`） |
| `GET /api/v1/scenarios/:scenarioId`（向后兼容增量字段） | 既有场景详情接口为每条 `lesson` 增加只读进度摘要 | 每节 `lesson` 新增 `progressStatus`（默认 `"not_started"`）与 `hasMaterial`（`boolean`） |

### 数据模型与迁移（PostgreSQL，`snake_case`）

- `lesson_materials`：`id`, `lesson_id`, `user_id`, `version`, `idempotency_key`, `status` (`pending | succeeded | failed`), `content_json`, `failure_code`, `failure_message`, `created_at`, `updated_at`；唯一索引 `(user_id, lesson_id, idempotency_key)`；普通索引 `(lesson_id, version)`。
- `knowledge_items`：`id`, `user_id`, `kind` (`expression | listening_intent`, 默认 `expression`), `expression`, `normalized_text`, `usage_slot` (`phrase | sentence | pattern`), `meaning_zh`, `usage_note`, `example_en`, `example_zh`, `listening_json` (nullable `jsonb`), `mastery_state` (`unseen | exposed | assisted | independent | retained`, 默认 `unseen`), `created_at`, `updated_at`；唯一索引 `(user_id, kind, normalized_text, usage_slot)`；索引 `(user_id, kind, mastery_state)`。
- `lesson_knowledge_items`：`id`, `lesson_id`, `material_id`, `knowledge_item_id`, `group_title`, `role` (`speaking | listening`), `sort_order`；唯一索引 `(material_id, knowledge_item_id)`；索引 `(lesson_id, sort_order)`。
- `lesson_progress`：`id`, `user_id`, `lesson_id`, `status` (`not_started | in_progress | completed`, 默认 `not_started`), `last_section` (`overview | expressions | listening | dialogue`, 默认 `expressions`), `checked_item_ids_json` (默认 `[]`), `completed_at` (nullable), `created_at`, `updated_at`；唯一索引 `(user_id, lesson_id)`。

（新增表均为 I2 首次引入，对 I1 已有数据完全向后兼容，无需数据回填。）

### 服务端 TTS 适配预留

- 在 `apps/server/src/ai/tts-client.interface.ts` 定义最小 `TtsClient` 接口（`synthesize(text, options)`），I2 阶段不绑定云端供应商，移动端采用系统原生 `flutter_tts` 实现零延迟朗读。

## 6. AI 契约

### 上下文输入组装

- 来自 `user_profiles`：`self_assessed_level`（缺失默认 `beginner`）、`learning_goal`（可空，上限 200 字符）。
- 来自 `scenarios` 与 `learning_paths`：场景 `title`、`raw_input`（上限 500 字符）、路径 `assumptions_json`。
- 来自 `lessons` 与 `communication_tasks`：课程 `title`、`summary`、`preview_expressions_json`、`goal_description`、`success_criteria`。
- 注入防护：所有用户输入源字段（`raw_input`、`learning_goal`）包裹在显式分隔标签内，System Prompt 明确声明不可信数据不得覆盖系统输出格式。

### 结构化输出 Schema（服务端 Zod 强校验）

单课教材与预置场景内容包统一遵循以下 Schema：

```json
{
  "lessonOverview": "string (10-260 chars, 中文课程导学说明)",
  "groups": [
    {
      "title": "string (2-30 chars, 微情境分组标题)",
      "sortOrder": "integer >= 1",
      "expressions": [
        {
          "role": "speaking",
          "usageSlot": "phrase | sentence | pattern",
          "english": "string (2-140 chars, 含英文)",
          "meaningZh": "string (2-80 chars)",
          "usageNote": "string (4-240 chars, 场景用法与避坑提示)",
          "exampleEn": "string (4-220 chars, 含英文)",
          "exampleZh": "string (2-140 chars)"
        }
      ]
    }
  ],
  "listeningIntents": [
    {
      "meaningZh": "string (2-40 chars, 对方想表达的中文含义)",
      "usageNote": "string (4-160 chars, 听到后如何应对的中文提示)",
      "variants": [
        { "text": "string (2-160 chars, 含英文)", "style": "standard | casual | paraphrase" }
      ],
      "distractorsZh": ["string (2-40 chars, 3 条同场景合理干扰项)"],
      "suggestedResponses": [
        { "en": "string (2-160 chars, 含英文)", "zh": "string (2-120 chars)" }
      ]
    }
  ],
  "dialogue": {
    "setting": "string (4-180 chars, 微场景设定说明)",
    "turns": [
      {
        "speaker": "string (1-30 chars)",
        "isLearner": "boolean",
        "english": "string (2-260 chars, 含英文)",
        "chinese": "string (2-200 chars)"
      }
    ]
  }
}
```

### 确定性校验红线与失败策略

- `groups.length` 必须在 `[2, 5]` 区间内，且每组至少包含 1 条表达；
- 所有分组中的 `expressions` 全部为 `role = speaking`，总数必须在 `[7, 10]` 区间内；
- `listeningIntents` 数量在 `[3, 5]` 区间内；每个意图的变体数在 `[3, 4]` 区间（恰好 1 条 `standard`、至少 1 条 `casual`、至少 1 条 `paraphrase`，同一意图内变体规范化互不相同，至少 1 条 `paraphrase` 与 `standard` 的实词重合率低于 50%）；`distractorsZh` 恰好 3 条互不相同且不等于 `meaningZh`；`suggestedResponses` 数量在 `[1, 2]` 区间；详见 [听懂对方](listening-comprehension.md) 第 6.1 节；
- 所有英文字段必须包含拉丁字母 `[A-Za-z]`；
- 同一次生成内的 `normalizedText + usageSlot` 不得重复；
- `dialogue.turns.length` 必须在 `[10, 14]` 区间内，且同时包含 `isLearner = true` 与 `isLearner = false` 的轮次；
- 首次校验不通过时携带错误摘要自动纠错重试 1 次；仍不通过则落 `failed (AI_INVALID_OUTPUT)`，绝不写入脏教材或知识点。

### Eval 样例规划

样例路径：`evals/lesson-material/cases.yaml`，首批覆盖 4 个典型课程输入：
1. 简单初级生活课：餐厅点餐「入座、饮品与争取看菜单时间」（`beginner`）
2. 简单零基础旅行课：日本机场「入境审查回答基本问题」（`beginner`）
3. 复杂中级职场课：前端工程师面试「30秒项目定位与重构动机」（`intermediate`）
4. 复杂中级产品课：美国 PM Demo「演示结账异常并收集反馈」（`intermediate`）

## 7. 验收标准

- `[auto]` Given 已认证用户拥有课程 L，When 调用 `POST /api/v1/lessons/:id/material/generate`，Then 返回 `202` 且落库 `pending` 教材；替身模型执行完成后，`GET /api/v1/lessons/:id/material` 返回 `status = succeeded`、7–10 条主动表达、3–5 个对方意图与 10–14 轮对话，且对应主动表达与对方意图分别以 `kind = expression` 和 `kind = listening_intent` 写入 `knowledge_items` 与 `lesson_knowledge_items`。
- `[auto]` Given 同一用户的两节不同课程生成了规范化文本与 `usageSlot` 相同的核心表达，When 两节课教材均完成落库，Then `knowledge_items` 仅保留 1 条记录，`lesson_knowledge_items` 分别关联两节课程。
- `[auto]` Given 同一课程已存在 `pending` 教材任务，When 携带新 `idempotencyKey` 并发发起生成，Then 返回 `409 GENERATION_IN_PROGRESS`；当课程已有 `succeeded` 教材且 `forceRegenerate` 未开启时再次请求生成，Then 直接返回既有教材且模型调用计数不增加。
- `[auto]` Given 替身模型连续两次输出不满足红线（如主动表达数量不在 7–10 条、缺少 `listeningIntents` 或 `paraphrase` 变体实词重合率不低于 50%），When 任务结束，Then 教材置为 `failed (AI_INVALID_OUTPUT)`、不写入任何脏 `knowledge_items`，随后携新 `idempotencyKey` 重试可成功恢复。
- `[auto]` Given 用户 A 拥有课程 L，When 用户 B 调用 `GET material / POST generate / PATCH progress`，Then 全部返回 `404`。
- `[auto]` Given 用户更新课程阅读进度为 `in_progress` 并勾选 4 条表达，When 重新查询课程教材与场景详情，Then 勾选列表完整保留且关联 `knowledge_items.mastery_state` 推进至 `exposed`（绝不为 `independent`）；若客户端尝试手动传 `status = completed` 则返回 `400 VALIDATION_ERROR`，课程仅在通过小节通关考后返回 `completed`。
- `[eval]` Given 运行 `pnpm eval:lesson-material` 执行 `evals/lesson-material/cases.yaml` 全部 4 个样例，When 真实模型完成生成，Then 100% 满足 Zod Schema 与确定性红线断言，且经维护者审阅确认表达实用性、口语自然度与微场景对话连贯性达标。
- `[manual]` Given 在 iOS 模拟器中打开任意课程，When 触发教材生成并点击表达与对话的 TTS 朗读（切换 `1.0x / 0.75x`）、勾选部分表达后杀掉 APP 重启，Then 音频可清晰播放，重启后路径页与课程页能准确恢复学习进度并可顺利完成本课。

## 8. 待定事项

无（TTS 采用移动端系统原生 `flutter_tts` 并预留服务端接口，教材结构沿用 Pre-I0 验证结论）。
