# AI 场景化英语学习平台

一款由真实生活与工作场景驱动的 AI 个性化英语学习 APP。用户自主决定学习目标，通过学习、练习、场景应用、评测与复习，逐步获得独立沟通能力。

本项目首先服务于开发者自身的英语学习需求，同时积累完整的 AI 应用工程与产品开发经验。商业化不是初期目标。

## 当前状态

- 顶层设计与开发规范：已建立（文档演变由 Git 管理，不另设文档版本号）。
- 产品目标版本：V0.1（最小学习闭环）。
- 工程底座（I0）：已初始化 `pnpm` Workspace、`apps/server`（NestJS + Prisma + BullMQ/Redis）与 `apps/mobile`（Flutter + Riverpod + GoRouter + Dio）。

## 项目入口

- [设计文档索引](docs/README.md)：产品、架构、模板及后续模块文档的阅读入口。
- [AGENTS.md](AGENTS.md)：AI Coding 的仓库级硬门禁与协作入口。
- [产品迭代路线](docs/product/roadmap.md)：版本规划、前置门禁与切片状态。
- [项目开发规范](docs/architecture/conventions.md)：设计分层、验收方式与工程质量要求。

## 本地开发环境与常用命令

### 1. 前置原生服务（macOS Homebrew）

```bash
brew services start postgresql@18
brew services start redis
createdb scenetalk   # 首次创建本地数据库
```

### 2. 环境配置与初始化

```bash
cp .env.example .env
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

### 3. 启动与离线质量检查

```bash
# 启动服务端（默认 APP_ROLE=all，同时运行 API + BullMQ Worker；可设为 api 或 worker 独立启动）
pnpm dev:server

# 启动移动端
cd apps/mobile && flutter run

# 一键离线检查（服务端类型检查 + 单测 + Flutter 静态分析）
pnpm check
```
