---
status: approved
module: knowledge
slice: I8
---

# 个人知识库与错题本（Knowledge Base & Error Notebook）

## 1. 目标与非目标

- **目标**：
  - 让学习者能在一个统一界面里浏览、搜索并按掌握状态筛选自己跨场景沉淀的全部表达（`KnowledgeItem`），并随时用自然人声朗读复习。
  - 查看单条表达的完整用法、例句、跨场景出处以及按时间倒序的作答证据链与错题记录，清楚看到“为什么当前处于该掌握状态”。
  - 提供按错因分类（语法、选词、中式表达、遗漏信息、语气）的个人错题本，直接对照“原句 -> 地道正句 + 中文原因”，正句可一键朗读。
  - 表达详情与关联了表达的错题支持一键进入单条强化练习（复用既有 `/review` 流程），形成“查资产 / 查错题 -> 强化练习（语音） -> 刷新作答证据”的闭环。
- **非目标**：
  - 不做数据库 Schema 变更与迁移（复用现有表与索引）。
  - 不新增任何 LLM 调用或 AI 费用（纯确定性只读聚合 + 复用既有 TTS 与 Review）。
  - 不新增尚未实现的独立“AI 陪练”第五底部 Tab（移动端采用「首页 / 场景 / 知识库 / 我的」四栏底部导航壳 `AppShell`）。
  - 不做手工编辑/删除表达、收藏夹/自定义标签、错题手动标“已解决”或跨设备导出（留待后续按真实使用需求迭代）。

## 2. 用户流程与交互边界

### 2.1 入口与页面结构

1. **底部导航与首页直达入口**：移动端底部导航栏（`AppShell`）常驻「知识库」一级入口（路由 `/knowledge`），首页（`HomeScreen`）掌握概况区同时提供跳转知识库与待复习的快捷入口。
2. **知识库主页面（`KnowledgeHubScreen`，路由 `/knowledge`）**：
   - 顶部双 Tab 切换：「表达库」与「错题本」（支持通过 query 参数 `tab=items|errors` 初始化）。
   - **表达库 Tab**：
     - 搜索与场景筛选区：搜索框（防抖 300ms，按场景标题、课程标题、英文表达或中文释义模糊检索，含清空按钮）+ 「场景筛选」选择器（默认「全部场景」，点击展开底部面板选择有表达沉淀的场景，已归档场景标注「已归档」）。
     - 类型筛选胶囊（I9）：`全部` / `我要说的`（`expression`） / `听懂对方`（`listening_intent`）；
     - 横向掌握状态筛选胶囊：`全部` / `辅助通过` / `已接触` / `独立掌握` / `长期巩固` / `未接触`（展示对应总数；选中场景或类型时展示对应范围内计数；`unseen` 数量为 0 时隐藏该胶囊以减少噪音）。
     - 表达列表卡片：展示英文表达 + 自然人声朗读按钮、中文释义、资产类型徽标（对方意图展示「听懂对方」）、掌握状态徽标、最新来源场景/课程名、历史错题数徽标（> 0 时展示）；支持下拉刷新与滚底加载更多。点击卡片进入 `/knowledge/items/:knowledgeItemId`。
   - **错题本 Tab**：
     - 搜索与场景筛选区：搜索框（防抖 300ms，按场景标题、课程标题、原句、正句或中文原因模糊检索）+ 「场景筛选」选择器（默认「全部场景」，仅列出有错题记录的场景）。
     - 横向错因分类筛选胶囊：`全部` / `语法` / `选词` / `中式表达` / `遗漏信息` / `语气`（展示各分类计数；选中场景时展示该场景内计数）。
     - 错题卡片：展示错因标签、来源标签（`复习` / `陪练` / `练习` + 课程名）、发生时间、原句（红色删除线/淡红底）-> 地道正句（淡绿底 + 自然人声朗读按钮）、中文原因；若该错题关联了 `knowledgeItemId`，底部提供「查看表达」与「强化练习（语音）」操作。支持下拉刷新与滚底加载更多。
3. **表达 / 对方意图详情页（`KnowledgeDetailScreen`，路由 `/knowledge/items/:knowledgeItemId`）**：
   - `kind = expression`：顶部展示英文表达 + 朗读按钮、中文释义、掌握状态徽标、词性/槽位标签与复习时间；下方展示用法说明、例句（可朗读）、来源课程、历史错题与作答证据时间线；底部主按钮「强化练习（语音）」。
   - `kind = listening_intent`（I9）：顶部展示「听懂对方」徽标、掌握状态徽标、中文意图含义与标准说法；主体展示全部说法变体（每条可朗读）与应对建议（`usageNote` + `suggestedResponses`，不展示选项与答案），以及来源课程与证据时间线；底部主按钮「强化练习（听力）」-> 跳转 `/review?itemId=:knowledgeItemId&mode=drill` 进入听力强化练习流程（详见 [听懂对方](../../learning/features/listening-comprehension.md)）。
4. **强化练习直达（`ReviewQueueScreen`，路由 `/review?itemId=:knowledgeItemId&mode=drill`）**：
   - 当携带 `itemId` query 参数进入时，直接为该 `knowledgeItemId` 拉起单条强化练习会话（无需该表达当前在待复习队列中）；完成提交或点击返回时直接退回上一页（知识库详情/错题本），不滞留在复习队列页。

### 2.2 关键状态

- **初始加载态**：展示轻量 loading 指示器，不闪烁空状态文案。
- **空状态**：
  - 表达库全局无数据时提示「学完任意一节课程教材后，核心表达会自动沉淀到这里」；筛选/搜索无命中时提示「没有匹配的表达」并提供一键清空筛选。
  - 错题本全局无数据时提示「练习、陪练或复习中产生的纠错记录会自动汇总到这里」；筛选无命中时提供一键清空筛选。
- **失败重试态**：列表或详情加载失败时展示明确错误文案与「重试」按钮；加载更多失败时保留已有列表并提示重试。
- **页面退出保护**：离开列表页或详情页时立即 `stop()` TTS 播放；快速切换筛选/搜索时通过请求序号丢弃过期响应，防止旧结果覆盖新筛选。

## 3. 业务规则与不变量

1. **权限与租户隔离**：所有接口必须经 `JwtAuthGuard` 鉴权，查询条件强制带 `userId`。`GET /api/v1/knowledge/items/:knowledgeItemId` 若 `knowledgeItemId` 非法 UUID 或不属于当前用户，统一返回 `404 NOT_FOUND`。
2. **掌握状态与复习语义一致**：
   - 证据时间线区分正式盲测、强化练习和旧版复验，并呈现目标核验结果。直达练习执行 [I11](../../review/features/evidence-and-mastery-calibration.md) 的强化练习规则，不冲销到期任务。
   - 表达库展示的 `masteryState`、`lastReviewedAt`、`nextReviewAt` 直接取自 `knowledge_items` 权威字段，不二次推断。
   - 表达库默认排序：按 `updatedAt DESC, id DESC`（最近活跃/新学表达在前），保证翻页稳定不抖动。
3. **跨场景出处与软删除兼容**：
   - 同一表达可关联多条 `LessonKnowledgeItem`；列表页取最近关联的一条课程/场景作为 `sourceLessonTitle` / `sourceScenarioTitle`，详情页按 `lesson.id` 去重列出全部出处，并标记 `scenarioArchived: boolean`（`scenario.archivedAt != null`）。
   - 软删除场景不会隐藏知识库表达或错题记录。
4. **错题本与无关联表达的错题**：
   - 陪练总结产生的 `ErrorRecord` 允许 `knowledgeItemId == null`；错题本必须完整展示这类错题，仅在 `knowledgeItemId != null` 时开放「查看表达」与「强化练习（语音）」。
   - 错题本默认排序：`createdAt DESC, id DESC`。
5. **汇总计数语义与场景筛选**：
   - `GET /api/v1/knowledge/items` 返回的 `summary` 在未指定 `scenarioId` 时统计当前用户全量 `KnowledgeItem`（及 `totalErrorCount`）分布；指定 `scenarioId` 时限定统计该场景关联的 `KnowledgeItem` 分布（不受 `q` / `masteryState` 筛选影响），确保切换掌握状态胶囊时计数稳定。
   - `GET /api/v1/knowledge/errors` 返回的 `categoryCounts` 在未指定 `scenarioId` 时统计当前用户全量 `ErrorRecord` 分布；指定 `scenarioId` 时限定统计该场景关联的 `ErrorRecord` 分布（不受 `category` / `q` 筛选影响）。
   - 两个列表接口均附带返回当前用户有对应数据的 `scenarios` 列表（按未归档优先、最近更新倒序），供客户端直接渲染场景选择器，不增加额外接口往返。
6. **证据反馈摘要解析**：
   - `EvidenceRecord.feedbackJson` 为历史兼容 JSON，服务端安全提取 `overallFeedback`（string | null）与 `naturalRewrite`（string | null），缺失或非字符串时返回 `null`，绝不因历史字段形态差异报错。

## 4. 状态流转与异常处理

- 本功能全部为同步短耗时只读查询接口，不涉及异步队列或 `pending -> succeeded | failed` 长耗时任务。
- **异常矩阵**：

| 场景 | 服务端行为 | 客户端行为 |
| --- | --- | --- |
| 未登录 / Token 失效 | `401 UNAUTHORIZED` | 走全局鉴权拦截跳转登录 |
| 非法 query 参数（如未知 `masteryState` / `category`、非法 UUID `scenarioId`、`limit <= 0`、`offset < 0`） | `400 VALIDATION_ERROR` | 展示错误提示与重试 |
| 详情页非法 UUID 或非本人 `knowledgeItemId` | `404 NOT_FOUND` | 展示「未找到该表达」并返回入口 |
| 网络中断 / 服务不可用 | 连接失败或 `5xx` | 展示内联错误卡片 + 「重试」按钮 |
| 单条强化练习中 TTS/STT 失败 | 复用既有 Speech/Review 降级与报错语义 | 原生 TTS 静默降级或保留语音重录/文字输入兜底 |

## 5. 接口与数据变更

### 5.1 API 契约

全部接口挂在 `/api/v1/knowledge`，需 Bearer JWT 鉴权。

#### 1) `GET /api/v1/knowledge/items`

- **Query 参数**：
  - `q?: string`（可选，trim 后最长 100 字符，不区分大小写匹配 `expression`、`meaningZh`、关联课程标题或关联场景标题）
  - `scenarioId?: string`（可选，UUID，按关联场景筛选）
  - `kind?: 'expression' | 'listening_intent'`（可选，按资产类型筛选）
  - `masteryState?: 'unseen' | 'exposed' | 'assisted' | 'independent' | 'retained'`（可选）
  - `limit?: number`（可选，整数 `1..100`，默认 `30`）
  - `offset?: number`（可选，整数 `>= 0`，默认 `0`）
- **成功响应 `200 OK`**：

```json
{
  "summary": {
    "totalCount": 42,
    "unseenCount": 0,
    "exposedCount": 18,
    "assistedCount": 12,
    "independentCount": 8,
    "retainedCount": 4,
    "totalErrorCount": 9
  },
  "scenarios": [
    {
      "scenarioId": "uuid",
      "scenarioTitle": "入境审查",
      "scenarioArchived": false
    }
  ],
  "total": 12,
  "hasMore": false,
  "items": [
    {
      "knowledgeItemId": "uuid",
      "kind": "expression",
      "expression": "How long will you stay?",
      "meaningZh": "您会待多久？",
      "usageSlot": "sentence",
      "usageNote": "海关或酒店前台询问停留时长",
      "exampleEn": "How long will you stay in London?",
      "exampleZh": "您会在伦敦待多久？",
      "masteryState": "assisted",
      "sourceScenarioTitle": "入境审查",
      "sourceLessonTitle": "回答基本问题",
      "evidenceCount": 3,
      "errorCount": 1,
      "lastReviewedAt": "2026-12-09T06:00:00.000Z",
      "nextReviewAt": "2026-12-09T06:00:00.000Z"
    }
  ]
}
```

#### 2) `GET /api/v1/knowledge/items/:knowledgeItemId`

- **错误码**：`404 NOT_FOUND`（非法 UUID 或不属于当前用户）。
- **成功响应 `200 OK`**：

```json
{
  "knowledgeItemId": "uuid",
  "kind": "expression",
  "expression": "How long will you stay?",
  "meaningZh": "您会待多久？",
  "usageSlot": "sentence",
  "usageNote": "海关或酒店前台询问停留时长",
  "exampleEn": "How long will you stay in London?",
  "exampleZh": "您会在伦敦待多久？",
  "variants": "（仅 listening_intent 返回：[{ id, text, style }]）",
  "suggestedResponses": "（仅 listening_intent 返回：[{ en, zh }]；绝不返回 options 与 correctOptionId）",
  "masteryState": "assisted",
  "lastReviewedAt": "2026-12-09T06:00:00.000Z",
  "nextReviewAt": "2026-12-09T06:00:00.000Z",
  "sources": [
    {
      "lessonId": "uuid",
      "lessonTitle": "回答基本问题",
      "scenarioId": "uuid",
      "scenarioTitle": "入境审查",
      "scenarioArchived": false
    }
  ],
  "evidences": [
    {
      "evidenceId": "uuid",
      "reviewMode": "drill",
      "targetDemonstrated": false,
      "targetVerificationStatus": "not_applicable",
      "sourceType": "review",
      "assistanceLevel": "hint",
      "outcome": "partial",
      "userAnswer": "I stay here about a week.",
      "overallFeedback": "意思明确，但表示持续一段时间需要用 for。",
      "naturalRewrite": "I'll stay here for about a week.",
      "lessonTitle": "回答基本问题",
      "createdAt": "2026-12-09T06:00:00.000Z"
    }
  ],
  "errors": [
    {
      "errorId": "uuid",
      "errorCategory": "grammar",
      "wrongText": "stay here about a week",
      "correctedText": "stay here for about a week",
      "reasonZh": "表示持续时长前需要加介词 for。",
      "sourceType": "review",
      "lessonTitle": "回答基本问题",
      "createdAt": "2026-12-09T06:00:00.000Z"
    }
  ]
}
```

#### 3) `GET /api/v1/knowledge/errors`

- **Query 参数**：
  - `scenarioId?: string`（可选，UUID，按关联场景筛选）
  - `category?: 'grammar' | 'word_choice' | 'chinglish' | 'missing_info' | 'tone'`（可选）
  - `q?: string`（可选，trim 后最长 100 字符，不区分大小写匹配 `wrongText`、`correctedText`、`reasonZh`、关联课程标题或关联场景标题）
  - `limit?: number`（可选，整数 `1..100`，默认 `30`）
  - `offset?: number`（可选，整数 `>= 0`，默认 `0`）
- **成功响应 `200 OK`**：

```json
{
  "categoryCounts": {
    "total": 9,
    "grammar": 4,
    "word_choice": 2,
    "chinglish": 2,
    "missing_info": 1,
    "tone": 0
  },
  "scenarios": [
    {
      "scenarioId": "uuid",
      "scenarioTitle": "入境审查",
      "scenarioArchived": false
    }
  ],
  "total": 4,
  "hasMore": false,
  "items": [
    {
      "errorId": "uuid",
      "errorCategory": "grammar",
      "wrongText": "stay here about a week",
      "correctedText": "stay here for about a week",
      "reasonZh": "表示持续时长前需要加介词 for。",
      "sourceType": "review",
      "sourceScenarioTitle": "入境审查",
      "sourceLessonTitle": "回答基本问题",
      "knowledgeItemId": "uuid",
      "knowledgeExpression": "How long will you stay?",
      "knowledgeMasteryState": "assisted",
      "createdAt": "2026-12-09T06:00:00.000Z"
    }
  ]
}
```

### 5.2 数据模型与迁移

- **无 Schema 变更，无 Prisma 迁移**。
- 复用现有表与索引：`knowledge_items(user_id, mastery_state)`、`evidence_records(user_id, knowledge_item_id, created_at)`、`error_records(user_id, created_at)`、`lesson_knowledge_items`。

## 6. AI 契约

无（本切片为纯确定性只读聚合，不新增模型调用；强化练习与朗读完全复用 I5/I6/I7 既有 AI 与语音契约）。

## 7. 验收标准

- `[auto]` Given 用户 A 拥有多条不同掌握状态且归属不同场景的 `KnowledgeItem` 与 `ErrorRecord`，When 调用 `GET /api/v1/knowledge/items` 分别带 `scenarioId`、`q`（含场景/课程名关键词）、`masteryState`、`limit/offset` 参数，Then 返回结果严格匹配筛选条件、分页准确、`scenarios` 返回可选场景列表，且 `summary` 反映对应范围（全局或当前 `scenarioId`）的掌握态分布。
- `[auto]` Given 用户 A 存在一条表达，When 用户 B 调用 `GET /api/v1/knowledge/items/:id` 或传入非法 UUID，Then 返回 `404 NOT_FOUND`。
- `[auto]` Given 某表达在两个场景的课程中均有出现（其中一个场景已软删除）且有历史证据和错题，When 调用 `GET /api/v1/knowledge/items/:id`，Then 返回去重后的全部出处（含 `scenarioArchived: true` 标记）、倒序证据列表（安全解析 `feedbackJson`）与关联错题。
- `[auto]` Given 用户 A 存在包含 `knowledgeItemId == null` 与 `knowledgeItemId != null` 的多类错题，When 调用 `GET /api/v1/knowledge/errors` 按 `scenarioId`、`category` 或 `q`（含场景/课程名关键词）筛选，Then 正确返回过滤后的错题列表、`scenarios` 列表与对应范围的 `categoryCounts`。
- `[auto]` Given 客户端与服务端完成实现，When 运行 `pnpm check` 与 `pnpm build:server`，Then 静态检查、类型检查、单元测试与构建全部通过。
- `[manual]` Given 真机登录且存在已学表达与错题，When 从首页进入「个人知识库」与「错题本」执行搜索、状态/错因筛选、点击自然人声朗读、打开表达详情查看证据时间线，并点击「强化练习（语音）」完成一次复习返回，Then 朗读流畅无卡顿、页面切换无幽灵语音、复验后表达掌握度与证据链实时更新。

## 8. 待定事项

无。
