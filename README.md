# AI 场景化英语学习平台

一款由真实生活与工作场景驱动的 AI 个性化英语学习 APP。用户自主决定学习目标，通过学习、练习、场景应用、评测与复习，逐步获得独立沟通能力。

本项目首先服务于开发者自身的英语学习需求，同时积累完整的 AI 应用工程与产品开发经验。商业化不是初期目标。

## 当前状态

- 顶层设计与开发规范：已建立（文档演变由 Git 管理，不另设文档版本号）。
- 当前版本进度：**V0.1–V0.3（Pre-I0、I0–I10）已完成并验收，当前进入 V0.4（证据驱动的个性化教学）阶段**；服务端已通过 Docker Compose + Nginx 部署至自用云服务器，iOS 端已完成真机部署并持续个人真实使用与迭代。详见 [产品迭代路线](docs/product/roadmap.md)。
- 工程底座：`pnpm` Workspace、`apps/server`（NestJS + Prisma + PostgreSQL + BullMQ/Redis）与 `apps/mobile`（Flutter + Riverpod + GoRouter + Dio）。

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

已有数据升级到 [I11](docs/modules/review/features/evidence-and-mastery-calibration.md) 时先备份数据库并应用迁移。核对目标环境的 `DATABASE_URL` 后运行 `pnpm --filter @scenetalk/server mastery:recompute --dry-run` 只读预览。旧版复验无法证明未提前看到答案，部分掌握状态可能回退。核对预览及备份后，由维护者在暂停作答时手动运行 `pnpm --filter @scenetalk/server mastery:recompute`。部署不会自动运行全量重算。在已构建的容器中，可从 `apps/server` 运行 `node dist/modules/review/recompute.js --dry-run` 预览。

### 3. 启动与离线质量检查

```bash
# 启动服务端（默认 APP_ROLE=all，同时运行 API + BullMQ Worker；可设为 api 或 worker 独立启动）
pnpm dev:server

# 启动移动端
cd apps/mobile && flutter run

# 一键离线检查（服务端类型检查 + 单测 + Flutter 静态分析）
pnpm check
```

## 云端 Docker 自用部署

在云服务器的仓库根目录创建 `.env.production`，填入云端配置和自用账号。`POSTGRES_PASSWORD` 和 `JWT_SECRET` 分别使用 `openssl rand -hex 32` 生成，`SEED_USER_PASSWORD` 使用独立的强密码。AI 生成读取 `LLM_API_KEY`，语音转写读取所选供应商的密钥。修改密钥后，重新执行 Compose 的 `up` 命令使配置生效。

```bash
test -e .env.production || install -m 600 deploy/.env.example .env.production
# 编辑 .env.production 后启动 PostgreSQL、Redis、API 和 Worker
docker compose --env-file .env.production build server
docker compose --env-file .env.production up -d --no-build --wait
# 仅首次部署时创建自用账号
docker compose --env-file .env.production run --rm seed
curl -fsS http://127.0.0.1:13000/api/v1/health
```

Compose 会在 PostgreSQL 就绪后执行 `prisma migrate deploy`，迁移成功后再启动服务。PostgreSQL 和 Redis 使用命名卷。后续升级使用同一 Compose 项目，并保留卷和 `.env.production`。

API 在服务器本机的 `127.0.0.1:13000` 提供服务。复用本机 Nginx 的 HTTPS 站点时，把 `deploy/nginx/scenetalk-rate-limit.conf` 加载到 `http` 块，在指定的 HTTPS `server` 块里加载 `deploy/nginx/scenetalk-location.conf`，执行 `nginx -t` 后重新加载。App 的云端入口为 `https://<域名>/scenetalk/api/v1`，在该地址后加 `/health` 可验证 HTTPS、数据库和 Redis 连通性。

云端 iPhone 构建先从模板复制 `apps/mobile/config/cloud.json` 并填入实际域名（该文件已在 `.gitignore` 中忽略，不会入库），首次真机安装需在 Xcode 中选好签名团队。

```bash
cd apps/mobile
test -e config/cloud.json || cp config/cloud.example.json config/cloud.json
flutter devices
flutter run --release -d '<iPhone 设备 ID>' --dart-define-from-file=config/cloud.json
```

### 语音转写与自然人声配置

服务端 STT 与 TTS 统一使用硅基流动，在 `.env` / `.env.production` 中填写 `SILICONFLOW_API_KEY` 即可生效：
- 语音转写默认 `SILICONFLOW_STT_MODEL=Qwen/Qwen3-ASR-1.7B`；
- 自然人声合成默认 `SILICONFLOW_TTS_MODEL=FunAudioLLM/CosyVoice2-0.5B`、`SILICONFLOW_TTS_VOICE=FunAudioLLM/CosyVoice2-0.5B:anna`（客户端自带本地缓存与系统 TTS 降级）。

修改转写模型或验证转写质量时运行 `pnpm eval:stt-verbatim`（默认在 macOS 合成样本；也可通过 `STT_VERBATIM_AUDIO_DIR` 指定包含各样例 `<id>.m4a` 的目录在 Linux 或容器里执行）。契约见 [I4 转写契约](docs/modules/conversation/features/voice-roleplay.md#能力-a语音转写stt-verbatim-adapter) 与 [I7 语音体验 Spec](docs/modules/learning/features/natural-tts-and-fast-stt.md)。
