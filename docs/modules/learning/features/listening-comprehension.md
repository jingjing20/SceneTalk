---
status: approved
module: learning
slice: I9
---

# 听懂对方：对方意图、多说法变体与听力理解练习

## 1. 目标与非目标

### 背景与问题

真实对话中最常见的卡点是听不懂对方，而不是自己说不出：对方语速正常、不会照着课本说、还会问意料之外的问题（如租车时的 "Do you want full coverage or basic?"）。

现状盘点（以代码为准）：

- I2 教材已包含不少于 3 条 `listening` 角色表达，但每条只有**一种标准说法**，且与 `speaking` 表达共用同一套展示（英文与朗读同时出现），练的是阅读而非听力；
- 每日复习的 `listening_response` 题型是"听对方一句话，再用目标表达回应"，本质仍在考**说**；`listening` 角色表达进入复习后同样被要求主动说出，教学目标错位；
- 掌握状态只有一个维度，所有证据都来自"能否说出"，系统无法记录"能否听懂"；
- 陪练 AI 角色的发言与教材示范对话高度同源，用户听到的永远是背过的句子。

### 目标

- 引入**对方意图（Listening Intent）**作为新的个人知识资产类型：一个意图对应对方想表达的一件事，携带 3–4 种真实说法变体（标准、口语随意、换词改述），以及中文含义与应对建议；
- 新生成的教材把"对方常说"从单条表达升级为对方意图，与"我要说的"主动表达分开组织；
- 课程内新增"听懂对方"练习区：**正常语速、先听后看**，用户听完从 4 个中文选项中判断对方意图，作答后再揭示原文、全部变体与应对建议；
- 听力理解作答由程序确定性判定（选项比对），不调用模型、不消耗 AI 配额，写入作答证据并按既有规则派生掌握状态；
- 到期的对方意图进入每日复习，以**用户上次没听过的变体**出题，验证换一种说法仍能听懂；
- 陪练 AI 角色不再照搬教材原句，主动换说法，并在每场对话中提出至少一个场景内合理但教材未覆盖的问题。

### 非目标

- 不做口音、背景噪音、多人对话等听力难度维度；
- 不做听写、长篇听力材料与逐词听辨评分；
- 不做发音打分；
- 复习时不调用模型实时生成新变体（本切片仅在既存变体间轮换）；
- 不新增独立伙伴 TTS 音色（沿用当前默认音色）；
- 不改变课程完成规则（仍以小节通关考驱动），听力练习不作为通关门禁；
- 听力作答不写入错题本（`ErrorRecord` 的错因分类面向表达错误，不适用于听力）。

## 2. 用户流程与交互边界

### 2.1 课程内"听懂对方"练习区

1. 课程页在"核心表达"与"示范对话"之间新增"听懂对方"区块，与新教材及 3 个预构建场景内容包统一使用新版 `listeningIntents` 结构；
2. **盲听作答态**：逐个意图出题。客户端随机选取一个变体，以**常速**自动播放，界面不显示英文；可无限次常速重播；底部为 4 个中文意图选项；
3. **辅助**：提供"慢速播放"与"显示原文"两个按钮。慢速记为 `hint`，显示原文记为 `full_reference`，采用本题用过的最高辅助等级；
4. **揭示态**：提交选项后显示对错、正确意图、刚才播放的原文，以及该意图的**全部变体**（每条可单独朗读，可切换常速或慢速）与 1–2 条应对建议；
5. **失败与恢复**：提交失败时保留当前选择，复用同一 `idempotencyKey` 重试，不重复写入证据；离开课程再回来，练习区从第一个意图重新开始（练习本身不需要断点续练，掌握状态已落库）；
6. 课程阅读进度的 `lastSection` 新增 `listening`，重启后可回到该区块。

### 2.2 每日复习中的对方意图

1. 到期的对方意图与表达混排在同一复习队列中，卡片类型标签为"听懂对方"；
2. 出题由服务端选择用户**最近一次作答以外**的变体，客户端常速自动播放、不显示原文，交互与 2.1 盲听作答一致；
3. 作答后进入揭示态，并展示掌握状态变化；
4. 对方意图不走语音转写与语义评测流程，不出现录音按钮与文字输入框。

### 2.3 个人知识库

1. 表达库新增类型筛选："全部 / 我要说的 / 听懂对方"；
2. 对方意图详情页展示中文含义、全部变体（可朗读）、应对建议、出处课程与证据时间线；不展示选项；
3. 详情页的强化练习直达入口对对方意图同样可用，进入 2.2 的出题流程。

### 2.4 陪练

1. AI 角色在所有模式下都不得照读教材示范对话或变体原句，需要用自己的话表达同样的意思；
2. 每场对话至少出现一次场景内合理、但本课教材未覆盖的提问或情况（练习模式从用户第 2 轮起，考试模式不限）；
3. 伙伴发言的英文原文展示策略：
   - 练习模式（`practice`）：保持现状，默认显示伙伴英文原文；
   - 考试模式（`lesson_exam` / `scenario_exam`）：默认隐藏伙伴英文原文（仅展示语音播放控件与“查看原文”按钮），点击后可展开当前轮原文，**展开原文不计入提示次数（`hintCount`）**。

## 3. 业务规则与不变量

### 3.1 知识资产类型

- `KnowledgeItem` 新增类型字段 `kind`：`expression`（既有，衡量"能否说出"）与 `listening_intent`（新增，衡量"能否听懂"）；
- 掌握状态的含义由 `kind` 决定：对 `expression` 表示主动表达能力，对 `listening_intent` 表示听力理解能力。两种能力**不互相推导**：听懂某个意图不代表能说出，反之亦然；
- 身份唯一性扩展为 `(user_id, kind, normalized_text, usage_slot)`。同一英文在两种类型下是两条独立资产；
- 对方意图的跨场景去重以规范化后的标准说法为键。不同场景生成的同义意图如果标准说法措辞不同，会形成两条记录，这是本切片接受的已知局限。

### 3.2 对方意图的字段映射

为复用既有知识库检索、复习队列与掌握派生，对方意图沿用 `KnowledgeItem` 的通用列，语义明确如下：

| 列 | 对方意图中的含义 |
| --- | --- |
| `expression` | 标准说法（变体 `v1`） |
| `normalized_text` | 标准说法规范化文本 |
| `usage_slot` | 固定为 `sentence` |
| `meaning_zh` | 对方意图的中文含义（即正确选项文本） |
| `usage_note` | 听到后如何应对的中文提示 |
| `example_en` / `example_zh` | 首条应对建议及其中文 |
| `listening_json` | 变体、选项与正确答案（结构见第 5 节）；`kind = expression` 时必须为空，`kind = listening_intent` 时必须非空 |

### 3.3 作答判定与辅助等级

- 听力作答由服务端确定性判定：`selectedOptionId === correctOptionId` 为 `pass`，否则为 `fail`；不产生 `partial`；
- 客户端上报最高 `assistanceLevel`。常速为 `none`，慢速为 `hint`，查看原文为 `full_reference`。缺省时兼容旧字段 `usedAssistance`（true 对应 hint，false 对应 none），两者均缺失返回 400。
- 常速重播不计入辅助（真实对话中可以请对方再说一遍）；
- 客户端提交的 `variantId` 必须存在于该意图的变体列表中，否则返回 `400`。

### 3.4 证据与掌握派生

- 课程内听力作答写入 `EvidenceRecord`，`source_type = practice`；每日复习中的听力作答为 `source_type = review`；`feedback_json` 记录本次 `variantId`、变体原文与所选选项，变体后续被覆盖也不影响历史证据；
- 听力与表达共用 [I11](../../review/features/evidence-and-mastery-calibration.md) 的掌握度规则。课内无提示答对可独立掌握，晋升长期巩固须间隔后通过正式盲测。查看原文答对时课内与盲测均回退至辅助态，强化练习不惩罚已有状态。
- 写证据与重算掌握状态在同一短事务内完成；幂等沿用唯一约束 `(user_id, knowledge_item_id, source_type, idempotency_key)`，重复提交返回首次结果。

### 3.5 类型隔离

以下既有流程只处理 `kind = expression`，不得作用于对方意图：

- 每日复习的模型出题（`speaking_recall` / `listening_response`）与语义评测；
- 跟读热身；
- 陪练评测中的 `demonstratedKnowledgeItemIds`（陪练只证明"说"，不能为听力意图产生证据）；
- 陪练提示词中的"本课目标表达"列表。

### 3.6 权限

所有新增与变更接口均校验 `user_id` 归属；课程内听力作答还须校验该意图通过 `lesson_knowledge_items` 关联到当前课程。越权统一返回 `404 NOT_FOUND`。

## 4. 状态流转与异常处理

- 教材生成仍沿用 `pending -> succeeded | failed` 状态模型，对方意图与表达在同一事务内落库；
- 听力作答与复习出题均为同步短请求，不引入新的长耗时状态。

| 场景 | 系统行为 | 恢复方式 |
| --- | --- | --- |
| 模型输出缺少 `listeningIntents`、变体不足、选项不合法 | 纠错重试 1 次；仍失败落 `failed (AI_INVALID_OUTPUT)` | 不写入任何知识点，用户可重新生成 |
| `variantId` 或 `selectedOptionId` 非法 | `400 VALIDATION_ERROR` | 不写证据 |
| 意图不属于当前用户或未关联当前课程 | `404 NOT_FOUND` | 不写证据 |
| 对 `kind = expression` 的条目提交听力作答，或对对方意图调用语音转写/语义评测接口 | `409 KNOWLEDGE_KIND_MISMATCH` | 不写证据、不扣配额 |
| 重复提交相同 `idempotencyKey` | 返回首次结果 | 不重复写证据 |
| 变体朗读时语音合成失败、超时或配额耗尽 | 客户端沿用 I7 规则降级至系统原生朗读 | 不阻断作答 |

## 5. 接口与数据变更

### 5.1 API 契约（前缀 `/api/v1`）

| 方法与路径 | 变更 | 请求 / 响应 |
| --- | --- | --- |
| `GET /lessons/:lessonId/material` | 字段扩展 | `content` 包含 `listeningIntents[]`：`{ knowledgeItemId, meaningZh, usageNote, variants: [{ id, text, style }], options: [{ id, textZh }], suggestedResponses: [{ en, zh }] }`；**不返回 `correctOptionId`** |
| `PATCH /lessons/:lessonId/progress` | 枚举扩展 | `lastSection` 新增 `listening` |
| `POST /lessons/:lessonId/listening-checks` | 新增 | 请求：`{ knowledgeItemId, variantId, selectedOptionId, assistanceLevel?, usedAssistance?: boolean, idempotencyKey }`；响应 `201`：`{ evidenceId, outcome, correctOptionId, assistanceLevel, previousMasteryState, newMasteryState, nextReviewAt }`；重复提交返回 `200` 与首次结果 |
| `POST /review/items/:knowledgeItemId/prompt` | 按类型分支 | 对方意图返回 `{ itemType: "listening_comprehension", knowledgeItemId, variantId, variantText, options: [{ id, textZh }] }`；不调用模型、不扣配额；表达类型的行为与响应不变 |
| `POST /review/items/:knowledgeItemId/attempts` | 按类型分支 | 对方意图请求体：`{ answerType: "listening_choice", variantId, selectedOptionId, reviewMode?, assistanceLevel?, usedAssistance?, idempotencyKey }`；响应沿用既有结构，另加 `correctOptionId`；模式与响应扩展见 [I11](../../review/features/evidence-and-mastery-calibration.md) |
| `GET /knowledge/items` | 筛选扩展 | 新增可选查询参数 `kind=expression\|listening_intent`；列表项新增 `kind` 字段 |
| `GET /knowledge/items/:knowledgeItemId` | 向后兼容扩展 | 对方意图额外返回 `variants` 与 `suggestedResponses`，不返回选项与答案 |

复习出题的变体选择规则：在该意图的变体中，排除最近一次听力证据记录的 `variantId`，取剩余变体中最久未被使用的一条；没有任何历史证据时取 `v2`（避免总从标准说法开始）。

### 5.2 数据模型与迁移

- 新增枚举 `KnowledgeKind { expression, listening_intent }`；
- `knowledge_items` 新增：
  - `kind`（`KnowledgeKind`，非空，默认 `expression`）；
  - `listening_json`（`jsonb`，可空）；
- `knowledge_items` 唯一索引由 `(user_id, normalized_text, usage_slot)` 改为 `(user_id, kind, normalized_text, usage_slot)`；新增索引 `(user_id, kind, mastery_state)`；
- 枚举 `LessonSection` 新增 `listening`；
- `lesson_knowledge_items` 不变：对方意图以 `role = listening` 关联课程；
- `listening_json` 结构：

```json
{
  "variants": [
    { "id": "v1", "text": "string", "style": "standard" },
    { "id": "v2", "text": "string", "style": "casual | paraphrase" }
  ],
  "options": [{ "id": "a | b | c | d", "textZh": "string" }],
  "correctOptionId": "a | b | c | d",
  "suggestedResponses": [{ "en": "string", "zh": "string" }]
}
```

兼容性：既有行全部回填为 `kind = expression`、`listening_json = null`，新唯一索引对既有数据不产生冲突；旧教材内容与 `listening` 角色表达的展示、复习行为保持不变。

### 5.3 配置变更与预设场景内容包

- **每日配额默认值调整**：将 `AI_DAILY_REQUEST_LIMIT`（核心 LLM/STT）与 `TTS_DAILY_REQUEST_LIMIT`（独立 TTS 配额）默认值均由现状（`200` / `500`）调整为 `2000`（同步更新 `apps/server/src/config/env.ts`、`.env.example`、`deploy/.env.example`、`compose.yaml`），以容纳多变体带来的语音合成调用增长；
- **TTS 音色**：沿用当前默认配置，不新增伙伴独立音色；
- **预设场景内容包**：三个预设场景（餐厅点餐、酒店入住、景点与交通，共 12 节预制课程）同步升级为 I9 完整结构（7–10 条主动表达 + 4 个对方意图与多变体 + 10–14 轮示范对话），移除旧教材兼容 Schema；首页点击预置卡片直接复用或瞬时实例化预置场景并进入场景详情页（无需经过新建表单与等待生成）。

### 5.4 需同步修订的上游文档（approved 后原地修订）

- [核心学习机制](../../../product/learning-mechanism.md)：核心概念增加对方意图；不变量 1 的身份键加入 `kind`；第 6 节明确"听懂"与"说出"分别记录证据、分别派生掌握状态；
- [课程教材生成](lesson-material.md)：教材 Schema 与红线改为第 6 节的新版本；`listening` 角色表达标注为历史兼容结构；
- [教材跟读与每日复习语音化](shadowing-and-voice-review.md)、[掌握度与复习](../../review/features/mastery-and-review.md)：复习按类型分支；
- [轮次式语音陪练](../../conversation/features/voice-roleplay.md)：伙伴发言规则与类型隔离；
- [个人知识库与错题本](../../knowledge/features/knowledge-and-errors.md)：类型筛选与对方意图详情；
- [产品迭代路线](../../../product/roadmap.md)：登记 I9 切片。

## 6. AI 契约

### 6.1 教材生成（修订 I2 契约）

**上下文输入**：与 I2 一致，不新增输入字段。

**结构化输出 Schema 变更**（其余字段不变）：

```json
{
  "groups": [
    {
      "expressions": [
        { "role": "speaking", "...": "其余字段同 I2" }
      ]
    }
  ],
  "listeningIntents": [
    {
      "meaningZh": "string (2-40 chars, 对方想表达什么，中文)",
      "usageNote": "string (4-160 chars, 听到后如何应对，中文)",
      "variants": [
        { "text": "string (2-160 chars, 含英文)", "style": "standard | casual | paraphrase" }
      ],
      "distractorsZh": ["string (2-40 chars, 同场景下合理但错误的意图)"],
      "suggestedResponses": [
        { "en": "string (2-160 chars)", "zh": "string (2-120 chars)" }
      ]
    }
  ]
}
```

- 模型输出 `distractorsZh`，由服务端组装 4 个选项、随机打乱并生成 `correctOptionId`；正确答案的位置不交给模型决定；
- 变体 `id` 由服务端按顺序分配（`v1` 为 `standard`）。

**提示词要点**：

- 对方意图必须是该场景中对方**真实高频**会说的话，优先选择学习者最可能听不懂的提问与回应；
- 变体必须像真人在说话：至少一条口语随意说法（缩略、省略、口头语），至少一条换词改述且不复用标准说法的核心词；
- 干扰项必须属于同一场景、和正确意图容易混淆，但含义明确不同。

**确定性红线**：

- `expressions` 全部为 `speaking`，数量在 `[7, 10]` 区间；
- `listeningIntents` 数量在 `[3, 5]` 区间；
- 每个意图的变体数在 `[3, 4]` 区间，且恰好 1 条为 `standard`、至少 1 条为 `casual`、至少 1 条为 `paraphrase`；
- 同一意图内变体规范化后互不相同；
- 至少 1 条 `paraphrase` 变体与标准说法的实词重合率低于 50%（确定性分词计算，停用词表随实现固定）；
- `distractorsZh` 恰好 3 条，互不相同，且均不等于 `meaningZh`；
- `suggestedResponses` 数量在 `[1, 2]` 区间；
- 所有英文字段必须包含拉丁字母；
- 违反任一红线：纠错重试 1 次，仍失败落 `failed (AI_INVALID_OUTPUT)`。

### 6.2 陪练提示词（修订 I4 契约）

- **上下文新增**：本课对方意图的标准说法与变体（仅课程内模式；场景大考汇总全部活跃小节，单意图截断至 2 条变体以控制长度）；
- **规则新增**：
  - 不得逐字使用教材示范对话或变体原句，需要用自己的话表达同样的意思；
  - 每场对话至少提出一次场景内合理、但教材未覆盖的提问或情况；
- 输出 Schema 不变；以上两条不作为运行时红线（避免额外重试成本），由 eval 断言与人工复核保证。

### 6.3 Eval 样例

- `evals/lesson-material/cases.yaml`：既有 4 个样例全部按新 Schema 断言；新增 1 个"对方提问方式多变"的样例（如租车柜台）。确定性断言覆盖第 6.1 节全部红线；人工复核变体是否自然、干扰项是否合理；
- `evals/voice-roleplay/cases.yaml`：新增断言：AI 伙伴任一发言与本课示范对话及变体原句的规范化全文不得完全相同；人工复核每场对话是否出现了教材外的合理提问。

## 7. 验收标准

- `[auto]` Given 替身模型返回合法的新版教材，When 教材落库完成，Then `knowledge_items` 中新增 `kind = listening_intent` 的记录且 `listening_json` 非空，`lesson_knowledge_items` 以 `role = listening` 关联；`GET material` 返回的 `listeningIntents` 不包含 `correctOptionId`。
- `[auto]` Given 同一用户已有 `kind = expression` 的表达 `"Do you want full coverage?"`，When 新教材生成标准说法相同的对方意图，Then 两者分别存在为两条独立记录，互不覆盖。
- `[auto]` Given 替身模型连续两次输出违反红线（变体缺少 `casual`、干扰项与正确含义重复，或 `paraphrase` 实词重合率不低于 50%），When 任务结束，Then 教材置为 `failed (AI_INVALID_OUTPUT)` 且不写入任何知识点。
- `[auto]` Given 用户在课程内对某意图提交正确选项且 `usedAssistance = false`，When 服务端判定，Then 写入 `source_type = practice`、`assistance_level = none`、`outcome = pass` 的证据，掌握状态推进至 `independent`；同一 `idempotencyKey` 再次提交返回首次结果且证据条数不变。
- `[auto]` Given 用户提交正确选项但 `usedAssistance = true`，When 服务端判定，Then 证据为 `assistance_level = hint`，掌握状态最高为 `assisted`。
- `[auto]` Given 用户提交错误选项、不存在的 `variantId` 或未关联当前课程的意图，When 服务端处理，Then 分别返回 `201 outcome = fail`、`400 VALIDATION_ERROR`、`404 NOT_FOUND`。
- `[auto]` Given 某意图最近一次听力证据使用了 `v2`，When 调用复习出题接口，Then 返回的 `variantId` 不是 `v2`，且模型调用计数与配额计数均不增加。
- `[auto]` Given 对 `kind = expression` 的条目提交 `answerType = listening_choice`，或对对方意图调用语音转写接口，When 服务端校验，Then 返回 `409 KNOWLEDGE_KIND_MISMATCH` 且不扣配额。
- `[auto]` Given 陪练评测结果的 `demonstratedKnowledgeItemIds` 包含对方意图 ID，When 结束会话落库，Then 不为该对方意图写入任何证据。
- `[auto]` Given 用户 B 调用用户 A 的意图作答、复习出题或知识详情接口，When 服务端校验归属，Then 统一返回 `404 NOT_FOUND`。
- `[auto]` Given 3 个内置预设场景内容包共 12 节预制课程，When 执行 Schema 校验与实例化，Then 全部严格满足新版 `lessonMaterialOutputSchema` 并落库 `kind = listening_intent`。
- `[auto]` Given 未显式配置环境变量 `AI_DAILY_REQUEST_LIMIT` 与 `TTS_DAILY_REQUEST_LIMIT`，When 解析服务端配置，Then 两者默认值均为 `2000`。
- `[auto]` Given 本切片全部代码修改完成，When 执行 `pnpm check` 与 `pnpm build:server`，Then 全部通过。
- `[eval]` Given 运行 `pnpm eval:lesson-material`，When 真实模型完成全部样例生成，Then 100% 满足 Schema 与红线断言，且经维护者复核变体自然、干扰项合理。
- `[eval]` Given 运行 `pnpm eval:voice-roleplay`，When 真实模型完成全部样例，Then 伙伴发言无一与示范对话或变体原句完全相同，且经维护者复核每场均出现教材外的合理提问。
- `[manual]` Given 真机打开一节新生成教材的课程，When 进入"听懂对方"区块完成全部意图的盲听作答，Then 播放为常速、作答前不显示英文、揭示后全部变体可朗读，知识库中对应意图的掌握状态与作答结果一致。
- `[manual]` Given 某对方意图到期，When 在每日复习中作答，Then 听到的说法与上次在课程中听到的不同，揭示与掌握状态变化正确显示。
- `[manual]` Given 真机进入陪练的 `practice` 与 `lesson_exam` / `scenario_exam` 模式，When 伙伴发出语音回复，Then `practice` 模式默认显示对方原文，考试模式默认隐藏对方原文且点击“查看原文”可展开、同时剩余提示次数不变。

## 8. 待定事项

无（维护者已确认全部决策：单课 7–10 条主动表达 + 3–5 个对方意图与每意图 3–4 条变体；考试模式默认隐藏伙伴原文且查看不扣提示次数；复习仅在既有变体间轮换；接受四选一单次猜中风险；暂不新增独立伙伴音色；3 个内置预设场景同步升级至 I9 完整结构并点击直达场景详情页，不保留旧教材兼容分支；`AI_DAILY_REQUEST_LIMIT` 与 `TTS_DAILY_REQUEST_LIMIT` 默认值均调至 `2000`）。
