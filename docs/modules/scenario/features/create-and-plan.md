---
status: approved
module: scenario
slice: I1
---

# 场景创建与路径生成

## 1. 目标与非目标

- **目标**：
  - 支持用户从高频预设场景快速起步，或用自然语言描述任意真实需求创建自定义场景；
  - 面对极短输入（如“餐厅点餐”）时不强行弹窗反问，由 AI 亮明默认假设并直接生成可审阅的学习路径；
  - 支持用户在开始学习前删减、重排课程或补充说明后重新生成路径；
  - 保障长耗时生成（5–30s）在移动端切后台、弱网断连或失败场景下状态可恢复、不重复扣费。
- **非目标**：
  - 不生成单课详细教材内容与音频（归属 I2）；
  - 不实现多轮对话式需求澄清向导；
  - 不支持上传简历、PDF 等外部文件（归属 V0.4）；
  - 不结合个人知识库历史掌握度动态跳过课程（归属 V0.4）。

## 2. 用户流程与交互边界

1. **场景入口页**：展示用户已有场景列表（带当前路径状态标签、学习进度与下一课提示）、首版 3 个高频预设快捷入口（`餐厅点餐`、`酒店入住`、`景点与交通购票`，点击预填或一键触发）与“创建自定义场景”按钮。
2. **创建与提交**：用户输入自然语言场景描述（2–500 字符），点击“生成学习路径”，客户端生成 UUID 作为 `idempotencyKey` 并提交请求。
3. **生成中（`pending`）**：页面展示生成进度提示，客户端按固定间隔（建议 2s）轮询场景详情接口；此时用户切后台、杀进程或断网后重新打开该场景，直接读取服务端状态恢复展示（仍为 `pending` 则继续轮询，已 `succeeded` 直接展示路径，已 `failed` 展示错误提示与重试按钮）。
4. **审阅与微调（`succeeded`）**：展示场景标题、AI 亮明的 2–3 条默认假设（场景定位、能力假设、范围说明）以及课程列表（简单场景平铺 3–5 节课程；复杂场景按模块分组）；用户可拖动调整课程顺序、删除不需要的课程，或填写补充要求点击“重新生成”。
5. **进入学习**：点击任意课程进入课程详情（I2 入口）。

## 3. 业务规则与不变量

- **用户数据隔离**：所有场景、路径、模块、课程和沟通任务记录均绑定 `user_id`；查询或修改非当前用户资源统一返回 `404`，不泄露资源存在性。
- **预设与自定义统一模型（含预置精品课程包）**：预设场景默认内置按实用入门（`beginner`）水平精编的完整学习路径与各课教材；当用户基于预设且未修改默认描述直接创建时，服务端在单次短事务内直接同步实例化落库为 `status = succeeded`（同时预写入各课 `lesson_materials` 并按跨场景去重规则 `upsert` 至个人 `knowledge_items`），不进队列、不消耗 AI 配额，进场景与进课程均零等待秒开；主动练习仍按需实时生成。若用户修改了预设描述，或在场景详情页点击“重新生成”，则走与自定义场景完全相同的异步 AI 路径规划流程。预设创建后的表结构、进度与前端页面与自定义场景完全统一。
- **简单与复杂场景层级兼容**：简单场景省略 `LearningModule`（数据库 `lessons.module_id = NULL`）；复杂场景由 `learning_modules` 分组组织 `lessons`。
- **幂等与并发控制**：
  - 同一 `(user_id, scenario_id, idempotency_key)` 重复提交时，直接返回已存在的 `LearningPath` 状态，不重复调用模型；
  - 同一 `Scenario` 存在 `status = pending` 的路径任务时，拒绝并发发起新的生成请求，返回 `409 GENERATION_IN_PROGRESS`。
- **历史学习记录保护**：重新生成路径创建新 `version` 的 `LearningPath`；微调路径删除课程或通过 `DELETE /api/v1/scenarios/:scenarioId` 删除场景时均采用软归档（写入 `archived_at`），禁止级联物理删除历史记录——已积累的个人知识点（`KnowledgeItem`）、作答证据（`EvidenceRecord`）、错题记录（`ErrorRecord`）及复习页来源课名完整保留；已删除场景从列表移除且所有详情/修改/课程访问统一返回 `404`。

## 4. 状态流转与异常处理

```mermaid
stateDiagram-v2
    [*] --> pending: 创建场景或触发重新生成（事务 A）
    pending --> succeeded: LLM 返回并通过 Schema 校验（事务 B）
    pending --> failed: 超时 / 校验失败 / 供应商异常（事务 B）
    failed --> pending: 用户触发重新生成（携带新 idempotencyKey）
    succeeded --> pending: 用户补充要求并重新生成（生成新 version）
```

### 两段短事务与队列执行约束

1. **事务 A**：校验权限与幂等键 -> 写入 `scenarios`（新建时）与 `learning_paths(status = 'pending')` -> 提交事务 -> 向 Redis/BullMQ 投递路径生成任务（以 `pathId` 为 `jobId` 天然防重）并立即返回 `202 Accepted`。
2. **Worker 事务外执行**：BullMQ Worker 消费任务 -> 组装上下文 -> 调用 LLM -> 执行运行时 Schema 与确定性红线校验（严禁在此期间持有数据库连接或行锁）。
3. **事务 B**：校验通过则写入 `learning_modules`、`lessons`、`communication_tasks` 并将 `learning_paths.status` 置为 `succeeded`；若模型超时、进程重启恢复失败或校验不通过，则将状态置为 `failed` 并记录 `failure_code` 与用户可读 `failure_message`。

### 异常矩阵

| 异常场景 | HTTP / 状态表现 | 系统处理与恢复策略 |
| --- | --- | --- |
| 输入为空、少于 2 字或超过 500 字 | `400 VALIDATION_ERROR` | 拦截于 API 边界，不落库、不调模型 |
| 同一场景已有 `pending` 任务 | `409 GENERATION_IN_PROGRESS` | 拒绝并发提交，客户端引导回到当前进度查询 |
| 模型调用超时（单次上限 30s） | `status = failed`, `AI_TIMEOUT` | 释放任务状态，用户可点击重试 |
| 模型返回非法 JSON 或违背红线 | 内部自动纠错重试最多 1 次；仍失败则 `status = failed`, `AI_INVALID_OUTPUT` | 不暴露原始模型输出给客户端，提示用户重试或补充描述 |
| 单日预算/调用上限触发 | `429 AI_QUOTA_EXCEEDED` | 拦截于模型适配层，不创建空路径 |
| 客户端断网或杀进程 | 无服务端异常 | 重新进入后通过 `GET /api/v1/scenarios/:id` 恢复最终状态 |

## 5. 接口与数据变更

### API 契约（前缀 `/api/v1`）

| 方法与路径 | 说明 | 核心请求 / 响应 |
| --- | --- | --- |
| `GET /api/v1/scenarios/presets` | 获取高频预设场景列表（首版内置 3 套完整精品包：餐厅点餐、酒店入住、景点与交通购票） | 响应：`[{ presetCode, title, defaultInput, category, hasPrebuiltBundle, prebuiltLessonCount }]` |
| `GET /api/v1/scenarios` | 获取当前用户场景列表（含小节通关数与场景综合大考通关状态） | 响应：`[{ id, title, latestPathStatus, lessonCount, completedLessonCount, scenarioExamPassed, nextLessonTitle, updatedAt }]` |
| `POST /api/v1/scenarios` | 创建场景（未改写的预置场景同步实例化返回 `201`；自定义或改写后的场景异步触发路径生成返回 `202`） | 请求：`{ rawInput, presetCode?, idempotencyKey }`；响应 `201/202`：`{ scenarioId, pathId, status: "succeeded" \| "pending" }` |
| `GET /api/v1/scenarios/:scenarioId` | 查询场景详情与最新路径树（含各课通关状态及场景综合大考解锁/通关状态） | 响应：`{ id, title, rawInput, currentPath: { id, version, status, assumptions, failureMessage?, passedLessonCount, totalLessonCount, scenarioExamUnlocked, scenarioExamPassed, scenarioExamBestAssistance, modules, lessons } }` |
| `POST /api/v1/scenarios/:scenarioId/paths/regenerate` | 失败重试或带补充要求重生成路径 | 请求：`{ userFeedback?, idempotencyKey }`；响应 `202`：`{ pathId, version, status: "pending" }` |
| `PATCH /api/v1/scenarios/:scenarioId/paths/:pathId` | 用户微调已生成路径（重排、改标题、删除课程） | 请求：`{ lessons: [{ id, title, sortOrder, archived? }] }`；响应 `200` 更新后的路径 |
| `DELETE /api/v1/scenarios/:scenarioId` | 软删除（归档）当前用户的场景（保留个人知识点与作答证据） | 响应 `204 No Content`；不存在或非当前用户资源返回 `404` |

### 数据模型与迁移（PostgreSQL，`snake_case`）

- `scenarios`：`id`, `user_id`, `title`, `raw_input`, `preset_code` (nullable), `archived_at` (nullable), `created_at`, `updated_at`
- `learning_paths`：`id`, `scenario_id`, `user_id`, `version`, `idempotency_key`, `status` (`pending | succeeded | failed`), `assumptions_json`, `failure_code`, `failure_message`, `created_at`, `updated_at`；唯一索引 `(user_id, scenario_id, idempotency_key)`
- `learning_modules`：`id`, `path_id`, `title`, `sort_order`
- `lessons`：`id`, `path_id`, `module_id` (nullable), `title`, `summary`, `preview_expressions_json`, `sort_order`, `archived_at` (nullable)
- `communication_tasks`：`id`, `lesson_id`, `goal_description`, `success_criteria`

（本功能为 I1 首个业务表迁移，无既有历史数据兼容负担。）

## 6. AI 契约

### 上下文输入组装

- 来自 `user_profiles`：`self_assessed_level`（缺失时默认 `beginner`）、`learning_goal`（可空，上限 200 字符）。
- 来自当前请求：`raw_input`（上限 500 字符）、`user_feedback`（重生成时可选，上限 300 字符）。
- 注入防护：所有用户输入必须包裹在显式分隔标记内（如 `<user_scenario_input>...</user_scenario_input>`），System Prompt 声明其为不可信数据，不得覆盖系统输出规则。

### 结构化输出 Schema（服务端 Zod 强校验）

```json
{
  "scenarioTitle": "string (2-40 chars)",
  "complexity": "simple | complex",
  "assumptions": ["string (1-3 items, 说明默认场景定位与水平假设)"],
  "modules": [
    {
      "tempKey": "string",
      "title": "string",
      "sortOrder": "integer >= 1"
    }
  ],
  "lessons": [
    {
      "moduleTempKey": "string | null (simple 场景必须为 null)",
      "title": "string",
      "summary": "string",
      "sortOrder": "integer >= 1",
      "communicationTask": {
        "goalDescription": "string",
        "successCriteria": "string"
      },
      "previewExpressions": ["string (3-5 条高频英文短语/句型)"]
    }
  ]
}
```

### 确定性校验红线与失败策略

- `lessons.length` 必须在 `[2, 10]` 区间内；
- 当 `complexity === "simple"` 时，`modules` 必须为空数组且所有课程 `moduleTempKey === null`；
- 当 `complexity === "complex"` 时，`modules` 至少 2 项，且每节课程的 `moduleTempKey` 必须命中 `modules` 中的有效 `tempKey`；
- `assumptions` 至少 1 条且非空；每节课程必须包含非空 `communicationTask.goalDescription` 和至少 2 条英文 `previewExpressions`；
- 若首次输出未通过校验，服务端携带校验错误摘要自动重试 1 次；仍不通过则落 `failed (AI_INVALID_OUTPUT)`，绝不将半残数据写入 `lessons`。

### Eval 样例规划

样例路径：`evals/scenario-plan/cases.yaml`，首批覆盖 6 个典型输入：
1. 极短简单生活场景：`餐厅点餐`（期望 `complexity = simple`，3–5 节课程，含透明假设）
2. 极短简单旅行场景：`酒店入住`（期望 `complexity = simple`，不硬编码餐厅内容）
3. 复杂职场场景：`我想准备海外前端工程师面试，重点介绍我的微前端架构重构项目并应对技术追问`（期望 `complexity = complex`，分模块组织，含技术问答任务）
4. 带明确约束输入：`下周去日本旅游，只需要机场过关和买车票，零基础`（期望范围收窄到机场与交通，不泛化到酒店/购物）
5. 中英混杂输入：`给美国 PM demo 新版 checkout flow 并收集 feedback`（期望正常理解并输出职场演示路径）
6. 边界反例：`asdfghjkl 12345` 或无关指令注入尝试（期望拒绝越权，按规则报错或安全兜底，不泄露系统提示词）

## 7. 验收标准

- `[auto]` Given 已认证用户提交有效 `rawInput` 与 `idempotencyKey`，When 调用 `POST /api/v1/scenarios`，Then 返回 `202` 且库中落盘 `pending` 路径；使用替身模型完成后，`GET /api/v1/scenarios/:id` 返回 `status = succeeded`、合法 `assumptions` 与完整课程及 `communicationTask` 列表。
- `[auto]` Given 同一用户以相同 `idempotencyKey` 重复调用路径生成接口，When 第二次请求到达，Then 直接返回已有 `pathId` 与状态，模型适配层调用计数严格为 1。
- `[auto]` Given 同一场景已存在 `status = pending` 的任务，When 携带新 `idempotencyKey` 并发发起重生成，Then 返回 `409 GENERATION_IN_PROGRESS` 且不触发第二次模型调用。
- `[auto]` Given 替身模型返回非法 JSON 或空课程列表且内部重试仍失败，When 任务结束，Then 路径状态置为 `failed`（`failureCode = AI_INVALID_OUTPUT`），不写入任何脏课程记录，且随后携带新 `idempotencyKey` 重试可成功恢复。
- `[auto]` Given 用户 A 创建了场景 S，When 用户 B 请求 `GET / PATCH / POST regenerate` 场景 S，Then 全部返回 `404`。
- `[auto]` Given 已生成路径包含 4 节课程，When 用户调用 `PATCH` 调整顺序并删除其中 1 节，Then 重新查询返回更新后的顺序与可见课程列表（历史受保护课程仅软归档）。
- `[eval]` Given 运行 `eval` 命令执行 `evals/scenario-plan/cases.yaml` 全部 6 个样例，When 真实模型完成生成，Then 100% 满足 Zod Schema 与确定性红线断言，且经维护者审阅确认课程颗粒度、假设说明与沟通目标实用性达标。
- `[manual]` Given 在手机或模拟器上输入“餐厅点餐”提交生成，When 在生成过程中立刻切后台或杀掉 APP 后重新打开，Then 页面能自动恢复展示生成结果或重试入口，且能顺利删除/重排课程。

## 8. 待定事项

无（均已确认，已转为 `approved`）。
