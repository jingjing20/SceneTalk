---
status: approved
module: review
slice: I11
---

# 学习证据可信度与掌握机制校准（V0.4 首切片）

## 1. 目标与非目标

- **目标**：
  - **消除复习全路径的答案提前暴露**：将知识库（`/knowledge`，开卷自由浏览）与每日复习（`/review`，闭卷能力验证）彻底隔离；首页今日复习卡片与复习队列列表默认采用不泄题的盲测摘要呈现，确保 `assistanceLevel = none` 真实代表无提示盲测提取；
  - **严格沙盒隔离「强化练习（`drill`）」与「正式盲测（`blind`）」**：从知识库详情页、错题本直达的单条练习，以及盲测反馈卡揭晓目标表达后的可选补说，统一持久化为 `review_mode = 'drill'`——采用严格沙盒（不推进独立掌握、失败不降级已有掌握态、不清除正式到期盲测任务、关联错题不参与正式队列优先级判定、不计入每日盲测完成数，但计入连续学习活跃天数），并补齐强化练习后的近期辅助防护窗，避免刚做完明牌练习立刻进入盲测刷出长期晋升；
  - **解耦「复习到期时间（`nextReviewAt`）」与「独立晋升资格（`promotionEligibleAt`）」**：确保失败冷却（`4h`）和同义退避不会绕过真实间隔验证；补齐 `independent -> retained` 的 3 天到期门禁；将听力理解的「慢速播放（`hint`）」与「显示英文原文（`full_reference`）」拆开对齐既有三档辅助枚举；收紧复习中 `full_reference`（直接回退 `assisted`）与 `hint`（温和降一档）的回退规则；
  - **可靠分离「沟通达意」、「真实同义表达」与「AI 目标核验失败」**：采用可空结构化列 `target_demonstrated`（历史未评估记录、听力记录与 AI 核验失败记录保持 `null`，严禁默认 `true` 伪造历史事实）；AI 判定命中目标表达时必须给出用户原话片段，由服务端复用现有规范化能力执行轻量有序结构与纠错冲突核验，避免仅凭实词重合率误判固定搭配和短语动词；真实同义达意按 `[1, 3, 7, 14, 30]` 天递进退避并支持可选补说，AI 核验失败不虚构同义表达也不递增退避阶梯；
  - **保证存量迁移与旧客户端兼容可信度**：非破坏性新增可空列 + 独立幂等存量重算脚本；保留旧客户端请求兼容（不传 `reviewMode` 不报 `400`），但将其落库为 `review_mode = null` 并做保守封顶，绝不把仍会提前露答案的旧版复验认定为新版可靠盲测。
- **非目标**：
  - 不在教材阅读与语音陪练之间新增练习步骤，也不做教材表达卡片内的可选单句造句练习（留归 I12）；
  - 不将尚无任何作答证据的 `exposed` 表达自动推入每日复习队列（首次主动提取闭环留归 I12）；
  - 不改造语音陪练/考试会话的伙伴原文展开、译文查看及语音/文字输入方式统计（考场听说辅助精细记录留归 I12）；
  - 不引入复杂的英文词法分析器、外部 NLP 依赖或重型不规则词典；
  - 不实现跨场景个性化路径重排或历史证据驱动的教材生成（归属 V0.4 后续切片）；
  - 不在 `GET /review/summary`、`GET /review/queue` 等高频读接口中挂载隐式数据库回填写操作。

## 2. 用户流程与交互边界

1. **首页「今日任务」复习卡去剧透（`HomeScreen`）**：
   - 今日复习进度卡移除直接展示待复习英文原句（`topDueItems[].expression`）的标签行；
   - 当存在到期项时，改为展示不泄题的到期结构摘要胶囊（如 `近期出错 2 条`、`待独立验证 4 条`、`到期复验 3 条`，仅展示计数 > 0 的分类），点击进入 `/review`。
2. **复习队列页盲测遮罩（`ReviewQueueScreen` / `ReviewQueueListView`）**：
   - 待复习列表（`dueItems`）与底部折叠的「已独立掌握（可提前复验）」（`masteredItems`）卡片统一采用**盲测遮罩态**，不再展示 `expression`（英文原句 / 听力标准句）、`meaningZh`（中文释义 / 听力四选一正确选项原文）及 `correctedText`（上次纠错正句）；
   - 每张盲测卡片仅展示：`资产类型徽标（我要说的 / 听懂对方）`、`优先原因徽标（近期出错 / 待无提示验证 / 到期复验 / 已掌握）`、`当前掌握状态徽标`、`来源课程标题`（如 `来源：介绍工作职责`）以及不泄题的**正式错因分类提示**（仅取非 `drill` 来源的历史错题分类，如 `上次卡点：语法` / `中式表达`，不显示原句与正句）；
   - 点击顶部「开始今日复习（N 题）」或单点任意队列卡片，均以 `reviewMode = 'blind'`、`assistanceLevel = 'none'` 进入闭卷作答态。用户若想开卷查阅英文、释义、例句与全部变体，统一通过底部「知识库」Tab（`/knowledge`）浏览。
3. **盲测主动表达三类通过反馈与可选补说（`kind = expression`，`reviewMode = 'blind'`）**：
   - **目标已验证通过**（`outcome = 'pass'`、`targetVerificationStatus = 'verified'`）：正常展示掌握度跃迁与下次复习间隔；若受「强化练习后近期辅助防护窗」或「未满晋升间隔」限制未跳级，反馈条明确提示原因（如「刚做过强化练习，本次计为巩固；间隔后请再次独立复验」或「未满 3 天间隔，保持独立掌握并重新起算周期」）。
   - **真实同义达意**（`outcome = 'pass'`、`targetVerificationStatus = 'synonym_pass'`）：本次提交即时落库（计入今日盲测完成数，掌握度不变，按 `[1, 3, 7, 14, 30]` 天退避顺延）。反馈卡正面肯定：「沟通完全自然达意！本次使用了同义表达，本卡目标表达 `<expression>` 尚未验证（掌握状态保持不变）」，底部并列提供：
     - 主按钮 **「下一题」**（无需重答，直接继续）；
     - 次按钮 **「用「`<expression>`」补说」**（进入 `reviewMode = 'drill'` 强化练习态，因目标表达已揭晓，保底按 `hint` 记辅助，绝不直接晋升独立掌握）。
   - **AI 目标核验未通过**（`outcome = 'pass'`、`targetVerificationStatus = 'verification_failed'`）：反馈卡诚实提示「表达已达意，但本次未能可靠核验目标表达 `<expression>` 的使用（掌握状态保持不变，最早 4 小时后可再次盲测）」——**严禁虚构“你使用了同义表达”文案**；底部同样提供主按钮「下一题」与可选次按钮「用「`<expression>`」补说（`drill`）」。
   - 目标已验证、部分通过或失败时，次按钮为「再练一遍」。所有重练入口都进入强化练习。
4. **知识库详情页与错题本直达「强化练习」（`KnowledgeDetailScreen` / `ErrorNotebook` -> `/review?itemId=:id&mode=drill`）**：
   - 表达详情页、对方意图详情页与错题本卡片上的入口文案明确为 **「强化练习（语音）」/「强化练习（听力）」**，跳转路由统一携带 `mode=drill`；
   - `ReviewQueueScreen` 识别 `mode=drill` 后，隐藏盲测晋级引导，顶部展示提示条：「明牌强化练习：不计入每日盲测进度，也不会降级已有掌握度或清除到期盲测任务；刚完成强化练习后短期内再盲测不会立即触发晋升」；
   - 完成后返回来源页并刷新证据时间线（时间线卡片清晰区分「盲测复习」「强化练习」「旧版复验」与目标核验结果）。
5. **听力理解三档辅助交互（课内「听懂对方」与复习听力共用）**：
   - 听力与表达复习共用晋升受限说明，听力揭晓页展示原因。首次提交与幂等重试的反馈一致。揭晓页单独展示原文，知识库时间线仍在反馈中展示本次听到的原文。
   - 常速播放 / 重播（`1.0x`）：`assistanceLevel = 'none'`；
   - 点击「慢速播放（`0.75x`）」：单调升至 `assistanceLevel = 'hint'`（若此前已展开原文则保持 `'full_reference'`）；
   - 点击「显示原文」展开英文句子：单调升至 `assistanceLevel = 'full_reference'`，提示「已查看英文原文（按完整参考辅助记入）」。
6. **重启与异常恢复**：
   - 掌握度、正式到期任务、近期强化练习防护窗与每日盲测完成数全部由数据库事实表确定性派生；杀进程重启后状态完全一致；网络超时沿用 `idempotencyKey` 幂等重试，不重复写证据或错题。

## 3. 业务规则与不变量

### 3.1 核心字段与语义不变量

- **复习执行模式（`ReviewMode`）**：
  - `blind`：新版闭卷正式盲测（事前未暴露目标英文与正确释义）；
  - `drill`：明牌强化练习（知识库/错题本直达，或反馈卡揭晓目标表达后的当场补说）；
  - `null`：非复习来源（`practice` / `conversation`），以及 I11 前历史存量 `review` 记录和**未升级旧客户端未传 `reviewMode` 的兼容提交**。服务端**严禁**将缺失的 `reviewMode` 静默回填为 `'blind'`。
- **目标表达命中事实（`target_demonstrated: boolean | null`）**：
  - `true`：`kind = expression` 的作答经 AI 给出原话片段且通过服务端确定性核验，确认实际使用了目标表达（且 `outcome = 'pass'`、无该知识点关联纠错）；
  - `false`：`kind = expression` 的作答中，AI 明确判定未使用目标表达（真实同义表达），或作答为 `partial / fail`；
  - `null`：**未评估 / 不适用 / AI 核验未通过**——包括：① I11 前历史存量记录（严禁默认 `true` 伪造历史事实）；② `kind = listening_intent` 听力记录；③ 会话级汇总记录（`knowledge_item_id == null`）；④ AI 声称命中但服务端确定性核验未通过的记录（通过 `feedback_json.targetVerificationStatus = 'verification_failed'` 显式区分于历史 `null`）。
- **辅助等级单调序（`AssistanceLevel`）**：`none < hint < full_reference`。
  - 听力理解（课内 `practice` 与复习 `review` 统一）：常速重听 = `none`；`0.75x` 慢速播放 = `hint`；显示英文原文 = `full_reference`；
  - 强化练习（`reviewMode = 'drill'`）：因进入前目标表达已暴露，客户端若上报 `none`，服务端落库前强制归一为至少 `'hint'`（若查看完整参考句或听力原文则记 `'full_reference'`）。
- **错题写入边界（严格保持 I9 既有契约）**：
  - `kind = expression`（含 `drill` 与 `blind`）作答返回有效 `corrections` 时，正常写入 `error_records` 沉淀至错题本；
  - `kind = listening_intent`（含课内、盲测与强化练习）**严格保持 I9 既有契约，绝不写入 `error_records`**。

### 3.2 `deriveKnowledgeMastery` 确定性状态机（解耦到期时间与晋升资格）

纯函数按 `createdAt asc, id asc` 顺序归约 `MasteryEvent[]`，在内存中维护以下确定性累加状态（**不新增物理列**）：
- `state`: `unseen | exposed | assisted | independent | retained`
- `retainedStreak`: `0..4`（对应 `RETAINED_INTERVAL_STEPS_DAYS = [7, 14, 30, 60]`）
- `synonymPassStreak`: `>= 0`（仅对**真实同义达意**递增，对应 `SYNONYM_PASS_BACKOFF_DAYS = [1, 3, 7, 14, 30]`）
- `hasUnresolvedError`: `boolean`
- `nextReviewAt`: `Date | null`（**调度到期时间**：决定何时进入待复习队列，承载正常间隔、4h 冷却与同义退避）
- `promotionEligibleAt`: `Date | null`（**独立晋升资格门槛时间**：与 `nextReviewAt` 彻底解耦，专门记录距离上次独立提取/降级后，何时才满足足额间隔具备向上晋升 `independent -> retained` 或 `retainedStreak + 1` 的资格）
- `pendingIndependentRecheck`: `null | restore | advance`，表示无短期复验、仅可恢复原阶梯或复验后可递进。由事件重放派生，离开 retained 时清除。
- `lastDrillAt`: `Date | null`（最近一次 `review_mode = 'drill'` 的时间戳，用于近期明牌辅助防护）
- `scheduledIntervalHours`: `number | null`

常量定义：
- `INDEPENDENT_REVIEW_INTERVAL_DAYS = 3`（72h）
- `RETAINED_INTERVAL_STEPS_DAYS = [7, 14, 30, 60]`
- `SYNONYM_PASS_BACKOFF_DAYS = [1, 3, 7, 14, 30]`
- `REVIEW_RETRY_COOLDOWN_HOURS = 4`（同时作为 `drill` 后阻止升入 `independent` 的短期防护窗）
- `DRILL_PROMOTION_GUARD_HOURS = 12`（`drill` 后阻止 `independent -> retained` 及 `retainedStreak + 1` 的长期晋升防护窗：覆盖完整日间活动周期，阻断当日明牌预热后立刻盲测刷长期巩固，同时小于 24h 以避免与次日 `+1d` 同义复测产生边界误伤）

逐事件演进规则：

#### 规则 1：强化练习严格沙盒（`sourceType = 'review' && reviewMode = 'drill'`）
- 更新 `lastDrillAt = event.createdAt`；
- **严格沙盒不变量**：
  - 绝不推进至 `independent` 或 `retained`，绝不递增 `retainedStreak`，绝不修改 `synonymPassStreak` 与 `hasUnresolvedError`；
  - 若当前已处于 `assisted / independent / retained`：无论本次 `drill` 结果是 `pass`、`partial` 还是 `fail`，**一律不改变既有 `state`、`retainedStreak`、`promotionEligibleAt` 与既有 `nextReviewAt`**（绝不因浏览答案或试造新句出错惩罚已有掌握状态，也绝不清除或推迟原本已到期的正式盲测任务）；
  - 仅当当前为无排期的 `unseen / exposed`（`nextReviewAt === null`）时，按严格互斥优先级执行首次引导：
    1. **优先级 1（`outcome = 'fail'`）**：仅推进 `unseen -> exposed`，保持 `nextReviewAt = null`；
    2. **优先级 2（`outcome = 'partial'`）**：优先于 `targetDemonstrated = false` 判定，推进 `state = 'assisted'`，`scheduledIntervalHours = 4`，`nextReviewAt = createdAt + 4h`（用户已产出部分有效表达并沉淀纠错，4 小时后进入正式盲测）；
    3. **优先级 3（`outcome = 'pass'`）**：
       - 若 `targetDemonstrated !== false && !targetVerificationFailed`（听力通过或表达目标核验通过）：推进 `state = 'assisted'`，`scheduledIntervalHours = 4`，`nextReviewAt = createdAt + 4h`；
       - 否则（真实同义 `targetDemonstrated === false` 或 AI 核验失败 `targetVerificationFailed === true`，即本次尚未真正练到目标表达）：仅推进 `unseen -> exposed`，保持 `nextReviewAt = null`。

#### 规则 2：正式盲测中「AI 目标核验未通过」（`sourceType = 'review'` 非 `drill`、`outcome = 'pass'`、`assistanceLevel = 'none'`、`targetVerificationFailed === true`）
- **严禁当成同义表达处理**：不晋升、不降级、不修改 `retainedStreak` 与 `promotionEligibleAt`，且**绝不递增 `synonymPassStreak`**；
- **防本轮死循环短冷却**：`candidate = createdAt + 4h`；若原 `nextReviewAt` 晚于 `candidate`（未到期提前复验）则保留原 `nextReviewAt`，否则设 `nextReviewAt = candidate`、`scheduledIntervalHours = 4`。

#### 规则 3：正式盲测中「真实同义达意」（`sourceType = 'review'` 非 `drill`、`outcome = 'pass'`、`assistanceLevel = 'none'`、`targetDemonstrated === false`）
- **不晋升、不降级**：保持 `state`、`retainedStreak` 与 **`promotionEligibleAt` 完全不变**（若为 `unseen` 则置为 `exposed`）；
- **递进退避调度**：`synonymPassStreak += 1`，取 `days = SYNONYM_PASS_BACKOFF_DAYS[min(synonymPassStreak - 1, 4)]`（`1 -> 3 -> 7 -> 14 -> 30` 天），`candidate = createdAt + days`；若原 `nextReviewAt` 晚于 `candidate` 则保留原 `nextReviewAt`（不缩短原未来排期），否则设 `nextReviewAt = candidate`、`scheduledIntervalHours = days * 24`。

#### 规则 4：旧客户端 / 历史未声明模式的兼容复习（`sourceType = 'review' && reviewMode === null`）
- 若 `outcome in ['partial', 'fail']` 或 `assistanceLevel in ['hint', 'full_reference']`：按规则 6 与规则 7 正常回退与冷却；
- 若 `outcome = 'pass' && assistanceLevel = 'none'`（且非核验失败、非同义）：
  - **保守可信度封顶**：因无法证明作答前未在旧界面看到答案，**绝不允许晋升 `independent -> retained`、绝不递增 `retainedStreak`，且 `unseen / exposed / assisted` 最高仅推进至 `assisted`（`nextReviewAt = createdAt + 4h`）**；
  - 若原状态已为 `independent` 或 `retained`（如来自课内盲听或陪练证据）：保持原 `state` 与 `retainedStreak` 不降级也不晋升，且**绝不按 7/14/30/60 天长周期续期**；仅做短期排期保护：`shortDelay = createdAt + 3d`（72h），设 `nextReviewAt = max(previousNextReviewAt, shortDelay)`，`promotionEligibleAt = max(promotionEligibleAt, shortDelay)`（已到期时延后 3 天保证旧客户端队列不卡死，并等待新版可靠盲测恢复长周期；未到期时不缩短原排期也不借机续期 60 天）。

#### 规则 5：新版正式盲测无提示通过且目标已验证，以及 `practice / conversation` 无提示命中（`outcome = 'pass' && assistanceLevel = 'none'`，`!targetVerificationFailed` 且 `targetDemonstrated !== false`）
- 清除 `hasUnresolvedError = false`、`synonymPassStreak = 0`；
- 计算近期强化练习防护状态：
  - `withinShortDrillGuard = (lastDrillAt !== null && createdAt.getTime() - lastDrillAt.getTime() < REVIEW_RETRY_COOLDOWN_HOURS * 3600_000)`（`< 4h`）
  - `withinLongDrillGuard = (lastDrillAt !== null && createdAt.getTime() - lastDrillAt.getTime() < DRILL_PROMOTION_GUARD_HOURS * 3600_000)`（`< 12h`）
- 分场景演进：
  1. **`sourceType = 'review' && reviewMode = 'blind'` 且当前为 `independent`**：
     - 独立晋升资格条件：`eligible = (promotionEligibleAt !== null && createdAt.getTime() >= promotionEligibleAt.getTime()) && !withinLongDrillGuard`；
     - 若 `eligible === true`：晋升 `state = 'retained'`、`retainedStreak = 1`，设 `hours = 7 * 24`，`nextReviewAt = createdAt + 7d`，`promotionEligibleAt = createdAt + 7d`；
     - 若 `eligible === false`（未跨过 3 天晋升门槛——含 `retained + partial` 4 小时后回测、未到期提前盲测、或 12 小时内刚做过 `drill`）：保持 `state = 'independent'`、`retainedStreak = 0`，完成当次任务并重算 `hours = 3 * 24`，`nextReviewAt = createdAt + 3d`，`promotionEligibleAt = createdAt + 3d`。
  2. **`sourceType = 'review' && reviewMode = 'blind'` 且当前为 `retained`**：
     - **近期强化练习排期保护（`withinLongDrillGuard === true`）**：保持 `retained` 和原阶梯，先记录本次短期复验权限，再设 `scheduledIntervalHours = 72`、`nextReviewAt = promotionEligibleAt = createdAt + 3d`。此处 72h 仅是复验门槛。
     - **持续保护**：首次触发时若已满足原 `promotionEligibleAt`，记录 `advance`，否则记录 `restore`。再次触发防护或提前通过均重算 72h，保留首次决定。非复习通过不能解除保护。满 72h 且脱离防护的可靠盲测通过后清除标记，`advance` 正常递进（封顶保持），`restore` 只恢复原阶梯并提示原间隔未满。两者均从此次通过起算完整的对应阶梯。
     - **非防护期且无待完成的短期复验**：
       - 若 `promotionEligibleAt !== null && createdAt.getTime() >= promotionEligibleAt.getTime()`：`retainedStreak = min(retainedStreak + 1, 4)`；否则（未到期提前盲测）保持 `retainedStreak` 不变；
       - 取 `hours = retainedStepHours(retainedStreak)`（`7 / 14 / 30 / 60d`），设 `scheduledIntervalHours = hours`，`nextReviewAt = createdAt + hours`，`promotionEligibleAt = createdAt + hours`。
  3. **`sourceType = 'review' && reviewMode = 'blind'` 且当前为 `unseen / exposed / assisted`**：
     - 若 `withinShortDrillGuard === true`（4 小时内刚做过明牌 `drill`）：受近期辅助防护，**不晋升 `independent`**，保持/置为 `state = 'assisted'`，`retainedStreak = 0`，`promotionEligibleAt = null`，`scheduledIntervalHours = 4`，`nextReviewAt = createdAt + 4h`；
     - 否则：晋升 `state = 'independent'`、`retainedStreak = 0`，`scheduledIntervalHours = 72`，`nextReviewAt = createdAt + 3d`，`promotionEligibleAt = createdAt + 3d`。
  4. **非复习渠道（`practice` / `conversation`）**：
     - 若当前为 `retained` 且短期复验尚未完成，保留原复验权限、排期和间隔门槛。
     - 若当前为 `retained` 且无待完成的短期复验，保持 `retained` 与 `retainedStreak` 不变，`candidate = createdAt + retainedStepHours(retainedStreak)`，`nextReviewAt = max(nextReviewAt, candidate)`，`promotionEligibleAt = max(promotionEligibleAt, candidate)`；
     - 否则：置为 `state = 'independent'`、`retainedStreak = 0`，`scheduledIntervalHours = 72`，`nextReviewAt = createdAt + 3d`，`promotionEligibleAt = createdAt + 3d`。

#### 规则 6：借助辅助通过（`outcome = 'pass' && assistanceLevel in ['hint', 'full_reference']`，非 `drill`）
- 重置 `synonymPassStreak = 0`；绝不晋升 `independent` 或 `retained`；
- **在 `sourceType = 'review'` 中使用 `full_reference`（口语看参考整句 / 听力显示英文原文）**：
  - 一律直接回退至 `state = 'assisted'`，`retainedStreak = 0`，`promotionEligibleAt = null`，`scheduledIntervalHours = 4`，`nextReviewAt = createdAt + 4h`；
- **在 `sourceType = 'review'` 中使用轻提示 `hint`（口语看关键词+句型骨架 / 听力 `0.75x` 慢速）**：
  - 若当前为 `retained`：**温和降一档至 `state = 'independent'`**，`retainedStreak = 0`，`scheduledIntervalHours = 72`，`nextReviewAt = createdAt + 3d`，`promotionEligibleAt = createdAt + 3d`；
  - 若当前为 `independent / assisted / exposed / unseen`：置为 `state = 'assisted'`，`retainedStreak = 0`，`promotionEligibleAt = null`，`scheduledIntervalHours = 4`，`nextReviewAt = createdAt + 4h`；
- **在非复习渠道（`practice` / `conversation`）中使用 `hint` 或 `full_reference`**：
  - 若当前为 `unseen / exposed`：置为 `assisted`，`retainedStreak = 0`，`promotionEligibleAt = null`，`scheduledIntervalHours = 0`，`nextReviewAt = createdAt`；
  - 若当前已为 `independent / retained`：
    - **单条目精准完整辅助（`sourceType = 'practice' && assistanceLevel = 'full_reference'`，如课内听力点开该条目的英文原文）**：直接回退至 `state = 'assisted'`，`retainedStreak = 0`，`promotionEligibleAt = null`，`scheduledIntervalHours = 0`，`nextReviewAt = createdAt`（立即进入正式盲测验证）；
    - **单条目轻辅助或会话级辅助（`sourceType = 'practice' && hint`，或 `sourceType = 'conversation' && hint | full_reference`）**：保持既有 `state`、`retainedStreak`、`nextReviewAt` 与 `promotionEligibleAt` **完全不变**（既不因陪练整场最高辅助误伤其他已掌握表达，也**绝不借辅助通过顺延 7/14/30/60 天长期排期**）。

#### 规则 7：部分通过、失败或陪练错题（`outcome in ['partial', 'fail']` 或 `conversation_error`，非 `drill`）
- `hasUnresolvedError = true`，`retainedStreak = 0`，`synonymPassStreak = 0`；
- 状态回退与 `promotionEligibleAt` 同步设置：
  - `outcome = 'partial'`：
    - `unseen / exposed -> assisted`（`promotionEligibleAt = null`）；
    - `retained -> independent`（**关键校准**：`nextReviewAt = createdAt + 4h` 用于及时回炉纠偏，但 **`promotionEligibleAt = createdAt + 3d`**，确保 4 小时后即使答对也不能直接跳回 `retained`，必须再过完整 3 天独立期）；
    - `sourceType = 'review'` 且当前为 `independent` -> `assisted`（`promotionEligibleAt = null`）；
  - `outcome = 'fail'` 或 `conversation_error`：
    - `unseen -> exposed`（`promotionEligibleAt = null`）；
    - `independent / retained -> assisted`（`promotionEligibleAt = null`）；
- 冷却调度：`sourceType = 'review'` 设 `scheduledIntervalHours = 4`、`nextReviewAt = createdAt + 4h`；`practice / conversation / conversation_error` 设 `scheduledIntervalHours = 0`、`nextReviewAt = createdAt`。

### 3.3 提前盲测顺延与近期强化练习防护的长期验证机制说明

- **提前盲测必须顺延 `nextReviewAt` 与 `promotionEligibleAt`**：长期巩固（`3/7/14/30/60d`）验证的是连续无提取空白期后的独立回忆。任何一次提前盲测提取都会刷新记忆痕迹，因此未到期提前盲测通过后**不跳级，并从本次提取时刻重新起算完整当前阶梯间隔**，确保下一次具备晋升资格时距上次提取真正跨过足额天数（触发短期复验时同样适用，提前触发后即使复验日已跨过原到期时间，也须从复验通过重新起算原阶梯）。
- **冷却/退避与晋升门槛分离**：`nextReviewAt` 仅控制“何时再考一次”（如 4h 冷却、1d 同义退避），`promotionEligibleAt` 独立守护“何时有资格向上升档”，两者互不污染。
- **强化练习后近期辅助防护**：明牌 `drill` 严格遵守沙盒原则（不惩罚、不清除到期任务），同时通过 `lastDrillAt` 在 4 小时内拦截 `independent` 晋升、在 12 小时内拦截 `retained` 晋升与长期续期（已达 60 天阶梯的 `retained` 条目保持等级与阶梯不降级，改为安排 3 天后短期独立复验，可靠通过后再恢复长周期），使“先去知识库做一遍明牌练习 -> 2 分钟后切回盲测拿长期巩固或白嫖 60 天续期”完全失效。

### 3.4 轻量确定性目标表达核验规则（`verifyTargetDemonstration` 纯函数）

遵循克制原则：**不引入复杂词法分析器或庞大词典**，直接复用 I6 [shadowing-and-voice-review.md](../../learning/features/shadowing-and-voice-review.md) 既有 `shadowing-matcher.ts` 的 `tokenizeCanonical` 缩略展开与规范化分词能力，执行 4 步轻量确定性核验（返回 `{ passed: boolean, reason?: 'outcome_not_pass' | 'has_correction' | 'missing_quote' | 'quote_not_found' | 'structure_mismatch' }`）：

1. **结果与纠错冲突校验**：必须满足 `outcome === 'pass'`，且该 `knowledgeItemId` 未出现在本次 `corrections` 中；
2. **原话真实性校验（防模型幻觉）**：
   - 将 AI 返回的 `matchedSegment` 与用户真实输入（单题 `userAnswer`，或陪练中用户任一轮 `textEn`）各自执行既有 `tokenizeCanonical`；
   - `segmentTokens` 非空，且**必须是某条用户真实发言 `userTokens` 的连续子序列**（否则判 `quote_not_found`）；
3. **关键短语结构保留与极简词形等价**：
   - 对目标 `KnowledgeItem.expression` 剥离显式占位符号（`...`、`[...]`、`sb.`、`sth.`、`someone`、`something`、`one's`），经 `tokenizeCanonical` 切分为目标词序列，仅忽略句首/句内可替换的冠词与人称代词（`a, an, the, i, you, we, they, he, she, my, your, our, their, his, her, it`），**完整保留所有实词以及所有介词/小品词/功能结构词（如 `for, after, in, out, up, off, with, on, at, to, of, into, over, about, from, by, down, back, away, through, could, would, how, much` 等）**，形成有序关键结构序列 `structureTokens`；
   - 定义极简单词等价函数 `isTokenMatch(targetTok, userTok)`：
     - **介词、小品词及短功能词（长度 `<= 2` 或属于固定介词/小品词集合）**：要求**精确相等**（绝不做模糊词尾匹配）；
     - **3 个高频助动词族**：`be <-> {be, am, is, are, was, were, been, being}`、`have <-> {have, has, had, having}`、`do <-> {do, does, did, done, doing}`；
     - **其余长度 `>= 3` 的实词**：允许完全相等或极简规则词尾归一化匹配（`-ies/-ied -> -y`、`-ing/-ed/-es/-s/-d` 规整及双写末辅音还原，如 `use/using`、`look/looks/looked/looking`、`check/checked/checking`、`plan/planned/planning`）；
4. **有序结构匹配判定**：
   - **固定搭配、短语与短语动词（`usageSlot === 'phrase'` 或 `structureTokens.length <= 5`，且所有介词/小品词均在列）**：要求 `structureTokens` 中的**全部关键结构词按原先后顺序在 `segmentTokens` 中依次出现**（其中位于词组首位的 `be` 允许匹配 `am/is/are/was/were/be/been/being`）；
     - 反例 1：`be responsible for`（`[be, responsible, for]`）对比 `"I'm a responsible employee"` -> 缺少按序跟随的 `for` -> **`structure_mismatch`**；
     - 反例 2：`look after`（`[look, after]`）对比 `"I'm looking for my keys"` -> 缺少按序跟随的 `after`（`for !== after`）-> **`structure_mismatch`**；
     - 反例 3：`look for`（`[look, for]`）对比 `"Please look after my dog"` -> 缺少 `for` -> **`structure_mismatch`**；
     - 反例 4：`be responsible for` 对比 `"I manage the frontend team"` -> 无核心结构词 -> **`structure_mismatch`**；
     - 正例：`be responsible for` 对比 `"I'm mainly responsible for maintaining our pipeline"`（`am -> responsible -> for`）、`look after` 对比 `"I was looking after my sister"`（`looking -> after`）-> **通过**；
   - **长句型与整句（`usageSlot in ['pattern', 'sentence']` 且 `structureTokens.length > 5`）**：要求 `structureTokens` 在 `segmentTokens` 中的有序子序列命中率 `>= 0.7`，且其中包含的所有核心介词/小品词按序命中，否则判 `structure_mismatch`。

### 3.5 正式复习计数、连续活跃天数与队列优先级隔离

- **每日正式盲测完成数（`completedReviewCountToday`）**：统一口径为**仅统计新版可靠正式盲测**——统计当前本地自然日内 `evidence_records` 中 **`source_type = 'review'`、`review_mode = 'blind'` 且 `knowledge_item_id IS NOT NULL`** 的去重 `knowledge_item_id` 数量。`review_mode = 'drill'`（强化练习）与 `review_mode = null`（历史存量记录及旧客户端未声明模式的兼容提交）均不计入今日正式盲测完成数；新版正式盲测的同义通过与核验未通过均正常计入。
- **连续学习活跃天数（`streakDays`）**：保持现有活跃日口径——任一本地自然日内存在至少 1 条当前用户的 `evidence_records`（**包含 `review_mode = 'drill'` 强化练习**）或至少 1 条 `lesson_progress.completed_at`，即记为活跃日。
- **正式队列优先级与错因查询严格排除 `drill`（与严格沙盒保持完全一致）**：
  - 队列与掌握度归约共用错误状态规则。作答来源限 `practice / review / conversation`，作答与关联错题查询都须保留 NULL 模式并排除 `drill`。
  - 对每个知识点，取最近能改变错误状态的作答和最近关联陪练错题，按与掌握度归约一致的时间、ID 顺序判定。无有效事件时默认为无未解决错误。
  - 以下事件会标记错误仍未解决，包括非强化的 `partial / fail`（含没有错题记录的听力）和关联陪练错题。只有规则 5 的可信无辅助通过能清除标记。强化练习、旧版复习通过、同义达意、核验失败和辅助通过均保留原值。
  - 最近的非强化错题仍可用于展示错因。错因展示独立于优先级判定，强化练习错题仅在错题本沉淀。

## 4. 状态流转与异常处理

```mermaid
stateDiagram-v2
    [*] --> unseen
    unseen --> exposed: 教材曝光 / 盲测同义或核验失败
    unseen --> assisted: drill首次激活 / 辅助通过 / 旧版兼容通过
    exposed --> assisted: 辅助通过 / partial / drill首次激活 / 旧版兼容通过
    exposed --> independent: 盲测无提示 pass(目标已验证且距drill>=4h) / 陪练或课内盲听无提示 pass
    assisted --> independent: 盲测无提示 pass(目标已验证且距drill>=4h) / 陪练或课内盲听无提示 pass
    independent --> retained: 盲测无提示 pass(目标已验证 且 >=promotionEligibleAt 且 距drill>=12h)
    independent --> independent: 未满promotionEligibleAt或距drill<12h / 同义退避 / 核验失败(+4h) / drill沙盒 / 旧版兼容
    retained --> retained: 到期且可靠盲测通过才递进 / 提前触发短期复验仅恢复原阶梯 / 同义退避 / 核验失败 / drill沙盒
    retained --> independent: 盲测轻提示(hint) pass(+3d) / 盲测partial(next=+4h, eligible=+3d)
    retained --> assisted: 盲测完整参考或听力看原文(full_reference) / 盲测fail / 陪练出错
    independent --> assisted: 盲测轻提示或完整参考 / 盲测partial或fail / 陪练出错
```

### 异常矩阵

| 异常场景 | HTTP / 状态表现 | 系统处理与恢复策略 |
| --- | --- | --- |
| 听力提交既未传 `assistanceLevel` 也未传兼容字段 `usedAssistance`，或枚举值非法 | `400 VALIDATION_ERROR` | 拦截于 API 边界，不落库 |
| `reviewMode` 传入 `'blind' \| 'drill'` 以外的值 | `400 VALIDATION_ERROR` | 拦截于 API 边界，不调模型、不落库 |
| 单题评测模型返回 `usedTargetExpression = true` 但 `matchedUserSegment` 为空（或为 `false` 却非空） | 内部纠错重试最多 1 次；仍非法返回 `502 AI_INVALID_OUTPUT` | 不写脏证据，客户端保留输入可重试 |
| 模型返回 `usedTargetExpression = true` 但原话引用不存在或未通过关键短语结构核验（如 `responsible employee` / `look for` 混入） | 正常返回 `200/201`，落库 `target_demonstrated = null`、`targetVerificationStatus = 'verification_failed'` | 不虚构同义表达、不递增 `synonymPassStreak`、不晋升掌握度，施加 4h 短冷却防死循环 |
| 陪练总结模型在 `demonstratedKnowledgeItems` 返回无效 UUID、纠错冲突项或未通过确定性结构核验项 | 正常返回 `200`，服务端静默剔除不合规项 | 仅通过核验的表达落库知识点级 `EvidenceRecord`，不影响会话任务通关 |
| 旧客户端省略 `reviewMode` 调用复习提交 | 正常返回 `200/201`，落库 `review_mode = null` | 保守封顶不晋升 `independent / retained`、不计入今日正式盲测完成数；对既有 `independent / retained` 仅做 `+3d` 短期排期顺延（绝不续期 60 天），保证旧客户端队列可用 |
| 重复提交相同 `idempotencyKey` | 返回首次已落库结果 | 唯一索引冲突回查幂等返回，不重复扣配额或重复计数 |

## 5. 接口与数据变更

### 5.1 API 契约（前缀 `/api/v1`，向后兼容）

| 方法与路径 | 变更类型 | 请求 / 响应契约与旧客户端兼容 |
| --- | --- | --- |
| `GET /api/v1/review/summary?tzOffsetMinutes=480` | 增量扩展 | 保留全部既有字段（含 `topDueItems` 兼容旧客户端，新客户端首页不再渲染其中的英文表达）；新增：<br>`dueBreakdown: { recentErrorCount: number, needsIndependentCount: number, scheduledDueCount: number }` |
| `GET /api/v1/review/queue?tzOffsetMinutes=480` | 兼容保留 | 响应结构保持不变（`latestError` 仅取非 `drill` 来源错题）；新客户端卡片执行盲测遮罩，不渲染 `expression / meaningZh / wrongText / correctedText`，仅展示类型、优先级、状态、来源课程与 `latestError.category` |
| `POST /api/v1/review/items/:knowledgeItemId/attempts` | 增量扩展 + 旧参数兼容 | **请求体扩展**：<br>- 新增可选 `reviewMode?: "blind" \| "drill"`（**缺省不填时服务端落库 `null`，绝不默认为 `"blind"`**）；<br>- `listening_choice` 分支新增可选 `assistanceLevel?: "none" \| "hint" \| "full_reference"`，兼容保留旧布尔字段 `usedAssistance?: boolean`（仅当 `assistanceLevel` 未传时，`true -> "hint"`、`false -> "none"`；两者至少传一）。<br>**响应体扩展**（保留全部既有字段）：<br>- `reviewMode: "blind" \| "drill" \| null`<br>- `targetDemonstrated: boolean \| null`<br>- `targetVerificationStatus: "verified" \| "synonym_pass" \| "verification_failed" \| "not_applicable"`<br>- `matchedUserSegment: string \| null`<br>- `targetExpression: string`（供同义/核验未通过反馈卡及可选 `drill` 补说使用） |
| `POST /api/v1/lessons/:lessonId/listening-checks` | 增量扩展 + 旧参数兼容 | 请求体新增可选 `assistanceLevel?: "none" \| "hint" \| "full_reference"`，兼容保留 `usedAssistance?: boolean`（映射规则同上）；响应按实际三档返回 `assistanceLevel` |
| `GET /api/v1/knowledge/items/:knowledgeItemId` | 增量扩展 | `evidences[]` 每项增量返回 `reviewMode: "blind" \| "drill" \| null`、`targetDemonstrated: boolean \| null` 与 `targetVerificationStatus: string \| null` |
| `POST /api/v1/conversations/:sessionId/finish` | 兼容收紧 | 继续保留 `demonstratedKnowledgeItemIds: string[]`（仅含通过确定性结构核验后的 ID），增量返回 `demonstratedItems: Array<{ knowledgeItemId: string, matchedUtteranceSegment: string }>` |

### 5.2 数据模型与迁移策略（PostgreSQL，`snake_case`）

非破坏性增量迁移（本地与云端直接 `prisma migrate deploy`，无锁表重写，零存量破坏）：

1. 新增枚举：
   ```prisma
   enum ReviewMode {
     blind
     drill
   }
   ```
2. `evidence_records` 表新增两列可空字段（**无 `DEFAULT` 伪造值**）：
   - `review_mode "ReviewMode" NULL`
   - `target_demonstrated BOOLEAN NULL`
3. 不新增额外状态快照表或冗余列；`promotionEligibleAt`、`lastDrillAt`、`pendingIndependentRecheck`、`synonymPassStreak` 全部由纯函数从不可变 `evidence_records` 实时确定性归约。

### 5.3 历史证据兼容、保守重算影响与安全运维策略

1. **历史事实零伪造**：迁移后既有全部 `evidence_records` 的 `review_mode` 与 `target_demonstrated` 保持 `NULL`，不执行任何伪造历史事实的 SQL 回填。
2. **保守重算的实际影响（已由维护者确认接受）**：
   - 因历史旧版 `/review` 列表曾提前展示答案，重算时 `source_type = 'review' && review_mode = null` 按保守封顶规则执行，实际会产生以下可预期状态校准：
     - 历史上**即使已满足时间间隔、但依靠旧版 `review` 晋升的 `retained` 条目**会回退（若此前已有课内盲听 `practice` 或陪练 `conversation` 独立证据则回退至 `independent`；若仅依赖旧版 `review` 则回退至 `assisted`）；
     - 历史上**仅依靠旧版 `review` 获得的 `independent` 条目**会回退至 `assisted`，待通过新版闭卷盲测重新验证；
     - 通过 I9 课内盲听（`practice`）或陪练/考试（`conversation`）获得的 `independent` 证据完整保留。
3. **存量掌握状态独立重算命令与安全护栏（不在读接口热路径或部署启动时自动执行）**：
   - 在 `apps/server` 提供独立幂等维护命令 `pnpm --filter @scenetalk/server mastery:recompute`，支持 **`--dry-run` 预览模式**（只读试算并打印受影响条目数与各类状态迁移汇总如 `retained -> independent / assisted`、`independent -> assisted`，不写入数据库）；
   - 在已构建的容器中可从 `apps/server` 执行 `node dist/modules/review/recompute.js --dry-run`。参数错误时输出用法并退出，不连接数据库。
   - **安全运维约束**：严禁在 `prisma migrate deploy`、Docker 启动入口或应用启动钩子中自动执行云端重算；正式执行前必须先完成个人数据库备份（如 `pg_dump`）并人工核对 `--dry-run` 预览结果，再由维护者显式手动执行一次（支持幂等重跑）。

### 5.4 关联权威文档

关联契约按以下分工维护。
- [docs/modules/review/overview.md](../overview.md)：补充 `blind / drill` 严格沙盒、`promotionEligibleAt` 晋升解耦与目标表达确定性核验职责；
- [docs/modules/review/features/mastery-and-review.md](mastery-and-review.md)：同步盲测队列遮罩、轻提示温和回退、`target_demonstrated`、队列排除 `drill` 错题与接口扩展字段；
- [docs/modules/review/features/spaced-repetition-and-daily-plan.md](spaced-repetition-and-daily-plan.md)：同步 `promotionEligibleAt` 门禁、`drill` 防护窗、同义退避阶梯 `[1, 3, 7, 14, 30]`、`completedReviewCountToday` 仅统计 `review_mode = 'blind'` 与 `streakDays` 包含 `drill` 规则；
- [docs/modules/learning/features/listening-comprehension.md](../../learning/features/listening-comprehension.md)：将第 2、3、5 节听力辅助由布尔 `usedAssistance` 更新为三档 `assistanceLevel`（慢速=`hint`、看原文=`full_reference`）；
- [docs/modules/learning/features/active-practice.md](../../learning/features/active-practice.md)：同步 `PracticeEvaluatorService` 可选 `targetExpression / targetUsageSlot` 输入与 `usedTargetExpression / matchedUserSegment` 输出契约；
- [docs/modules/conversation/features/voice-roleplay.md](../../conversation/features/voice-roleplay.md)：同步 `demonstratedKnowledgeItems` 原话依据与服务端确定性结构核验规则；
- [docs/modules/knowledge/features/knowledge-and-errors.md](../../knowledge/features/knowledge-and-errors.md)：同步详情页/错题本「强化练习（`mode=drill`）」入口语义与证据时间线新增字段；
- [docs/product/roadmap.md](../../../product/roadmap.md)：更新 V0.4 切片表中 I11 的验收状态。

## 6. AI 契约

### 能力 A：单题语义评测扩展（`PracticeEvaluatorService`）

- **上下文输入组装**（在既有输入上新增可选目标表达块）：
  - `targetExpression?: string`（来自 `KnowledgeItem.expression`，上限 140 字符）
  - `targetUsageSlot?: "phrase" | "sentence" | "pattern"`（来自 `KnowledgeItem.usageSlot`）
  - Prompt 明确指示：先按真实沟通优先原则判定 `outcome`；再独立判断 `<user_answer>` 是否实际使用了该目标表达（允许合法词形变化与槽位填充，固定搭配与短语动词须完整包含关键介词/小品词，如 `responsible employee` 不算 `be responsible for`、`look for` 不算 `look after`，完全不同的同义表达必须判 `false`）。
- **结构化输出 Schema（Zod 强校验）**：
  ```json
  {
    "outcome": "pass | partial | fail",
    "overallFeedback": "string (8-220 chars, 中文具体评价)",
    "naturalRewrite": "string (4-220 chars, 自然地道英文改写；当 outcome=pass 且 usedTargetExpression=false 时，优先提供融合 targetExpression 的自然示范句)",
    "usedTargetExpression": "boolean (未传入 targetExpression 时默认为 false)",
    "matchedUserSegment": "string | null (1-220 chars；当 usedTargetExpression=true 时必填摘自 <user_answer> 的连续英文原话片段；当 usedTargetExpression=false 时必须为 null)",
    "corrections": [
      {
        "category": "grammar | word_choice | chinglish | missing_info | tone",
        "originalSegment": "string (1-120 chars)",
        "suggestedSegment": "string (1-120 chars, 含英文)",
        "reasonZh": "string (6-160 chars)"
      }
    ]
  }
  ```
- **确定性校验与失败策略**：
  - Schema 红线：`partial / fail` 必须含 `>= 1` 条 `corrections`；英文字段必须含 `[A-Za-z]`；`usedTargetExpression === true` 时 `matchedUserSegment` 非空且含英文，`false` 时必须为 `null`；不合规则携带摘要自动纠错重试最多 1 次，仍失败抛 `502 AI_INVALID_OUTPUT`；
  - Schema 通过后，`partial / fail` 优先写入 `target_demonstrated = false`、`targetVerificationStatus = not_applicable`。仅 `pass` 执行以下分类：若 `usedTargetExpression === true`，服务端运行 `verifyTargetDemonstration`：通过则 `target_demonstrated = true`（`verified`），未通过则 `target_demonstrated = null`（`verification_failed`）；若 `usedTargetExpression === false`，则 `target_demonstrated = false`（`outcome === 'pass'` 时为 `synonym_pass`）。

### 能力 B：陪练与考试评估目标表达依据扩展（`ConversationCoachService.evaluateSession`）

- **Prompt 与 Schema 变更**：
  - 移除 System Prompt 中 `(or clear natural equivalents of that target expression)` 的宽泛许可，要求仅摘录用户实际说出的目标表达（保留固定搭配和短语动词的完整结构）；
  - 模型输出由 bare UUID 列表升级为：
    ```json
    {
      "demonstratedKnowledgeItems": [
        {
          "knowledgeItemId": "string (uuid)",
          "matchedUtteranceSegment": "string (2-220 chars, 摘自 Learner 发言轮次的连续英文原话片段)"
        }
      ]
    }
    ```
- **服务端运行时确定性过滤**：逐条验证有效 `kind = expression` 候选归属、无 `corrections` 冲突且通过 `verifyTargetDemonstration`，未通过项静默剔除，通过项写入 `target_demonstrated = true` 并映射到响应的 `demonstratedKnowledgeItemIds` 与 `demonstratedItems`。

### Eval 样例规划

1. `evals/active-practice/cases.yaml`（`pnpm eval:active-practice`）：
   - 补齐 `targetExpression` 输入并新增 4 个核心对照样例：
     - 真实同义达意：`be responsible for` vs `"I manage the frontend infrastructure team."` -> `outcome = pass`, `targetDemonstrated = false`（`synonym_pass`）；
     - 固定搭配伪命中反例：`be responsible for` vs `"I'm a very responsible employee on this team."` -> 不得通过目标核验；
     - 短语动词伪命中反例：`look after` vs `"I'm looking for my passport right now."` -> 不得通过目标核验；
     - 合法词形变化命中：`be responsible for` vs `"I'm mainly responsible for maintaining our build pipeline."` -> `outcome = pass`, `targetDemonstrated = true`（`verified`）。
2. `evals/voice-roleplay/cases.yaml`（`pnpm eval:voice-roleplay`）：
   - 强化 `mustNotDemonstrateIds` 反例：对话中用 `"I lead the release process"` 达成沟通目标但未使用目标表达 `be in charge of` -> 会话 `outcome = pass` 且 `be in charge of` 不出现在最终 `demonstratedKnowledgeItemIds` 中。

## 7. 验收标准

- `[auto]` **独立晋升资格与冷却解耦（防 4h 绕过间隔）**：Given 某知识点已为 `retained`（14 天阶梯），When 到期盲测作答 `partial` 降为 `independent`（`nextReviewAt = t1 + 4h`、`promotionEligibleAt = t1 + 3d`），并在 `t1 + 4h`（仅隔 4 小时）再次提交正式盲测无提示通过，Then 状态**保持 `independent`（绝不重新晋升 `retained`）**，且 `nextReviewAt` 与 `promotionEligibleAt` 重算为 `t1 + 4h + 3d`；When 等到 `t1 + 4h + 3d` 再次无提示通过，Then 晋升 `retained`（`+7d`）。
- `[auto]` **未满 3 天提前盲测防跳级**：Given 某知识点在 `t0` 首次无提示通过成为 `independent`，When 在 `t0 + 10min` 提交正式盲测无提示通过，Then 状态保持 `independent` 且 `nextReviewAt` 与 `promotionEligibleAt` 顺延至 `t0 + 10min + 3d`。
- `[auto]` **强化练习严格沙盒、首次互斥引导与近期辅助排期保护**：
  - Given 某无排期 `unseen / exposed` 条目首次执行 `drill`，When 分别提交 `fail`、`partial`（`targetDemonstrated = false`）、`pass`（`targetDemonstrated = true`）、`pass`（`targetDemonstrated = false`），Then 严格按互斥优先级分别落入 `exposed(nextReviewAt=null)`、`assisted(+4h)`、`assisted(+4h)`、`exposed(nextReviewAt=null)`，不存在分支重叠；
  - Given 某已到期 `independent`（`nextReviewAt = t0 + 3d`）或 **`retained`（60 天阶梯，`retainedStreak = 4`）**条目，When 用户在到期日完成一次 `reviewMode = 'drill'`（无论 `pass` 或 `fail`），Then 原 `state`、`retainedStreak` 与 `nextReviewAt` 完全不变，`completedReviewCountToday` 不增加，但 `streakDays` 计为活跃日；When 用户在 10 分钟后（`< 12h`）立刻提交该 `retained (60d)` 条目的正式盲测无提示通过，Then **保持 `retained` 与 `retainedStreak = 4` 不降级，且绝不直接续期 60 天，而是安排 `nextReviewAt = +3d`、`promotionEligibleAt = +3d` 的短期独立复验**；When 3 天后脱离 `drill` 再次可靠盲测通过，Then 恢复 `60d` 正常周期；对 `assisted` 条目在 `drill` 后 `< 4h` 内提交正式盲测通过，则保持 `assisted` 并设 `+4h` 冷却。
- `[auto]` 7、14、30 天档提前触发防护，含到期前一小时、重复强化及提前通过，短期复验通过只恢复原档。已满原间隔才触发防护则复验后正常递进。
- `[auto]` 干净通过后同义或核验失败不复活旧错题。旧版复习通过、听力辅助通过不清除未解决错误。听力受限原因幂等回显，强化练习隐藏晋级引导，补说按钮随结果变化。
- `[auto]` 60 天阶梯在强化练习后 10 分钟盲测通过，24 小时后再次通过仍须重算 72 小时。重放历史及穿插陪练都不能提前恢复长周期，满 72 小时可靠盲测通过才恢复 60 天。
- `[auto]` 即使模型声称命中，partial / fail 也优先写 false，不产生同义或核验失败反馈。
- `[auto]` **非复习渠道辅助通过与旧客户端兼容排期保护**：
  - Given 某 `retained`（60 天阶梯）条目，When 在 `conversation` 中产生 `hint / full_reference` 辅助通过证据，Then 保持原 `state`、`retainedStreak`、原 `nextReviewAt` 与 `promotionEligibleAt` 完全不变（绝不顺延 60 天）；When 在 `practice`（课内听力）中产生 `full_reference`（查看英文原文）证据，Then 直接回退至 `assisted`（`nextReviewAt = createdAt`）；
  - Given 旧客户端调用 `POST /review/items/:id/attempts` 未传 `reviewMode`、或调用听力接口仅传 `usedAssistance: true/false`，When 服务端处理，Then 请求成功返回不报 `400`，落库 `review_mode = null`（绝不伪造 `'blind'`），**不计入 `completedReviewCountToday`**（但计入 `streakDays`）；对 `assisted` 条目无法晋升 `independent`，对到期 `retained`（60 天阶梯）条目保持状态不降级且仅做 `+3d` 短期顺延（绝不续期 60 天）。
- `[auto]` **每日正式盲测完成数口径统一**：Given 用户在同一本地自然日内分别提交 1 条 `review_mode = 'blind'`、1 条 `review_mode = 'drill'` 与 1 条旧客户端兼容 `review_mode = null` 复习证据（三条指向不同知识点），When 调用 `GET /api/v1/review/summary` 与 `GET /api/v1/review/queue`，Then `completedReviewCountToday` / `completedTodayCount` 严格为 **`1`**（仅统计 `blind`），且 `streakDays >= 1`。
- `[auto]` **强化练习错题与正式队列优先级严格隔离**：Given 某 `retained` 表达已到期（原优先级为 `scheduled_due`），When 用户在 `reviewMode = 'drill'` 中作答 `partial` 生成一条关联错题写入 `error_records`，Then 错题本可正常查到该错题，但 `GET /api/v1/review/queue` 中该表达仍保持 `retained` 与 `priorityReason = 'scheduled_due'`（绝不因 `drill` 错题被劫持为 `recent_error`）；对 `listening_intent` 执行 `drill` 失败则保持 I9 契约不写 `error_records`。
- `[auto]` **听力三档辅助与轻提示温和回退**：Given 某听力或表达知识点已达 `retained`（60 天阶梯），When 到期正式盲测使用听力「显示原文」或表达「完整参考」（`full_reference`）答对，Then 直接回退至 `assisted`（`+4h`）；When 使用听力「慢速播放」或表达「关键词提示」（`hint`）答对，Then 温和回退至 `independent`（`nextReviewAt = +3d`、`promotionEligibleAt = +3d`）。
- `[auto]` **轻量确定性目标表达核验（含固定搭配与短语动词反例）**：Given `verifyTargetDemonstration` 校验以下样例，Then：
  - `be responsible for` 匹配 `"I'm mainly responsible for maintaining our pipeline."` -> `passed = true`；
  - `look after` 匹配 `"I was looking after my sister yesterday."` -> `passed = true`；
  - `be responsible for` 匹配 `"I'm a responsible employee."` -> `passed = false`（`structure_mismatch`）；
  - `look after` 匹配 `"I'm looking for my keys."` -> `passed = false`（`structure_mismatch`）；
  - `look for` 匹配 `"Please look after my dog."` -> `passed = false`（`structure_mismatch`）；
  - AI 编造不在 `userAnswer` 中的 `matchedSegment` -> `passed = false`（`quote_not_found`）。
- `[auto]` **真实同义退避 vs AI 核验失败隔离**：Given 某 `assisted` 表达在正式盲测中连续 4 次被模型判为真实同义通过（`usedTargetExpression = false`），Then `target_demonstrated = false`、`targetVerificationStatus = 'synonym_pass'`、状态保持 `assisted`、`nextReviewAt` 依次按 `1d -> 3d -> 7d -> 14d` 退避且计入今日完成数；When 第 5 次模型返回 `usedTargetExpression = true` 但服务端确定性核验失败，Then 落库 `target_demonstrated = null`、`targetVerificationStatus = 'verification_failed'`，**不递增 `synonymPassStreak`**（退避阶梯不被污染），仅施加 `4h` 冷却且不晋升状态。
- `[auto]` **存量迁移零伪造与 `--dry-run` 独立重算幂等**：Given 执行 Prisma 迁移后先运行 `pnpm --filter @scenetalk/server mastery:recompute --dry-run`，Then 输出预计回退统计（含旧版 `review_mode = null` 导致的 `retained -> independent/assisted` 及 `independent -> assisted` 计数）且数据库零写入；When 正式执行 `pnpm --filter @scenetalk/server mastery:recompute`，Then 存量 `evidence_records` 的 `review_mode` 与 `target_demonstrated` 仍保持 `null`（零伪造），受影响条目准确完成保守校准，且重复执行结果幂等。
- `[eval]` Given 运行 `pnpm eval:active-practice` 与 `pnpm eval:voice-roleplay`，When 真实模型执行含同义替代、`responsible employee`、`look for` 反例及合法词形变化正例的全部样例，Then 100% 通过 Schema 与确定性核验断言，并经维护者人工复核通过。
- `[manual]` Given 真机验证首页、复习队列、盲测作答（含同义补说）与知识库强化练习，Then 首页与复习队列全程不泄题；同义通过反馈准确且可选补说不虚升；知识库强化练习不冲掉正式待复习任务、不计入今日盲测进度但保持连续学习天数，且刚做完强化练习后立刻盲测不会异常跳级。

## 8. 待定事项

无。
