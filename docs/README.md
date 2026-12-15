# 设计文档索引

本目录保存项目的长期设计资产；文档本身不代表已交付进度，实际交付状态以仓库代码、Git 历史和 [产品迭代路线](product/roadmap.md) 中的切片状态为准。

## L1 · 全局概要设计

| 文档 | 权威职责 | 适合何时阅读 |
| --- | --- | --- |
| [产品概要设计](product/overview.md) | 产品定位、目标用户、能力构想、产品边界 | 理解项目或改变产品方向 |
| [核心学习机制](product/learning-mechanism.md) | 教学机制、核心领域概念模型、掌握与能力评价原则 | 设计学习、陪练、评测、知识库或复习 |
| [产品信息架构](product/information-architecture.md) | 业务模块、职责归属、导航及用户路径 | 拆分模块、设计页面与跨模块流程 |
| [产品迭代路线](product/roadmap.md) | 版本规划、前置门禁、V0.1 切片范围与交付状态 | 选择当前迭代或核对交付进度 |
| [全局技术架构](architecture/overview.md) | 系统分层、技术选型、长耗时状态模式、语音与安全约束 | 工程初始化、技术方案、跨模块实现 |
| [项目开发规范](architecture/conventions.md) | 文档分层、Spec 门禁、测试与 AI 评测规则 | 任何设计或开发任务 |

## L2 · 模块概要设计（按需建立）

位置：`docs/modules/<module>/overview.md`。定义模块定位、职责、功能组成、核心业务流程、业务规则及协作契约。未进入迭代的模块不预先建档。

| 模块 | 文档 | 状态 |
| --- | --- | --- |
| 场景（Scenario） | [scenario/overview.md](modules/scenario/overview.md) | `approved` |
| 学习（Learning） | [learning/overview.md](modules/learning/overview.md) | `approved` |
| 陪练（Conversation） | [conversation/overview.md](modules/conversation/overview.md) | `approved` |
| 评测与复习（Review） | [review/overview.md](modules/review/overview.md) | `approved` |
| 知识库（Knowledge） | [knowledge/overview.md](modules/knowledge/overview.md) | `approved` |

## L3 · 功能详细设计（按需建立）

位置：`docs/modules/<module>/features/<feature>.md`，统一遵循 [功能详细设计模板](templates/feature-spec.md)。头部必须包含 `status: draft | approved`；仅 `approved` 状态的 Spec 允许进入业务编码。

| 切片 | 功能 | 文档 | 状态 |
| --- | --- | --- | --- |
| I1 | 场景创建与路径生成 | [create-and-plan.md](modules/scenario/features/create-and-plan.md) | `approved` |
| I2 | 课程教材生成、TTS 播放与学习进度 | [lesson-material.md](modules/learning/features/lesson-material.md) | `approved` |
| I3 | 单题语义评测引擎、结构化纠错与作答证据落库基线 | [active-practice.md](modules/learning/features/active-practice.md) | `approved` |
| I4 | 轮次式语音陪练、渐进提示与单次任务反馈 | [voice-roleplay.md](modules/conversation/features/voice-roleplay.md) | `approved` |
| I5 | 掌握度确定性派生、待复习队列与首页聚合入口 | [mastery-and-review.md](modules/review/features/mastery-and-review.md) | `approved` |
| I6 | 教材跟读热身与每日复习语音化 | [shadowing-and-voice-review.md](modules/learning/features/shadowing-and-voice-review.md) | `approved` |
| I7 | 自然人声 TTS（双层缓存与原生降级）与低延迟 STT 升级 | [natural-tts-and-fast-stt.md](modules/learning/features/natural-tts-and-fast-stt.md) | `approved` |
| I8 | 个人知识库（表达库与证据详情）与错题本 | [knowledge-and-errors.md](modules/knowledge/features/knowledge-and-errors.md) | `approved` |
| I9 | 听懂对方：对方意图、多说法变体与听力理解练习 | [listening-comprehension.md](modules/learning/features/listening-comprehension.md) | `approved` |
| I10 | 递进间隔复习调度与每日学习任务 | [spaced-repetition-and-daily-plan.md](modules/review/features/spaced-repetition-and-daily-plan.md) | `approved` |
| I11 | 学习证据可信度与掌握机制校准 | [evidence-and-mastery-calibration.md](modules/review/features/evidence-and-mastery-calibration.md) | `approved` |
| I12 | 首次主动提取入队与考场听说辅助记录 | [first-recall-and-exam-telemetry.md](modules/review/features/first-recall-and-exam-telemetry.md) | `approved` |

重要且跨模块的架构决策记录在 `docs/decisions/`（ADR）。`decisions/` 当前仅为路径约定，随跨模块重大决策按需建立。

## 阅读与维护

先读产品概要和迭代路线建立全局认知，再按当前任务阅读学习机制、信息架构或技术架构以及对应模块和功能规范。开发规范为通用约束。发生冲突时原地修订权威文档，不通过重复定义或末尾追加偏离记录来打补丁。
