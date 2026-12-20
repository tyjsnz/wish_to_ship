# Wish-to-Ship 跨机器交接手册

**目标读者：在 Windows 上使用 DeepSeek Harness 继续开发的 Agent 与项目所有者。**

- 仓库：<https://github.com/tyjsnz/wish_to_ship>
- 分支：`main`
- 交接日期：2026-12-21
- 当前检查点：**M1 身份、工作区与权限已实现且本地关口通过；M2 未开始**
- 既有稳定标记：`m0-foundation` 指向 M0 提交 `8515e17`（不要移动/重打）；M1 实现提交 `dc086ed`、clean-CI 测试修复提交 `f2eac9b` 已推送 `main`（无额外 M1 标签，以实际 Git 历史与 `docs/IMPLEMENTATION_STATUS.md` 为准）
- 最新测试/风险明细：`docs/IMPLEMENTATION_STATUS.md`

> 不要假定上一台机器的会话、终端、数据库或未提交文件仍然存在。本仓库、本文、ADR 与实施状态是跨机器事实来源。若工程状态描述不同，以最新 `docs/IMPLEMENTATION_STATUS.md` 为准；业务规则以 `docs/PRD.md` 与 `docs/adr/0001-accepted-plan-decisions.md` 为准。

## 1. 新机器上的第一步

1. 克隆仓库到纯英文短路径（当前项目目录也可，但请避免路径含空格/特殊字符带来的工具问题）。
2. 完整阅读 `AGENTS.md`、本文、`docs/IMPLEMENTATION_STATUS.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/adr/0001-accepted-plan-decisions.md`、`docs/adr/0003-m1-identity-workspace-implementation.md`。
3. 按下面 Windows 步骤配置环境、迁移数据库并执行检查。
4. **M1 之后默认停在 M2 之前。** 没有用户对 M2 的明确确认，不要开始 Wish 表单、公开搜索、Wish schema/API 或任何 M2 业务代码；按 M2 → M6 顺序推进，不跳级。
5. 若用户明确要求继续 M2，先按 `docs/IMPLEMENTATION_PLAN.md` C-01/C-07/C-12/C-13 与 `docs/AGENT_TASKS.md` M2 冻结契约、列文件/迁移/测试计划，再实施；不要顺手开始 M3–M6。
6. 用户已授权 M1 时，Agent 可自行确认实现内技术选择、运行检查与修复失败；但必须报告偏差，不能修改产品规则、验收标准来让测试通过。

### 可直接交给新会话的开场说明

```text
你正在继续 Wish-to-Ship，仓库位于当前项目目录。
先完整阅读 AGENTS.md、HANDOFF.md、docs/IMPLEMENTATION_STATUS.md、
docs/IMPLEMENTATION_PLAN.md、docs/adr/0001-accepted-plan-decisions.md、
docs/adr/0003-m1-identity-workspace-implementation.md，再按 HANDOFF.md 的 Windows 路径核对环境并运行检查。

目前 M0 与 M1 已实现且本机关口通过：M1 包含 Auth.js 邮箱魔法链接、工作区/成员/角色/邀请/审计与服务端私有隔离。
M2–M6 尚未实现，也没有 M2 的代码。不要一次性实现 M2–M6，也不要根据 PRD/原型/未来页面把能力当成已实现。
本机优先使用原生 PostgreSQL 17（Linux/Windows 均不需要 Docker 来开发测试）；Docker 运行时仍未验证，不要声称容器路径已通过。
不要修改产品规则、状态机或验收标准来让测试通过。

先汇报 git 状态、运行环境、检查和任何偏差，并等待/确认当前已获授权的里程碑边界。
只有用户明确确认 M2 后，才按 AGENTS.md、docs/AGENT_TASKS.md 与 M2 计划推进；每个里程碑结束更新 docs/IMPLEMENTATION_STATUS.md。
```

## 2. 不可偏离的产品口径

Wish-to-Ship 是“真实问题发现 → 证据验证 → 可解释评估 → Brief → 建造与交付 → 试用采用”的闭环平台，不是创意社区、众筹/外包市场、付费雇主平台或自动写代码工具。首轮用户是独立工作室和小型软件团队；公共市场负责发现，团队工作区负责验证流程。

核心闭环：`Wish → Evidence/Validation → 五维 Opportunity Assessment → 人工确认的 Brief → 公开 Build Opportunity → BuildApplication(pending) → 负责人接受后创建 in_progress BuildProject → BuildUpdate/Delivery → 原始需求者/授权测试者真实试用反馈 → delivered/shipped 与 adopted 分离`。

不能跳过的人工关口与安全口径：

- **证据不是投票。** 样本提供意愿、访谈意愿、试用意愿、工作流数据和付费意愿分别记录；付费意愿不能显示成已付款；MVP 禁止写入 `actual_payment`。没有完整、已确认、允许公开的 Brief 不得进入 `build_ready`；独立/高质量证据采用版本化策略，不能无依据推断或把“愿意提供样本”当收到样本。
- **申请不等于认领。** pending 存在 BuildApplication；只有负责人接受时才原子创建 `in_progress` BuildProject，并更新 Wish/历史/通知。一个 Brief 可允许多个独立实现，不授予永久独占。
- **交付不等于采用。** URL 只是交付；`adopted` 必须由原始需求者/显式授权测试者在真实试用后反馈“已试用且解决核心问题”。客户端不能自报授权/试用。
- **评估可解释。** 每个维度保存 rating、rationale、evidenceRefs；不输出单一黑盒分数，不把 AI 建议当事实。
- **授权在服务端。** 公共/私有 DTO 分离，公共查询显式白名单；邮箱/电话/联系方式/私有附件/内部评论/私有工作区内容不得进公共 API、搜索、sitemap、未授权模型输入。公开同意要显式且撤回后重新公开要重新确认。跨租户 ID 替换不能泄漏存在性。
- **状态与审计服务端化。** 状态变化、可见性、成员权限、关键审核变化写历史/审计（actor/动作/对象/时间/摘要/理由）；不能靠 UI 隐藏按钮。不得跳过确定性状态，例如 `submitted → triage → validating`；AT-008 的旧两步冲突必须在 M3 开工前修订。
- **MVP 不做**：资金托管、悬赏/交易抽成、完整订阅计费、自动写生产代码/部署、复杂社交/私信、公开开发者信用分、企业 SSO、自动合并相似需求。AI 属可选 P1，只在 Provider 接口后、明确工作区授权下使用；M1 **没有** 调用任何 LLM。
- 不编造市场数据、用户数、付款或验证结果。`prototype/index.html` 仅视觉参考，不能搬生产数据/脚本。

### 2.2 已接受但尚未实现的关键裁决（后续里程碑用）

1. 状态机以 PRD §6.1 为准；AT-008 在 M3 前改为 `submitted → triage → validating`。
2. “当前解决办法”必填，可填“目前没有解决办法”。
3. 邮箱魔法链接（Auth.js 方向）与本地邮件捕获已在 M1 落地；生产 Provider 是 Resend 适配器（未真实投递验证）。
4. Owner / Admin / Member、最后 Owner 保护、平台审核角色独立已在 M1 权限层落地（平台审核角色 M1 未做治理 UI）；`build_ready` 例外只由平台治理角色批准并审计。
5. 接受申请后才创建 `in_progress` BuildProject（M4/M5）。
6. Brief 完整/确认/公开条件（M4）。
7. adopted 需授权测试者正向试用反馈（M5）；Delivery 提交表示 shipped，审核通过不等于 adopted（C-10 在 M5 前仍需确认映射）。

## 3. 当前里程碑的真实状态

### 已完成：M0 工程基础（既有）

- 单包 Next.js 16 App Router + React 19 + TypeScript strict + Tailwind 4 + ESLint 9/Prettier 3 + Vitest/Playwright。
- PostgreSQL 17 + Prisma 7.10.1 + `@prisma/adapter-pg`；统一错误包络、请求 ID、日志脱敏、真实 `/health`、响应式公共壳、基线迁移/seed/CI/Docker 文件。
- M0 本地与远程历史证据见 `docs/IMPLEMENTATION_STATUS.md` 及提交 `8515e17`。

### 已完成：M1 身份、工作区与权限（本次）

- `next-auth@5.0.0-beta.32`（Auth.js）+ `@auth/prisma-adapter@2.11.3` + 数据库会话 + 邮箱一次性魔法链接；Nodemailer Provider 仅作为 Auth.js 入口，实际发送经独立 `EmailProvider`。
- 身份表 `auth_users` / `auth_accounts` / `auth_sessions` / `auth_verification_tokens`；`app_users` 通过不可变 `auth_subject` 一一映射，不信任客户端身份/角色。
- `workspaces`、`workspace_memberships`、`workspace_invitations`、`audit_logs`；角色 CHECK、合法邮箱/slug 检查、每工作区唯一 Owner、pending 邀请唯一。
- 服务端 Actor Context、授权查询、统一 API 外壳（动态 params、Zod/JSON、同源 CSRF、请求 ID、日志脱敏）。
- 工作区创建/列表/Overview/Members；Owner/Admin/Member 策略；最后 Owner 保护；显式、原子、并发安全的所有权转移。
- 邀请随机 256-bit Token，只存 SHA-256；7 天过期、单次使用、邮箱匹配；创建/撤销/接受、失败确定结果；创建/撤销/接受与审计同事务。
- 页面 `/sign-in`、`/sign-in/check-email`、`/workspaces`、`/workspaces/[slug]`、`/workspaces/[slug]/members`、`/invitations/[token]`；公共壳和未开放模块诚实空态。
- 本地文件邮件捕获器和 Resend 适配器（仅假 fetch 单测）；没有真实外发。
- 实测：verify 通过（formatter/lint/typecheck/unit 9 文件 45 测试/integration 5 文件 16 测试）；build 通过（带本地 env 与无 env 两种）；Chromium E2E 7 测试通过；空库 fresh 迁移 M0→M1、seed×2 通过；Compose 配置校验通过。GitHub Actions：首次 `dc086ed` 的 run 50689722673 仅因 clean runner 无 `.tmp` 父目录导致单测 mkdtemp 失败，已用 `f2eac9b` 显式创建该父目录；`f2eac9b` 的 run [50689927195](https://github.com/tyjsnz/wish_to_ship/actions/runs/50689927195) **success**（真实 PostgreSQL migration/seed、unit/integration、build、Chromium E2E、Compose config）。**详情见 `docs/IMPLEMENTATION_STATUS.md`，不要把 M1 数字与 M0 数字混淆。**

### 未完成 / 不要误以为已存在

- **M2–M6 全部业务未实现**：Wish、Evidence、Assessment、Brief、Build、Delivery、Feedback、通知、搜索/筛选/公开市场均未实现。`/discover` 等页面是“未开放”说明，不是有数据的市场。
- **Docker/Compose 运行时未验证**：CLI 存在但 daemon 不可用；仅 config 校验。`docker build`/`compose up`/容器迁移/health/邮件卷需在有 Docker 环境补验。
- **Resend 真实投递未验证**；没有生产 API Key。M1 不做邮件 outbox/重试队列；Provider 失败时邀请保留 pending，返回 502，管理员需撤销重试（详见状态风险）。
- 验收 AT-001–AT-025 只有 **AT-021 的 M1 成员范围**通过/覆盖；AT-002/003 需 M2 Wish，其余 Deferred；AT-008 修订仍待 M3 前。不要把 M1 安全/隔离测试说成 P0 业务验收全部通过。
- `.env`、`.tmp`、数据库数据、`node_modules`、`.next`、生成的 Prisma Client、Playwright 浏览器/报告都不进 Git；新机器重装。本机 `.tmp` 工具/原生 PostgreSQL 数据目录也是忽略的临时物。

### 许可证

仓库已有 Apache-2.0 `LICENSE`（项目所有者初始提交），继续保留；除非所有者明确决定，不替换。上线前法律/隐私/删除保留策略审查仍有效（C-14）。

## 4. Windows（无 Docker）配置步骤

以下在 PowerShell 运行。当前工作目录可用任何纯英文路径，避免空格/特殊字符。

### 4.1 前置软件

1. Git for Windows。
2. Node.js 24 LTS（或至少 22.12+；Prisma 7 不接受 Node 23）。`node -v`。
3. pnpm 12.4.1（`packageManager` 声明）。`corepack enable; corepack prepare pnpm@12.4.1 --activate` 或 `npm install -g pnpm@12.4.1`，`pnpm -v`。PowerShell 脚本执行策略禁止时仅在当前进程 `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` 或用 `pnpm.cmd`。
4. PostgreSQL 17 for Windows（EDB 安装器/已有原生服务），把 `C:\Program Files\PostgreSQL\17\bin` 加当前会话 PATH；`psql --version`、`Get-Service postgresql*`。**不需要 Docker**。
5. 网络/代理按需配置，不提交带凭据的代理 URL。

### 4.2 环境文件

```powershell
Copy-Item .env.example .env
# 编辑 .env，至少确认：
# NODE_ENV=development
# APP_URL=http://localhost:3000
# AUTH_URL=http://localhost:3000
# DATABASE_URL=postgresql://wishship:wishship_dev_password@localhost:5432/wishship?schema=public
```

- 生成 32 字符以上随机 `AUTH_SECRET`：`node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`，粘贴到 `.env`。生产/容器 `NODE_ENV=production` 时模板占位符 `replace-with-...` 会被拒绝。
- 本地默认 `EMAIL_PROVIDER=file`，`EMAIL_CAPTURE_DIR=.tmp/mail`；登录和邀请邮件以 JSON 写到忽略目录。`.env` 已被忽略，不提交。
- `AUTH_SECRET`、`AUTH_URL` 是 M1 新增必填/规范配置；`.env.example` 与 README/env.ts 已同步。`EMAIL_PROVIDER=resend` 需真实 `EMAIL_PROVIDER_API_KEY` 与已核验 `EMAIL_FROM`，只放部署环境；不要设 `ALLOW_LOCAL_EMAIL_CAPTURE=true`（只有 Playwright 本地测试配置显式使用）。
- 行尾用 LF（仓库 `.gitattributes` 强制）；Windows 建议 `git config core.autocrlf false`。

### 4.3 原生 PostgreSQL 角色/数据库（新机器）

```powershell
psql -U postgres -h localhost
CREATE ROLE wishship LOGIN PASSWORD 'wishship_dev_password' CREATEDB;
CREATE DATABASE wishship OWNER wishship;
\q
$env:PGPASSWORD='wishship_dev_password'; psql -U wishship -h localhost -d wishship -c "SELECT 1;"
```

若角色/库已存在，不重复创建；确认 owner/密码可连接。不要把连接串指向生产/共享库。`wishship` 是本地开发角色、非超级用户。

### 4.4 安装、迁移、seed、启动

```powershell
pnpm install --frozen-lockfile
pnpm db:migrate:deploy
pnpm db:seed
pnpm dev
```

- `postinstall` 执行 `prisma generate`，生成被忽略的 `lib/generated/prisma`；缺失时 `pnpm db:generate`。
- 新迁移顺序必须保持 M0 在前：`20261221000000_m0_baseline` → `20261221060000_m1_identity_workspace_access`。不要使用 Prisma 生成的 UTC 前缀把 M1 排到 M0 之前（fresh DB 会因 pgcrypto 未建失败）。M1 已修正；以后新迁移确认排序在后。
- 打开 <http://localhost:3000>，`GET /health` 应 `{"status":"ok","checks":{"database":"ok"}}`。
- `/sign-in` 输入邮箱 → `/sign-in/check-email`；查 `.tmp/mail` 中最新 JSON 的 `text` 里一次性链接并在浏览器打开（同一浏览器 origin，默认 `localhost:3000`）。登录后 `/workspaces` 创建工作区/邀请；本地邀请链接 `/invitations/<token>` 需登录匹配邮箱后点击接受。控制台不会打印链接/Token；不要把 `.tmp/mail` 内容贴到公开 issue。

### 4.5 测试与构建

```powershell
pnpm verify
pnpm exec playwright install chromium   # 首次；不要用 Linux 的 --with-deps
pnpm build
$env:E2E_PORT = '3100'; pnpm test:e2e    # 仅在 3000 被占用时；默认用 3000
```

- `pnpm verify` = format:check → lint → typecheck → 单元 → 真实 PostgreSQL 集成；必须真实 PG，不用 SQLite/内存。
- E2E 的 `playwright.config.ts` 会设置测试 `APP_URL/AUTH_URL=http://localhost:<E2E_PORT>`、生产模式本地 Next、`EMAIL_PROVIDER=file`、`EMAIL_CAPTURE_DIR` 与显式 `ALLOW_LOCAL_EMAIL_CAPTURE=true`，并用同一 `.tmp/mail` 捕获一次性链接。`webServer` 健康探测仍为 `127.0.0.1`；Next.js 16 会把 loopback 请求 URL 规范为 `localhost`，所以浏览器测试 origin 用 `localhost`，不要让邀请链接与登录链接混用 `127.0.0.1`/`localhost`（Cookie 不同源）。
- 若 3000 被其他服务占用，先排查；**不要停无关进程**，可用 `E2E_PORT=3100`（当前机器 3000 是无关 Gitea）。不要改成不存在的服务地址；Playwright 自己启动真实 Next 服务并等 `/health`。
- M1 的 Auth.js 配置懒初始化，`next build` 不需要数据库/secret；构建后 `.next` 被忽略。若 Prisma 重新生成后出现 Next 无法清理 `.next/node_modules/@prisma/...` 的 Windows EPERM，可先关闭 Next 进程后删被忽略 `.next` 重新 build（不要删源码）。
- 新机器若 `pnpm install` 同样遇原生 pnpm 12 栈溢出，可临时用可用 pnpm JS 入口做依赖安装，再用精确 pnpm 12.4.1 执行脚本；这是本机环境 workaround，不要让 lockfile 漂移或绕过冻结检查，CI 仍应实际通过。
- 本机 M1 交接时默认 PATH Node 是 21.5.0 且无全局 pnpm；我们用进程级 PATH 指向已有 Node 22.23.4 和 `.tmp` 工具。新机器应安装合规 Node 24/22.12+ 与 pnpm 12.4.1；不要照搬 `.tmp` 工具路径。
- 集成/E2E 会创建带随机后缀的测试身份/工作区并在结束后清理；不要指向共享/生产库。失败中断可能留 `@example.test` 记录的测试数据，可在本地核对 owner/邮箱后缀后事务清理；不删除非测试数据。

## 5. M1 代码地图与边界（当前）

```text
app/
  api/auth/[...nextauth]/route.ts        Auth.js handlers
  api/v1/workspaces/...                  M1 REST（列表/创建、overview、members、invitations、revoke、transfer）
  api/v1/workspace-invitations/[token]/accept/route.ts
  sign-in/、sign-in/check-email/          魔法链接入口与提示
  workspaces/、workspaces/[slug]/、...[slug]/members/
  invitations/[token]/                   登录后接受邀请
  discover|validated|build-opportunities|shipped|submit/   M1 诚实空态（无 M2 表单/数据）
components/auth|layout|ui|workspace/      表单/壳/成员管理；客户端只负责交互，不授权
lib/auth/config.ts                        Auth.js 懒初始化（adapter/邮件/会话/事件）
lib/auth/redirect.ts                      safeRelativeCallbackUrl
lib/providers/email/                      EmailProvider、LocalCapture、Resend、工厂
lib/http/                                 route 包装、csrf、body、validation、client/errors/request-id
lib/config/env.ts                         Zod env（AUTH_SECRET 必填、AUTH_URL、EMAIL_*）
modules/auth/                             Actor、ensureAppUserForAuthUser、token/hash/normalizeEmail
modules/access/policy.ts                  Owner/Admin/Member 纯策略
modules/audit/audit.ts                    writeAudit(tx)
modules/workspace/application/            access 行锁/授权、workspace-service、invitation-service
modules/workspace/{dto,errors,validation}.ts
prisma/schema.prisma + migrations/        M0/M1 迁移；M2 起按模块加表
tests/unit|integration|e2e|support/        M0+M1 实际测试与夹具
docs/adr/0003...                          M1 技术裁决与风险
```

关键约束：

- 页面读走服务端授权查询（`getActor` + application/queries），外部写走 `/api/v1`（`withApiHandler` + Zod + 事务服务）；不要新建 Server Actions 业务写接口形成第二套规则。Auth.js 自身 `/api/auth` 路由由库处理。
- 业务授权不接受前端传的 `userId/workspaceId/role`；Membership 查询必须带 `workspace membership` 约束；非成员/不存在同一 404。Member 只读，Admin 只管理 Member，Owner 才能改角色/转移；最后 Owner 不可降级/移除，转移显式原子。
- 邀请数据库只能存哈希，原始 Token 只出现在邮件链接；日志/审计/响应不返回 Token（API create 返回邀请 DTO 无 token，邮件捕获文件除外且忽略）。邮件发送是邀请事务提交后的同步 Provider 调用；失败返回 502 并留 pending，管理员可撤销重试；M1 无重试队列（P1）。
- `audit_logs` 是 DTO 之外的私有表，不提供公共 API；后续关键状态变化继续同事务审计。
- 当前没有 `wishes` 等业务表；不要提前创建 M2–M6。参考 `db/schema.sql` 不是运行时迁移，`api/openapi.yaml` 的 M1 端点已更新但仍非自动完整契约测试。

## 6. 下一步：仅 M2（未获确认前不要开始）

M2 目标（详见 `docs/AGENT_TASKS.md` M2、`docs/IMPLEMENTATION_PLAN.md` §5/C-01/C-07/C-12/C-13）：公开需求市场与需求录入，不包含 Evidence 验证流程/Brief/Build/Delivery 等 M3–M6。

- 开工前确认/落实：C-01 当前解决办法必填（可明确“目前没有解决办法”）；C-07 公开切换/同意时间戳和再次公开重新确认；C-12 M2 契约先补全（列表/详情/创建/编辑、排序、分页、错误响应等），并设计所需幂等记录（不要提前建全部未来表）；C-13 类别种子/标签、排序白名单、中文搜索召回实测（PG FTS/ILIKE/pg_trgm，同 PG 内解决）。
- 按 M2 最小步骤先列文件/迁移/测试计划：`wishes`、`wish_status_history`、必要分类/标签/幂等支持；公开列表/详情 DTO 白名单，私有 owner/workspace 查询注入，公开同意审计；创建/编辑页面、Discover/详情/公共壳更新；M2 测试必须含 AT-002/003（真实 Wish）/AT-004/005/006/023/024 等。
- 不把 M1 工作区成员页面变成 Wish 表单；不提前做 Evidence/评估/ Brief/建造/支付/AI。M2 关口实际通过后才向用户申请 M3。

## 7. Git 与版本同步

- 只推 `main` 的正常快进历史，不 force push。保留 Apache-2.0 LICENSE。
- 每个里程碑只提交相关内容；`git status --short`、`git diff --cached --name-only` 检查 `.env`/`.tmp`/DB/生成物/报告未加入。M1 已按 `dc086ed feat(m1): add authenticated workspace access control` 提交，CI 修复 `f2eac9b fix(test): create mail capture root in clean CI` 后推送，run 50689927195 success；后续提交仍要查看各自的 GitHub Actions 真实运行结果，不能沿用旧运行结论。Actions 需 `AUTH_SECRET` CI-only 值（workflow 已有，非真实密钥）；本地 CI 前确认 `docker compose config` 环境（`migrate` 服务也注入 APP_URL/AUTH_SECRET，否则 seed 的环境校验失败）。
- `AGENTS.md` 末尾 Next.js 自动块（nextjs-agent-rules / upgrade reminders）由 Next 工具在读/生成时维护；不要无故删，随工作提交保持树干净，不要为清理 diff 回退真实指令变更。
- 未提交/推送前不能写“CI 已通过”。`docs/IMPLEMENTATION_STATUS.md` 的 Not completed/Next actions 要以最终 Git 操作后事实更新；远端记录写实际 commit SHA 与 run URL。

## 8. 快速排障

| 现象                                                     | 处理                                                                                                                                                       |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install` 报 Node/Prisma preinstall 失败            | 确认 Node 24/22.12+（非 23）；重新装依赖                                                                                                                   |
| `pnpm install` 原生二进制栈溢出（当前 Windows 受限环境） | 用可用 JS pnpm 入口冻结安装/确认 lockfile 未漂移；项目脚本仍用精确 pnpm 12.4.1；新机器优先正规安装                                                         |
| `psql` 找不到                                            | 加 PostgreSQL 17 bin 到当前 PATH；M1 本机 `.tmp` 原生集群仅当前机器临时物，新机器装原生服务/库                                                             |
| DB 连接/密码错误                                         | 查 PG 服务/端口/`.env` URL/pg_hba；用本地 `wishship` 角色；不要用生产 URL                                                                                  |
| Prisma `schema` 错误                                     | DATABASE_URL 保持 `?schema=public`；adapter 解析                                                                                                           |
| Playwright 缺 Chromium                                   | `pnpm exec playwright install chromium`（Windows 不用 `--with-deps`）；浏览器产物忽略                                                                      |
| E2E 3000 占用                                            | 查占用（当前是 Gitea，勿停）；`$env:E2E_PORT='3100'; pnpm test:e2e`；确保 origin 是 `localhost:<port>` 且邀请/登录链接同源                                 |
| 魔法链接跳错 host/登录后丢失会话                         | `AUTH_URL`/`APP_URL` 与浏览器访问 origin 必须一致；Next 16 会把 loopback 请求规范为 localhost，别把 `127.0.0.1` 与 `localhost` 混用。Playwright 配置已处理 |
| 登录邮件看不到                                           | 本地 `EMAIL_PROVIDER=file` 查 `.tmp/mail` JSON（忽略）；没有 SMTP；确认 `AUTH_SECRET`≥32 且非占位符；控制台不打印 Token 是预期                             |
| 邀请 502                                                 | 邀请已记录 pending 但邮件 Provider 失败；看结构化日志的非敏感字段，管理员撤销后重试；真实 Resend key/from 未验证                                           |
| `AUTH_SECRET` 配置错误                                   | `lib/config/env.ts` 只报字段名；生产占位符拒绝；不要输出/提交秘密                                                                                          |
| Next build 清 `.next` EPERM（Prisma）                    | 确认无 Next 进程后删除被忽略目录 `.next` 再构建；不要删 node_modules/schema                                                                                |
| PostgreSQL 17 原生集群在 `.tmp` 是当前机器专用           | 进程/端口不在时按 §4 启动原生服务或重建本地集群；不要把 `.tmp` 当跨机器持久事实                                                                            |

## 9. 交付前复核清单（M1 已完成状态）

- [x] `git status` 仅包含预期源码/测试/文档/迁移；`.env`、`.tmp`、PG 数据、生成 Prisma、`.next`、报告未跟踪。
- [x] Windows 本机验证：Node 22.23.4（合规 engines）/进程级 pnpm 12.4.1 跑脚本/原生 PostgreSQL 17.12；偏差与 workaround 已在状态记录。
- [x] M1 实际通过 `pnpm verify`（含 formatter/lint/typecheck/unit/integration）、生产 build（含无 env 的构建验证）、Chromium E2E 7 测试、空库 M0→M1 迁移/seed×2、Compose config 校验；未验证的 Docker 运行时/Resend 真实投递没有写成通过。
- [x] 服务端授权、私有 DTO/错误不可区分、最后 Owner/并发转移、邀请哈希/过期/重用/邮箱匹配、审计和日志脱敏有成功+拒绝断言；未提前做 M2–M6。
- [x] `docs/IMPLEMENTATION_STATUS.md` 已更新为 M1 实际结果、未完成/风险、下一步；`docs/IMPLEMENTATION_PLAN.md`/README/ADR-0003/HANDOFF/OpenAPI/env/CI/Compose 同步。
- [x] M1 已提交/推送：`dc086ed` → clean-CI 修复 `f2eac9b`；后者 GitHub Actions run [50689927195](https://github.com/tyjsnz/wish_to_ship/actions/runs/50689927195) 为 **success**。本次文档/Compose env 收尾提交仍需以它自己的 Actions 结果为准。
