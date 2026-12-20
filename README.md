# Wish-to-Ship

[![CI](https://github.com/tyjsnz/wish_to_ship/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/tyjsnz/wish_to_ship/actions/workflows/ci.yml)

Wish-to-Ship 把真实软件问题转化为经过验证、可描述、可验收的开发机会，并在交付后用真实试用反馈确认是否被采用。它是“问题发现 → 证据验证 → Brief → 建造 → 采用反馈”的闭环，不是创意社区、外包交易市场或自动写代码工具。

> 当前是 **M0：工程基础**。认证、工作区、Wish 和后续业务尚未实现。请查看 [实施状态](docs/IMPLEMENTATION_STATUS.md) 与 [实施计划](docs/IMPLEMENTATION_PLAN.md)。

> 在另一台机器（尤其是 Windows、无 Docker）继续开发前，请先读 [跨机器交接手册](HANDOFF.md)。给 Coding Agent 的仓库约束在 [AGENTS.md](AGENTS.md)。

## 文档

- [产品需求 PRD](docs/PRD.md)
- [技术设计](docs/TECHNICAL_DESIGN.md)
- [数据库参考结构](db/schema.sql)
- [API 契约草案](api/openapi.yaml)
- [里程碑任务](docs/AGENT_TASKS.md)
- [验收测试](docs/ACCEPTANCE_TESTS.md)
- [UI 规范](docs/UI_DESIGN.md)
- [已确认的计划口径](docs/adr/0001-accepted-plan-decisions.md)
- [M0 工程基线与变更计划](docs/adr/0002-m0-engineering-baseline.md)
- [跨机器交接手册（Windows + DeepSeek Harness）](HANDOFF.md)
- [仓库 Agent 约束](AGENTS.md)

`db/schema.sql` 是设计参考，不是运行时初始化脚本。运行时结构由拥有该实体的里程碑通过 Prisma migration 逐步添加。

## 技术栈

- Next.js 16 App Router、React 19、TypeScript 严格模式
- PostgreSQL 17、Prisma 7、`@prisma/adapter-pg`
- Tailwind CSS 4 与可访问的组件原语
- Auth.js（M1 接入）、Zod
- Vitest、Playwright
- pnpm、Docker Compose、GitHub Actions

## 环境要求

- Node.js **22.12+ 或 24 LTS**；Prisma 7 不支持中间的 Node 23。仓库的 `.nvmrc` 指向 24。
- pnpm 12.4.1（由 `packageManager` 声明）。
- 使用容器路径时安装 Docker Desktop / Docker Engine 与 Compose。
- 宿主机路径需要可用的 PostgreSQL 17。

## 从零启动

### 容器路径

```bash
cp .env.example .env
docker compose up --build
```

打开 <http://localhost:3000>。Compose 启动 PostgreSQL，`migrate` 服务执行迁移与幂等 seed，随后启动 Web。应用健康检查是 <http://localhost:3000/health>。

停止服务：`docker compose down`。需要清空本地数据库卷时使用 `docker compose down -v`。

### 宿主机开发

```bash
cp .env.example .env
docker compose up -d postgres
pnpm install
pnpm db:migrate:deploy
pnpm db:seed
pnpm dev
```

如果没有 Docker，可以使用本机 PostgreSQL 17；创建一个名为 `wishship` 的数据库并让 `.env` 的 `DATABASE_URL` 指向它。`prisma.config.ts` 会把 `?schema=public` 解析为适配器的 schema，而不会把它误传给 libpq。

Windows 无 Docker 的逐项步骤（Node/pnpm、PostgreSQL 服务、.env、PowerShell 命令）见 [交接手册的 Windows 配置章节](HANDOFF.md#4-windows无-docker配置步骤)。

首次运行时，在 `.env` 中为 `AUTH_SECRET` 写入随机值（例如 `openssl rand -base64 32`）。M0 不读取它，但 M1 接入认证后会要求它；不要提交 `.env` 或任何真实密钥。

## 常用命令

| 命令                                | 用途                                       |
| ----------------------------------- | ------------------------------------------ |
| `pnpm dev`                          | 本地开发服务器                             |
| `pnpm build` / `pnpm start`         | 生产构建与启动                             |
| `pnpm format` / `pnpm format:check` | 格式化 / 只检查                            |
| `pnpm lint`                         | ESLint，禁止 warning                       |
| `pnpm typecheck`                    | TypeScript                                 |
| `pnpm test:unit`                    | 纯单元测试                                 |
| `pnpm test:integration`             | 使用真实 PostgreSQL 的集成测试             |
| `pnpm test`                         | 单元 + 集成                                |
| `pnpm test:e2e`                     | Playwright；需先 `pnpm build` 并配置数据库 |
| `pnpm verify`                       | 格式、Lint、类型、单元与集成检查           |
| `pnpm db:generate`                  | 生成 Prisma Client                         |
| `pnpm db:migrate:deploy`            | 应用已有迁移                               |
| `pnpm db:migrate --name <name>`     | 创建开发迁移                               |
| `pnpm db:seed`                      | 执行可重复的 seed                          |
| `pnpm db:reset`                     | 重置本地数据库并重新 seed（仅本地）        |

第一次运行 Playwright 前安装浏览器：`pnpm exec playwright install chromium`。

集成测试和 seed 必须连接真实 PostgreSQL，不会退回到 SQLite 或内存数据库。CI 使用 PostgreSQL 17 服务容器；本地测试使用 `.env` 中的 `DATABASE_URL`。测试数据不得指向生产库。

## 环境变量

`.env.example` 是可复制模板，`.env` 被忽略。

- `DATABASE_URL`：唯一的必需业务连接配置，当前用于 M0 数据库探测。
- `APP_URL`：应用公开地址。
- `AUTH_SECRET`：M1 起重用；现在可先填随机值。
- `EMAIL_*`、`LLM_*`、`STORAGE_*`：后续 Provider 的预留配置。M0 不调用任何外部 Provider，留空即可。
- `NEXT_OUTPUT=standalone`：仅容器构建使用，`Dockerfile` 已设置。

`lib/config/env.ts` 在服务端按需校验配置；错误只报告字段名，不回显 URL 或密钥。

## 目录与边界

```text
app/          页面与 Route Handler（只做协议、认证上下文和响应映射）
components/   可复用 UI 与页面布局，不访问数据库
lib/          配置、数据库连接、HTTP 错误外壳、日志、通用工具
prisma/       Prisma schema、版本化迁移、seed
tests/        单元、真实数据库集成、Playwright E2E
docs/         原始交付资料、计划、ADR、实施状态
```

后续业务模块将放在 `modules/<domain>/`。模块边界与依赖方向见 [实施计划](docs/IMPLEMENTATION_PLAN.md)。UI 参考 `prototype/index.html` 的视觉方向，但不复制其内联脚本或演示数据。

## M0 已提供的基础

- 带 CI 的 Next.js 工程与质量工具。
- 统一错误格式 `{ error: { code, message, details?, requestId } }`、请求 ID 响应头和日志脱敏基础。
- `GET /health`：真实检查 PostgreSQL 连接；数据库不可用时返回不带内部细节的 503。
- `lib/db/prisma.ts`：PostgreSQL 连接池、schema 参数处理与开发态单例。
- 可版本化的 Prisma migration 流程；M0 基线迁移只启用参考结构需要的 `pgcrypto`。seed 不插入虚构用户或市场数据。
- 可访问、响应式的公共页面壳与品牌设计令牌。
- Vitest 单元/集成、Playwright E2E、Docker Compose 和 CI 基础。

M1 才接入认证、工作区成员和租户隔离。本仓库目前没有可用的登录、提交需求或参与验证功能，也不会显示无后端支撑的按钮。

## 贡献与安全

- 所有权限判断必须在服务端；公共 DTO 使用 allowlist，不能直接序列化 ORM 行。
- 不提交真实密钥、个人数据、生产数据库快照或未经核验的市场数字。
- 每个里程碑完成时运行质量检查并更新 [实施状态](docs/IMPLEMENTATION_STATUS.md)；未通过的检查不能标为完成。
