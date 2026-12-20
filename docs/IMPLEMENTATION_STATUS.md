# Implementation Status

- Project: Wish-to-Ship
- Milestone: M0 — 工程基础（本地关口通过、GitHub Actions 通过；容器路径待有 Docker 的环境补验）
- Date: 2026-12-21
- Agent / Owner: DeepSeek Harness / lead

## Completed

- [x] 确认计划与决策口径：`docs/adr/0001-accepted-plan-decisions.md`
- [x] 记录 M0 范围、技术基线与文件变更计划：`docs/adr/0002-m0-engineering-baseline.md`
- [x] 初始化单包 Next.js 16 App Router + React 19 + TypeScript 严格模式工程
- [x] 配置 pnpm、ESLint（零 warning）、Prettier、Tailwind 4 与可访问 UI 原语
- [x] 配置 PostgreSQL 17、Prisma 7、`@prisma/adapter-pg`、迁移与幂等 seed
- [x] 建立统一错误包络、请求 ID、结构化日志与脱敏工具
- [x] 建立真实数据库健康检查 `GET /health`
- [x] 实现公共页面壳、响应式页头/页脚、404/错误页与设计令牌
- [x] 建立 Vitest 单元/真实 PostgreSQL 集成测试与 Playwright E2E
- [x] 增加 Dockerfile、Docker Compose（PostgreSQL → migrate → app）与 GitHub Actions
- [x] 重写开发者 README，并确认 `.env`、`.tmp`、依赖和生成物均被忽略
- [x] 增加跨机器交接手册 `HANDOFF.md`、仓库 Agent 约束 `AGENTS.md` 和跨平台 LF 规则；保留项目所有者提供的 Apache-2.0 `LICENSE`
- [x] 将 M0 提交 `8515e17` 和标签 `m0-foundation` 推送到 `tyjsnz/wish_to_ship`；分支推送与标签推送触发的两次 GitHub Actions 均成功

## Not completed

- [ ] **M1–M6 业务工作全部尚未开始**：认证、工作区成员、Wish、证据、Brief、Build、反馈均未实现，这是按里程碑边界有意停在这里。
- [ ] **容器路径未在本机执行**：当前主机没有可用的 Docker CLI，因此未执行 `docker build`、`docker compose up --build` 或 Compose 健康检查。`Dockerfile` 与 `compose.yaml` 已提供，YAML 语法已验证，CI 中增加了 `docker compose config --quiet`；容器运行时仍需要在有 Docker 的环境补验。
- [ ] 尚未执行 Docker 镜像构建或 Compose 完整运行；CI 已成功执行 Compose 配置校验和 Next.js 质量/构建/E2E，但这不等于容器运行时已验证。
- [ ] `AUTH_SECRET` 目前只是配置模板字段，M1 接入认证时必须生成真实随机值并实际使用，不能使用示例值上线。

## Files changed

### 工程与运行

- `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`tsconfig.json`
- `next.config.ts`、`eslint.config.mjs`、`.prettierrc.json`、`.prettierignore`
- `.gitignore`、`.dockerignore`、`.nvmrc`、`.env.example`
- `Dockerfile`、`compose.yaml`、`.github/workflows/ci.yml`
- `README.md`、`public/.gitkeep`

### 应用与共享基础设施

- `app/layout.tsx`、`app/globals.css`、`app/page.tsx`、`app/not-found.tsx`、`app/error.tsx`
- `app/health/route.ts`
- `components/layout/site-header.tsx`、`components/layout/site-footer.tsx`
- `components/ui/button.tsx`、`components/ui/badge.tsx`、`lib/ui/cn.ts`
- `lib/config/env.ts`
- `lib/db/prisma.ts`、`lib/db/health.ts`
- `lib/http/errors.ts`、`lib/http/request-id.ts`、`lib/http/route.ts`
- `lib/observability/logger.ts`

### 数据库与测试

- `prisma.config.ts`、`prisma/schema.prisma`、`prisma/seed.ts`
- `prisma/migrations/20261221000000_m0_baseline/migration.sql`、`prisma/migrations/migration_lock.toml`
- `vitest.config.ts`、`playwright.config.ts`
- `tests/unit/*`、`tests/integration/*`、`tests/e2e/*`、`tests/support/setup-env.ts`

### 文档

- `docs/IMPLEMENTATION_PLAN.md`（状态改为已确认、M0 本地关口通过、M1 未开始）
- `docs/adr/0001-accepted-plan-decisions.md`
- `docs/adr/0002-m0-engineering-baseline.md`
- `docs/IMPLEMENTATION_STATUS.md`（本文件）

`lib/generated/prisma` 是 `pnpm install` 的 postinstall 产物，已被忽略，不应提交。

## Database migrations

- 基线迁移：`20261221000000_m0_baseline`
- 内容：`CREATE EXTENSION IF NOT EXISTS pgcrypto`；没有创建任何业务表。M1 起由拥有实体的模块添加迁移。
- 空库验证：新建 `wishship_m0_fresh` 后 `pnpm db:migrate:deploy` 成功应用基线；seed 连续执行两次成功且无领域数据插入；随后在该库运行集成测试通过，最后删除该临时库。
- 本地实际使用 PostgreSQL 17.12 与 Prisma 7.10.1。`db/schema.sql` 仍只是参考结构，未作为运行时脚本执行。

## Tests executed

| Command | Result | Notes |
|---|---|---|
| `pnpm install --frozen-lockfile` | 通过 | 使用 Node 24.24.0；postinstall 重新生成 Prisma Client；`pnpm peers check` 无问题 |
| formatter — `pnpm format:check` | 通过 | Prettier 报告所有匹配文件使用统一格式 |
| lint — `pnpm lint` | 通过 | ESLint，`--max-warnings=0` |
| typecheck — `pnpm typecheck` | 通过 | `tsc --noEmit`，启用 `strict` 与 `noUncheckedIndexedAccess` |
| unit/integration — `pnpm verify` | 通过 | 格式、Lint、类型、单元和集成合并关口 |
| unit — `pnpm test:unit` | 通过 | 5 个测试文件、19 个测试：环境校验、错误、请求 ID、日志脱敏、Route Handler 错误包络 |
| integration — `pnpm test:integration` | 通过 | 2 个测试文件、5 个测试：真实 PostgreSQL 查询/健康检查/基线扩展、`GET /health` |
| migration/seed — `pnpm db:migrate:deploy` + `pnpm db:seed` ×2 | 通过 | 在空库 `wishship_m0_fresh` 上实际执行；seed 可重复 |
| E2E — `pnpm test:e2e` | 通过 | Chromium，6 个测试：桌面/移动页面、页内导航、跳转链接焦点、404、健康检查 |
| production build — `pnpm build` | 通过 | Next.js 16.5.3；`/` 与 `/_not-found` 静态、`/health` 动态 |
| standalone 模拟容器 | 通过 | `NEXT_OUTPUT=standalone pnpm build` 后把 standalone、静态资源复制到仓库外临时目录启动；`/`、CSS 资源与 `/health` 均返回成功 |
| Compose 配置 | 配置校验通过 | 本机 YAML 语法通过；GitHub Actions 的 `docker compose config --quiet` 成功；本机未做容器运行时验证 |
| GitHub Actions — CI | 通过 | 提交 `8515e17` 的分支推送 run [50675248700](https://github.com/tyjsnz/wish_to_ship/actions/runs/50675248700) 与标签推送 run [50675311022](https://github.com/tyjsnz/wish_to_ship/actions/runs/50675311022) 均为 success；包含真实 PostgreSQL、质量检查、迁移/seed、单元/集成、构建和 Chromium E2E |

实际执行时间：2026-12-21（Asia/Shanghai）。未执行的检查没有计入通过。

## Acceptance tests

- Passed: M0 工程关口通过。P0 业务验收 **0 项通过**，因为 M0 不实现业务功能。
- Failed: 无（未执行的业务验收列为 Deferred，不当作通过）。
- Deferred: AT-001–AT-025 全部属于后续里程碑；对应 M2–M5。AT-008 仍与 PRD 状态机冲突，已在 ADR-0001 接受“两步转换”的口径，必须在 M3 开工前修订验收文档。

## Security and privacy checks

- Public/private isolation: 尚未实现账号与私有资源，当前不适用；不能将 M1 的隔离结论写成已完成。公共页面没有提交入口、用户输入或演示统计数据。
- Workspace tenant isolation: 未实现，M1 优先实现并用跨租户测试覆盖。
- PII exposure: 公共页面不读取用户数据；`.env`、`.tmp`、构建产物和生成的 Prisma Client 已被 Git 忽略。统一错误不向客户端返回未知错误的消息/堆栈；单元测试确认日志脱敏不会复制 Error message 或 stack，也不记录查询字符串。
- LLM data handling: M0 没有 AI Provider 调用或模型相关依赖；Provider 边界属于后续里程碑。
- Audit log: 仅在 ADR 中定义规则，M0 尚未实现审计模型或记录能力。
- Health endpoint: 只返回服务/数据库就绪状态，不返回版本、连接串或 SQL 细节。

## Risks / assumptions

- 唯一未完成的本机验证是 Docker 容器路径；交付前应在有 Docker 的环境运行 Compose，并复核迁移服务退出码和 app 健康检查。当前不应声称容器启动已通过。
- GitHub Actions 已在 M0 交接提交上实际通过；后续代码/文档提交仍会触发新的运行，不能沿用 `8515e17` 的结果代替新提交的检查。
- Prisma 7 不支持 Node 23；文档、`.nvmrc` 与 `engines` 已要求 Node 22.12+ 或 24+，但 Node 23 使用者仍需主动切换。
- Docker Compose 的默认数据库口令是本地开发口令，不可用于生产；生产密钥管理、备份和 TLS 仍属 M6 上线前要求。
- 测试目前覆盖基础设施和公共壳，不覆盖任何 P0 业务规则；下一阶段必须先写权限失败测试再实现业务。
- `AUTH_SECRET` 模板值是占位符，M1 必须替换并验证。原始 `ops/.env.example` 与根 `.env.example` 有少量差异；根文件是本项目的运行模板。

## Next actions

1. 在可用的 Docker 环境补验 `docker compose up --build`、健康检查和迁移服务的实际退出状态；如不需要容器验收，可仅确认接受当前环境限制。
2. 向用户汇报 M0 并取得进入 M1 的确认；本轮不启动 M1。
3. M1 首先接入认证库和身份表、工作区/成员/邀请、Actor Context 与租户查询，再实现 Admin/Owner 权限、最后 Owner 保护和跨工作区拒绝测试。
4. 在 M3 开工前修订 AT-008 为 `submitted → triage → validating`，并保留无权限用户两步都被拒绝的断言。
