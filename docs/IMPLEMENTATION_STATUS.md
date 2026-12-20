# Implementation Status

- Project: Wish-to-Ship
- Milestone: **M1 — 身份、工作区与权限（本地关口通过；容器运行时未补验）**
- Date: 2026-12-21
- Agent / Owner: DeepSeek Harness / lead
- Next milestone: **M2 尚未开始**
- M1 implementation commit: `dc086ed`；CI/clean-runner 修复提交：`f2eac9b`（均已推送 `origin/main`）

## Completed

### M1（本次检查点）

- [x] Auth.js（`next-auth@5.0.0-beta.32`）+ 官方 `@auth/prisma-adapter@2.11.3` 数据库会话；配置懒初始化，构建不依赖运行时密钥或数据库。
- [x] 邮箱一次性魔法链接：Nodemailer Provider 仅作 Auth.js 入口，发送经独立 `EmailProvider` 端口；开发/测试写入 `.tmp/mail` JSON 捕获器，生产适配器为 Resend。
- [x] Auth.js 表（`auth_users` / `auth_accounts` / `auth_sessions` / `auth_verification_tokens`）与 `app_users` Profile 按 `auth_subject` 一对一映射；首次登录自动创建产品用户。
- [x] 服务端 Actor Context：`getActor()` 只从 Auth.js 数据库会话与未删除的 `app_users` 解析；写入口 `requireActor()` 未登录返回统一 401。客户端不能自报用户、邮箱或角色。
- [x] `workspaces`、`workspace_memberships`、`workspace_invitations`、`audit_logs` 迁移；角色 CHECK、邮箱/邀请格式 CHECK、每工作区最多一个 Owner 的部分唯一索引、待处理邀请唯一索引。
- [x] 创建私有工作区：创建者自动为唯一 Owner，Membership 与审计同事务；slug 冲突返回 409；列表只返回当前用户所属工作区。
- [x] 服务端角色策略：Owner 管理 Admin/Member 与所有权；Admin 仅管理 Member；Member 只读；Owner 不可通过普通改角色/移除被降级或移除；所有权转移为显式原子动作（原 Owner → Admin，目标 → Owner）。
- [x] 工作区并发保护：成员/邀请变更在事务内锁定工作区行；并发所有权转移只允许一个成功，数据库部分唯一索引保持最多一个 Owner。
- [x] 邀请：随机 256-bit Base64URL Token，仅邮件/链接出现，数据库只存 SHA-256；7 天过期、单次使用、NFKC+trim+lowercase 邮箱匹配、待处理唯一；创建/撤销/接受均授权、事务内审计。
- [x] 租户隔离：非成员或不存在的 slug 在 Overview/Members/变更服务均返回同样 404；不泄漏标题、成员、邀请或存在性。
- [x] 审计：workspace.created、membership.role_changed/removed、workspace.ownership_transferred、invitation.created/revoked/accepted；actor/workspace/object/action/summary/requestId 同事务；摘要与错误日志无原始 Token、邀请邮箱。
- [x] `/api/v1` M1 路由：当前用户工作区列表/创建、Overview、Members、成员角色 PATCH/移除 DELETE、邀请创建/撤销、显式所有权转移、登录后接受邀请。
- [x] 统一 API 外壳扩展：Next.js 16 异步动态 params、JSON 解析/体积上限、Zod 校验错误统一包络、同源 Origin + JSON Content-Type + `Sec-Fetch-Site` 防护；邀请 Token 路径段错误日志脱敏。
- [x] 页面：公共壳更新（真实后续里程碑空态）、`/sign-in`、`/sign-in/check-email`、`/workspaces` 创建/列表、`/workspaces/[slug]` Overview、`/workspaces/[slug]/members` 成员管理、`/invitations/[token]` 登录后接受邀请。
- [x] 客户端可访问性：字段 label/aria-invalid/错误提示、`role=alert`、焦点可见、键盘操作、移动端可用与导航滚动；不展示无后端支撑的需求/市场数据或按钮。
- [x] 环境/文档同步：`.env.example`、本地忽略 `.env`、README、Compose、Dockerfile、CI（AUTH_SECRET）、`api/openapi.yaml` 的 M1 端点/安全修正、ADR-0003。
- [x] 已推送 M1 实现与 clean-CI 测试修复到 `origin/main`；提交 `f2eac9b` 的 GitHub Actions run [50689927195](https://github.com/tyjsnz/wish_to_ship/actions/runs/50689927195) **success**（含真实 PostgreSQL 服务、migration/seed、unit/integration、build、Chromium E2E、Compose config）。

### M0（既有检查点，保留）

- [x] 单包 Next.js 16 App Router + React 19 + strict TypeScript、Tailwind 4、ESLint/Prettier、Vitest/Playwright、Prisma 7 + PostgreSQL 17。
- [x] 统一错误包络、请求 ID、脱敏日志、真实数据库 `/health`、响应式公共壳、空业务基线迁移、Docker/Compose 文件与 CI。
- [x] M0 历史证据：提交 `8515e17` / 标签 `m0-foundation`；两次 M0 GitHub Actions 成功（详见本文件历史或 HANDOFF）。

## Not completed

- [ ] **M2–M6 全部未开始**：Wish、Evidence、Assessment、Brief、Build、Delivery、Feedback、通知、搜索/筛选、公开市场、支付、AI 等均未实现。M1 的“需求/验证/Brief/建造”导航仅是不可操作的空态。
- [ ] **容器运行时仍未验证**：本机有 Docker CLI 但服务端不可用；`docker compose config --quiet` 通过，未实际执行 `docker build`/`docker compose up`/健康检查。M1 在 Dockerfile 创建邮件的 `/app/.tmp/mail` 写目录，Compose 配置本地 `mail_capture` 卷；需在有 Docker 的运行环境补验。
- [ ] **真实 Resend 投递未验证**：有 Provider 适配器与单元测试（假 fetch），没有生产 API Key，未真实发送。
- [ ] 邮件失败重试队列/发件箱未实现（P1）；见风险。
- [ ] AT-001–AT-025 中，**仅 AT-021 的 M1 成员范围通过**；AT-002/003 需 M2 真实私有/公开 Wish 后通过；AT-008 的 two-step 修订仍待 M3 前完成；其余仍 Deferred，不能写成通过。

## Files changed

### 认证、权限、审计与数据

- `prisma/schema.prisma`、`prisma/migrations/20261221060000_m1_identity_workspace_access/migration.sql`、`prisma/seed.ts`
- `lib/auth/config.ts`、`lib/auth/redirect.ts`、`types/next-auth.d.ts`
- `lib/providers/email/{types,local-capture,resend,index}.ts`
- `modules/auth/{types,token,identity,actor}.ts`
- `modules/access/policy.ts`
- `modules/audit/audit.ts`
- `modules/workspace/{dto,errors,validation}.ts`
- `modules/workspace/application/{access,workspace-service,invitation-service}.ts`
- `lib/config/env.ts`、`lib/db/errors.ts`、`lib/http/{route,csrf,body,validation,client}.ts`、`lib/ui/format.ts`

### API 与页面

- `app/api/auth/[...nextauth]/route.ts`
- `app/api/v1/workspaces/route.ts`
- `app/api/v1/workspaces/[slug]/{overview,members,invitations,transfer-ownership}/route.ts`
- `app/api/v1/workspaces/[slug]/members/[userId]/route.ts`
- `app/api/v1/workspaces/[slug]/invitations/[invitationId]/revoke/route.ts`
- `app/api/v1/workspace-invitations/[token]/accept/route.ts`
- `app/sign-in/page.tsx`、`app/sign-in/check-email/page.tsx`
- `app/workspaces/page.tsx`、`app/workspaces/[slug]/page.tsx`、`app/workspaces/[slug]/members/page.tsx`
- `app/invitations/[token]/page.tsx`
- `app/page.tsx`、`app/not-found.tsx`、`app/discover|validated|build-opportunities|shipped|submit/page.tsx`
- `components/auth/{sign-in-form,sign-out-button}.tsx`
- `components/layout/{site-header,workspace-shell,public-placeholder}.tsx`
- `components/ui/{form-controls,notice}.tsx`
- `components/workspace/{create-workspace-form,members-manager,accept-invitation-button}.tsx`

### 配置、契约、测试与文档

- `package.json`、`pnpm-lock.yaml`（新增 Auth.js、Prisma adapter、nodemailer 8.0.5）
- `.env.example`、`playwright.config.ts`、`.github/workflows/ci.yml`、`compose.yaml`、`Dockerfile`
- `api/openapi.yaml`、`README.md`、`AGENTS.md`（Next.js 16 自动规则 + M1 状态）、`HANDOFF.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/IMPLEMENTATION_STATUS.md`
- `docs/adr/0003-m1-identity-workspace-implementation.md`
- `tests/unit/{access-policy,auth-token,csrf,email-provider,env}.test.ts`（含新增/更新）
- `tests/integration/{workspace-access,invitation-lifecycle,workspace-api}.test.ts`
- `tests/support/{integration-fixtures,e2e-mail}.ts`
- `tests/e2e/{m1-auth-workspaces,public-shell}.spec.ts`

## Database migrations

- `20261221000000_m0_baseline`：CREATE EXTENSION IF NOT EXISTS pgcrypto。
- `20261221060000_m1_identity_workspace_access`：Auth.js 四表、app_users、workspaces、workspace_memberships、workspace_invitations、audit_logs；所有外键/唯一/CHECK/部分唯一索引。
- Prisma 自动生成的 UTC 时间戳曾让 M1 目录排在 M0 之前（fresh DB 会因 gen_random_uuid 尚不可用而失败）；已重命名为 `20261221060000` 并更新本机迁移记录。**在临时空库 `wishship_m1_fresh` 上确认按 M0 → M1 顺序应用成功，共 10 张表（含 `_prisma_migrations`），seed 通过且 app_users/workspaces 为 0，随后删除临时库。**
- 本机 `wishship`：两条迁移均已应用；seed 连续两次通过且不插入领域数据。没有把 `db/schema.sql` 当运行时脚本，也没有导入 M2–M6 业务表。

## Tests executed

| Command | Result | Notes |
|---|---|---|
| `pnpm install --frozen-lockfile`（M1 依赖添加） | 通过（JS 兼容入口） | pnpm 11.29.1 JS 入口安装精确锁文件；本机 pnpm 12.4.1 原生二进制在链接阶段栈溢出（见 Risks）。`pnpm-lock.yaml` 由 pnpm 更新并纳入交付。 |
| `pnpm format:check` | 通过 | Prettier 3.10.3，含新增代码/测试/模板（docs 按既有 `.prettierignore` 忽略）。 |
| `pnpm lint` | 通过 | ESLint 9.39.5 `--max-warnings=0`；修复静态组件/可访问性规则后零 warning。 |
| `pnpm typecheck` | 通过 | `tsc --noEmit`，strict + noUncheckedIndexedAccess，覆盖 src 与 tests。 |
| `pnpm verify` | 通过 | 最终运行 exit 0，覆盖下面四项与全部测试。 |
| unit — `pnpm test:unit` | 通过 | **9 个文件、45 个测试**：权限矩阵、Token/哈希/邮箱规范化、回调限制、CSRF、邮件 Provider（file 拒绝/Resend 假 fetch/失败不泄漏）、env 必填 AUTH_SECRET、M0 原测试。 |
| integration — `pnpm test:integration` | 通过 | **5 个文件、16 个测试**，真实 PostgreSQL：创建者唯一 Owner/审计事务、跨租户不可区分 404、Member/Admin/Owner 边界、最后 Owner、显式/并发所有权转移、邀请哈希/过期/重复/撤销/邮箱不匹配/投递失败、HTTP 路由统一错误/CSRF/Token 日志脱敏。 |
| fresh migration — `pnpm db:migrate:deploy` | 通过 | 空库 `wishship_m1_fresh` 上按 `20261221000000_m0_baseline` → `20261221060000_m1_identity_workspace_access` 应用成功；10 张表；seed 通过；临时库已删。 |
| seed — `pnpm db:seed` ×2 | 通过 | 每次只做真实数据库连接检查并输出“M1 inserts no domain rows”；无虚构用户/市场数据。 |
| `pnpm build`（带本地 env） | 通过 | Next.js 16.5.3；M1 路由全部 dynamic；Auth.js/Prisma 页面编译通过。 |
| `pnpm build`（无 `.env`/无运行时密钥） | 通过 | 临时移开本地 .env 后构建成功，验证 Docker builder 不需要数据库/AUTH_SECRET；测试后已恢复 .env（忽略）。 |
| E2E — `E2E_PORT=3100 pnpm test:e2e` | 通过 | **7 个 Chromium 测试**（10.4s）：M0 健康/公共壳/导航/404/移动布局 + M1 真实一次性魔法链接、创建两个工作区、跨租户 404、匿名 API 401、Owner 邀请、Member 登录接受、单次 Token 重放拒绝、Member 只读、Owner 改角色、Admin 不能管理 Owner/不能转移、最后 Owner API 409。 |
| `docker compose config --quiet` | 通过 | 带 CI 假 AUTH_SECRET 的配置校验通过；**不等于容器运行时通过**。 |
| OpenAPI YAML 解析 | 通过 | M1 更新后 23 个 paths / 26 个 schemas，Python YAML 解析通过；不是完整运行时契约测试套件。 |
| GitHub Actions — CI（M1） | 通过 | 实现提交 `dc086ed` 的 run [50689722673](https://github.com/tyjsnz/wish_to_ship/actions/runs/50689722673) 仅在 fresh runner 缺少 `.tmp` 父目录时 Unit tests 失败，annotation 指向 `tests/unit/email-provider.test.ts` 的 mkdtemp；修复提交 `f2eac9b` 的 run [50689927195](https://github.com/tyjsnz/wish_to_ship/actions/runs/50689927195) **success**（真实 PostgreSQL 迁移/seed、unit/integration、build、Chromium E2E、Compose config）。本条记录的是当时的 M1 代码提交；后续仅文档/Compose env 的提交以 Git 历史为准。 |

执行时间：2026-12-21（Asia/Shanghai）；本机 Node 22.23.4（满足 engines）、pnpm 12.4.1 执行项目脚本、PostgreSQL 17.12 原生 Windows 服务/集群。E2E 实际使用 `E2E_PORT=3100`（3000 被无关 Gitea 占用，未停止它），规范化本地 origin 为 `http://localhost:3100`，Next 服务绑定 `/health` 在 `127.0.0.1:3100`；这是 Next.js 16 对 loopback 请求 URL 规范化的实际偏差，已在 Playwright 配置处理。未执行的检查不计入通过。

## Acceptance tests

- Passed: **AT-021（M1 成员范围）**——真实 UI/服务测试验证 Chen/Owner 邀请 Dana/Member、Dana 登录匹配邮箱接受后访问工作区、不能管理 Owner、不能跨工作区；记录见上述集成/E2E。
- Partially exercised but not counted as full acceptance: 统一错误/requestId、日志脱敏等在 M1 路由与测试中覆盖，非全站全路径验收；AT-022 的状态历史仅适用于后续 Wish/业务状态，M1 审计覆盖成员/邀请/所有权，不等同于 AT-022 全部完成。
- Deferred: AT-001–AT-020、AT-022–AT-025 全部或剩余部分属于后续 M2–M5；AT-008 仍待 M3 前修订为 `submitted → triage → validating`。不把 M1 测试数当作 P0 业务验收通过数。

## Security and privacy checks

- Auth.js 数据库会话，生产 `AUTH_SECRET` 必填（模板占位符拒绝），M1 起本地 `.env` 使用 64 字符随机值；未在日志/响应输出密钥、Cookie、原始登录 Token。
- Actor 仅由服务端 `auth()` + `auth_subject` 查询得到；客户端 workspace slug/ID/角色不能授权；不存在“隐藏按钮即授权”。
- 工作区、成员、邀请全部为私有读模型，明确 DTO 映射；匿名 -> 401（API）/登录重定向（页面），登录非成员 -> 与不存在相同的 404 `WORKSPACE_NOT_FOUND`，响应不含目标标题/成员/邮箱。
- 邀请只存 SHA-256 哈希；原始 Token 只在邮件/链接；单次使用、过期、撤销、邮箱匹配全部失败路径有测试；数据库中已确认 `JSON.stringify(stored)` 不含原始 Token。
- 日志：单元/集成测试验证未知错误不外泄，邀请邮件失败日志没有 Provider 错误正文/邮箱/Token，HTTP 错误日志路径中邀请 Token 为 `[REDACTED]`；统一错误 body 有 requestId，不返回堆栈/SQL。
- CSRF/跨站：`/api/v1` 写方法要求 `application/json` + 同源 Origin，拒绝缺失/错误 Origin、text/plain、跨站 Sec-Fetch-Site；Auth.js 自带 CSRF/Cookie；生产 file 捕获被拒绝（除 Playwright 显式测试开关）。
- 审计与成员/邀请/所有权变更同事务；失败尝试无错误审计写入（测试确认）；`changeSummary` 不含邀请邮箱或原始 Token。
- 公开页面不读取/展示用户或工作区私有数据，不编造市场数字；M1 公共导航的未开放模块只是诚实空态，无可提交假表单。
- AI Provider：M1 没有引入或调用 LLM；邮件与认证不向模型发送数据。
- 仍待 M6：全站限流、更完整审计/监控、生产邮件/备份/HTTPS 配置验证、真实 Resend、容器运行时。

## Environment / setup deviations (this machine)

- 默认 PATH 的 Node 是 `v21.5.0`（不受支持）；本轮设置进程级 PATH 使用本机已有 `v22.23.4`，满足 `engines`，非交接原来的 Node 24.24.0。没有永久修改系统 PATH。
- 系统无全局 pnpm；在忽略 `.tmp` 中安装精确 `pnpm@12.4.1` 供项目脚本/CLI。其原生二进制在本机受限环境（即使非受限重试）依赖安装链接阶段栈溢出；仅依赖物化使用 `pnpm@11.29.1` JS 入口 + `--frozen-lockfile`，锁文件/校验由之后 `pnpm@12.4.1` 执行的所有 verify/build/E2E 证明，且 GitHub Actions Node 24 + 官方 pnpm 12.4.1 `pnpm install --frozen-lockfile` 实际成功（run 50689927195）。
- 本机原无 PostgreSQL 17；在忽略 `.tmp` 下载校验 EDB PostgreSQL 17.12 Windows x64，运行原生集群 `127.0.0.1:5432`（后台任务，非 Docker），`wishship` 为 LOGIN CREATEDB 非超级用户/数据库 owner；`.tmp/pgdata` 与工具均忽略，不提交。
- 3000 被无关 Gitea 占用；未停止它。E2E 使用 `E2E_PORT=3100`，本地测试域名/origin 为 `localhost:3100`，服务绑定 127.0.0.1。Playwright 配置支持 E2E_PORT，不改变生产默认 3000。
- Docker CLI 存在但守护进程/Code 不可用；按要求使用原生 PostgreSQL；容器路径仍未验证。
- 本机测试产生的失败运行遗留 `@example.test` 数据已在最后清理；成功 M1 E2E 的 afterAll 会清理本次 runId；当前本地 app_users/workspaces/audit_logs 均为 0（除迁移表）。没有提交 `.env`、`.tmp`、数据库数据、生成 Prisma、`.next` 或测试报告。

## Risks / assumptions

- **Auth.js v5 beta**：`next-auth@5.0.0-beta.32` 是当前兼容 Next 16 的最新 beta（npm latest 仍为 v4）；升级需重跑认证/E2E。未实现账号恢复/删除（M6/后续）；没有密码。
- **邮件无 outbox/异步重试**：邀请记录与审计提交后同步发邮件；Provider 失败返回 502 并记录 pending，管理员需撤销后重试。可能留下无法投递但仍占用 pending 的记录；P1 队列可解决，需生产前评估。真实 Resend 未验证。
- **Auth.js 构建期环境**：配置懒初始化已避免 `next build` 读 secret/DB；运行时首次请求仍会校验 env。缺少 AUTH_SECRET 会失败关闭，不可用默认秘密。
- **Docker**：已更新 Compose/Dockerfile 的 env、本地捕获 volume、`.tmp` 权限，但未 build/run；Compose 默认 `EMAIL_PROVIDER=file`/`ALLOW_LOCAL_EMAIL_CAPTURE=true` 只用于本地验证，真实部署必须切到 Resend 并关闭该开关，且不要把占位符 AUTH_SECRET 用于生产。
- **M1 范围边界**：没有自己的 Wish/公开资源，因此跨租户验收只证明 M1 工作区/成员/邀请隔离；M2 必须为公开/私有 Wish DTO 与 owner/workspace 查询继续写相同拒绝测试。
- 统一 API 只覆盖 `/api/v1` 工作区端点；Auth.js 路由由库处理。更完整 CSRF 对抗、Origin 配置、限流与审计完整性存储属于 M6 加固；当前没有退款/支付/LLM。
- Windows pnpm 原生安装/栈溢出与新环境工具路径是本机 workaround，未写入源码；新机器应按 HANDOFF §4 安装 Node 24/pnpm 12.4.1/PostgreSQL 17 并重新运行，不可假定 `.tmp` 工具存在。

## Next actions

1. 用户已经明确授权开始 M1 并让 Agent 自行确认；本轮完成后**停在 M2 之前**，不开始 Wish/市场/任何 M2 代码。
2. （已完成）M1 以 `dc086ed feat(m1): add authenticated workspace access control` 提交，clean-runner 单测修复 `f2eac9b fix(test): create mail capture root in clean CI` 已推送 `main`；`f2eac9b` 的 Actions run 50689927195 成功。后续新提交仍需以各自 Actions 实际结果为准，不沿用本次绿灯。
3. 在有 Docker 的环境补验 `docker compose up --build`、迁移服务退出状态、应用 health、本地邮件卷与登录；在有真实 Resend key 的非生产收件环境验证投递/退信/限流。
4. 进入 M2 前复核 PRD/ADR/IMPLEMENTATION_PLAN 的 C-01/C-07/C-12/C-13 与当前 OpenAPI，先冻结 M2 Wish 合同；为 Wish 公开/私有 DTO、workspace_id 注入查询、AT-002/003 写权限失败测试；不要在 M1 之后跳级做 M3–M6。
