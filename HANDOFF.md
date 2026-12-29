# Wish-to-Ship 跨机器交接手册

**目标读者：在 Windows 上继续开发的 Agent 与项目所有者。**

- 仓库：<https://github.com/tyjsnz/wish_to_ship>
- 分支：`main`
- 最近交接日期：2026-12-30（初版 M1 交接：2026-12-21）
- 当前检查点：**M2 公开需求市场与需求录入已实现且本地关口全部通过；M3 未开始**
- Git 与远端状态：M0/M1 已在 `origin/main`（M2 开发基点 `8bfcdeb`；M1 实现 `dc086ed`、clean-CI 测试修复 `f2eac9b`；既有标签 `m0-foundation` 指向 `8515e17`，不要移动/重打）。**M2 只在本地做 Conventional Commit 提交，未 `git push`，因此 M2 的 GitHub Actions 未运行；本地 commit SHA 以 `git log` 为准。**
- 最新测试/风险明细：`docs/IMPLEMENTATION_STATUS.md`

> 不要假定上一台机器的会话、终端、数据库或未提交文件仍然存在。本仓库、本文、ADR 与实施状态是跨机器事实来源。若工程状态描述不同，以最新 `docs/IMPLEMENTATION_STATUS.md` 为准；业务规则以 `docs/PRD.md` 与 `docs/adr/0001-accepted-plan-decisions.md` 为准。

## 1. 新机器/新会话上的第一步

1. 克隆仓库到纯英文短路径（当前项目目录也可，但请避免路径含空格/特殊字符带来的工具问题）；若只在原机器续作，先 `git status --short` 与 `git log --oneline -5` 核对本地提交与未提交改动。
2. 完整阅读 `AGENTS.md`、本文、`docs/IMPLEMENTATION_STATUS.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/adr/0001-accepted-plan-decisions.md`、`docs/adr/0003-m1-identity-workspace-implementation.md`、`docs/adr/0004-m2-wish-market-and-consent.md`。
3. 按下面 Windows 步骤配置环境、迁移数据库（M0 → M1 → M2 三条迁移）并执行检查。
4. **默认停在 M3 之前。** 没有用户对 M3 的明确确认，不要开始 Evidence、`/transition`/分诊、五维评估、Brief、审核后台或任何 M3 业务代码；按 M3 → M6 顺序推进，不跳级。
5. 若用户明确要求继续 M3：先解决 **C-02**——把 `docs/ACCEPTANCE_TESTS.md` AT-008 从 `submitted → validating` 直跳修订为 PRD §6.1 的 `submitted → triage → validating` 两步（附无权限断言），并确认 C-03（M3 部分 `ReadinessPolicy`/独立与高质量证据定义）/C-04（平台 Moderator 治理权限）/C-11（证据类型 Schema/去重/`evidenceRefs`）口径，列文件/迁移/测试计划并冻结 M3 OpenAPI 后再写代码；不要顺手开始 M4–M6。
6. 在用户已明确授权的里程碑内，Agent 可自行确认实现内技术选择、运行检查与修复失败；但必须报告偏差，不能修改产品规则、验收标准来让测试通过（修订 C-02 的 AT-008 属已计划的前置裁决，需在 M3 计划中显式说明）。
7. 未经用户确认**绝不 `git push`**；也不要停止或重启无关本机进程（当前机器 3000 是无关联 Gitea、3001 是另一项目 Vite）。

### 可直接交给新会话的开场说明

```text
你正在继续 Wish-to-Ship，仓库位于当前项目目录。
先完整阅读 AGENTS.md、HANDOFF.md、docs/IMPLEMENTATION_STATUS.md、
docs/IMPLEMENTATION_PLAN.md、docs/adr/0001-accepted-plan-decisions.md、
docs/adr/0003-m1-identity-workspace-implementation.md、docs/adr/0004-m2-wish-market-and-consent.md，
再按 HANDOFF.md 的 Windows 路径核对环境并运行检查。

目前 M0、M1、M2 已实现且本机本地关口全部通过：M1 包含 Auth.js 邮箱魔法链接、工作区/成员/角色/邀请/审计与服务端私有隔离；
M2 包含真实公开列表/详情（Discover/首页/公开详情 slug 页）、中文分词子串搜索/类别/标签/状态/排序/分页、
登录创建与编辑 Wish、显式公开同意与可见性切换（含公开预览）、专用归档、状态历史与事务审计、幂等键与 20 次/小时创建限流。
M3–M6（Evidence、分诊/状态流转/通用 transition、五维评估、Brief、申请/建造/交付/反馈/adopted 等）均未实现；
OpenAPI 中 M3–M5 路径只是标注“未实现”的草案，/validated、/build-opportunities、/shipped 是诚实占位页。
本机优先使用原生 PostgreSQL 17（Linux/Windows 均不需要 Docker 来开发测试）；Docker 运行时、真实 Resend 投递、M2 远端 CI 均未验证。
不要修改产品规则、状态机或验收标准来让测试通过；不要自动 git push 或停止无关进程。

先汇报 git 状态、运行环境、检查和任何偏差，并等待/确认当前已获授权的里程碑边界。
只有用户明确确认 M3 后，先完成 C-02（修订 AT-008 两步流转）等 M3 前置裁决，再按 AGENTS.md、docs/AGENT_TASKS.md 推进。
```

## 2. 不可偏离的产品口径

Wish-to-Ship 是“真实问题发现 → 证据验证 → 可解释评估 → Brief → 建造与交付 → 真实试用反馈”的闭环平台，不是创意社区、众筹/外包市场、付费雇主平台或自动写代码工具。首轮用户是独立工作室和小型软件团队；公共市场负责发现，团队工作区负责验证流程。

核心闭环：`Wish → Evidence/Validation → 五维 Opportunity Assessment → 人工确认的 Brief → 公开 Build Opportunity → BuildApplication(pending) → 负责人接受后创建 in_progress BuildProject → BuildUpdate/Delivery → 原始需求者/授权测试者真实试用反馈 → delivered/shipped 与 adopted 分离`。

不能跳过的人工关口与安全口径：

- **证据不是投票。** 样本提供意愿、访谈意愿、试用意愿、工作流数据和付费意愿分别记录；付费意愿不能显示成已付款；MVP 禁止写入 `actual_payment`。没有完整、已确认、允许公开的 Brief 不得进入 `build_ready`；独立/高质量证据采用版本化策略，不能无依据推断或把“愿意提供样本”当收到样本。
- **申请不等于认领。** pending 存在 BuildApplication；只有负责人接受时才原子创建 `in_progress` BuildProject，并更新 Wish/历史/通知。一个 Brief 可允许多个独立实现，不授予永久独占。
- **交付不等于采用。** URL 只是交付；`adopted` 必须由原始需求者/显式授权测试者在真实试用后反馈“已试用且解决核心问题”。客户端不能自报授权/试用。
- **评估可解释。** 每个维度保存 rating、rationale、evidenceRefs；不输出单一黑盒分数，不把 AI 建议当事实。
- **授权在服务端。** 公共/私有 DTO 分离，公共查询显式白名单；邮箱/电话/联系方式/私有附件/内部评论/私有工作区内容不得进公共 API、搜索、sitemap、未授权模型输入。公开同意要显式且撤回后重新公开要重新确认。跨租户 ID 替换不能泄漏存在性。
- **状态与审计服务端化。** 状态变化、可见性、成员权限、关键审核变化写历史/审计（actor/动作/对象/时间/摘要/理由）；不能靠 UI 隐藏按钮，也不提供任意改 `status` 的 PATCH。不得跳过确定性状态，例如 `submitted → triage → validating`；AT-008 的旧两步冲突（C-02）必须在 M3 开工前修订（截至 M2 收口仍保持开放，尚未改动 `ACCEPTANCE_TESTS.md`）。
- **MVP 不做**：资金托管、悬赏/交易抽成、完整订阅计费、自动写生产代码/部署、复杂社交/私信、公开开发者信用分、企业 SSO、自动合并相似需求。AI 属可选 P1，只在 Provider 接口后、明确工作区授权下使用；M1、M2 **都没有**调用任何 LLM。
- 不编造市场数据、用户数、证据计数、付款或验证结果。M2 首页/Discover 只展示真实查询数或诚实空态；公开 DTO 刻意不含 `evidenceSummary`（等 M3 真实 Evidence 再做，因此 AT-001 的“证据摘要”子项延至 M3）。`prototype/index.html` 仅视觉参考，不能搬生产数据/脚本。

### 2.2 已接受关键裁决及落地状态

1. 状态机以 PRD §6.1 为准；**C-02 / AT-008 尚未修订（仍开放），必须在 M3 开工前改为两步**。
2. “当前解决办法”必填（可明确填写“目前没有解决办法”）：**已在 M2 落地**（C-01，DB `NOT NULL` + CHECK、Zod、OpenAPI、表单校验同步）。
3. 邮箱魔法链接（Auth.js）与本地邮件捕获已在 M1 落地；生产 Provider 是 Resend 适配器（真实投递仍未验证）。C-05 已关闭。
4. Owner / Admin / Member、最后 Owner 保护已在 M1 落地；M2 Wish 权限为“个人仅创建者、工作区当前有效成员读、创建者（仍成员）或 Owner/Admin 管”，平台 Moderator 不自动获得私有读权（C-04 的 M1/M2 Wish 部分已落地；平台治理后台与 `build_ready` 例外批准留 M3）。
5. 公开切换必须显式确认、公开→私有清空 `public_consent_at`、再次公开需重新确认并写新同意时间戳、预览与公共 DTO 同源：**已在 M2 落地**（C-07）。
6. 类别字典/标签/排序白名单/中文搜索方案（`pg_trgm` + 转义 ILIKE）与 M2 契约/幂等模型：**已在 M2 落地**（C-13 与 C-12 的 M2 部分；C-12 其余 M3+ 端点按里程碑继续契约先行）。
7. 接受申请后才创建 `in_progress` BuildProject（M4/M5，C-06 已接受方向未实现）；Brief 完整/确认/公开条件（M4，C-08）；adopted 需授权测试者正向试用反馈（M5，C-09）；Delivery 提交表示 shipped、审核通过不等于 adopted（M5，C-10 映射仍需在 M5 前确认写死）。

## 3. 当前里程碑的真实状态

### 已完成：M0 工程基础（既有）

- 单包 Next.js 16 App Router + React 19 + TypeScript strict + Tailwind 4 + ESLint 9/Prettier 3 + Vitest/Playwright。
- PostgreSQL 17 + Prisma 7.10.1 + `@prisma/adapter-pg`；统一错误包络、请求 ID、日志脱敏、真实 `/health`、响应式公共壳、基线迁移/seed/CI/Docker 文件。
- M0 历史证据：`8515e17` / 标签 `m0-foundation`。

### 已完成：M1 身份、工作区与权限（既有，M2 回归通过）

- `next-auth@5.0.0-beta.32`（Auth.js）+ `@auth/prisma-adapter@2.11.3` + 数据库会话 + 邮箱一次性魔法链接；Nodemailer Provider 仅作为 Auth.js 入口，实际发送经独立 `EmailProvider`（本地 `.tmp/mail` JSON 捕获、Resend 适配器仅假 fetch 单测，无真实外发）。
- `auth_*` 四表；`app_users` 通过不可变 `auth_subject` 一一映射，服务端 `getActor()`/`requireActor()` 不信任客户端身份/角色。
- `workspaces`、`workspace_memberships`、`workspace_invitations`、`audit_logs`；Owner/Admin/Member 服务端策略、最后 Owner 保护、显式原子并发安全所有权转移；邀请随机 256-bit Token 只存 SHA-256、7 天过期、单次使用、邮箱匹配；事务审计与统一 API 外壳（Next 16 异步 params、Zod/JSON、同源 CSRF、请求 ID、日志脱敏）。
- 页面 `/sign-in`、`/sign-in/check-email`、`/workspaces`、`/workspaces/[slug]`、`/workspaces/[slug]/members`、`/invitations/[token]`。
- 远端历史：提交 `dc086ed`（run 50689722673 仅 clean runner 缺 `.tmp` 父目录单测失败）与 `f2eac9b`（run [50689927195](https://github.com/tyjsnz/wish_to_ship/actions/runs/50689927195) **success**）。M2 本地全量测试把 M1 单测/集成/E2E 全部再次跑绿，但 M2 未 push、无新远端 CI。

### 已完成：M2 公开需求市场与需求录入（本次，2026-12-30）

- 迁移 `20261230000000_m2_wishes`：`wish_categories`、`wishes`、`wish_status_history`、`idempotency_keys` + `pg_trgm`（4 个 trigram GIN + tags GIN + 公开发现部分索引）+ 完整 CHECK/FK。seed 只幂等 upsert 10 个类别，不插业务数据。
- C-01 `currentSolution` 必填（2–2000）；C-07 显式公开同意（`confirmPublicConsent===true`、公开→私有清空 `publicConsentAt`、重新公开严格新时间戳、同值 200 无审计、`PATCH` strict 拒绝 `visibility`/`status` 等服务器字段）；预览与公开详情共用 `toPublicWishDetail` 和 `PublicWishContentView`。
- 公开查询 SQL 强制 `visibility='public' AND archived_at IS NULL AND status IN PUBLIC_WISH_STATUSES`（排除 `draft`/`archived`）；中文分词 AND + 转义 `ILIKE`、`tag` 小写精确 `tags @>`、类别/公开状态白名单、`newest`/`oldest`/`recently_updated` 静态排序映射、`page`/`limit`（默认 20，最大 50）同事务 `total`+`items`；原生 GET `status=`/`visibility=`/`sort=` 空串归一化但 `archived`/`draft` 仍拒绝。
- 权限与不可区分 404：个人仅创建者；工作区当前成员读、创建者（仍成员）或 Owner/Admin 管；退出成员/非成员/跨工作区/非 UUID ID 统一 404（body 除 `requestId` 外一致），可见无权管理 403 `WISH_ACTION_FORBIDDEN`；私有页面 `noindex, nofollow`，公开详情正常时无 `noindex`、异常统一通用 404 + `noindex`；公开/私有 DTO 精确 11/17/26 字段白名单。
- 状态与审计：创建固定 `submitted`（写 `NULL → submitted` 历史与 `wish.created` 审计）；专用 `POST .../archive` 只走 `submitted → archived`（锁行重读，历史含 `reason` + `wish.archived` 审计，重复 409 `WISH_ALREADY_ARCHIVED`、其他非归档状态 409 `WISH_STATE_CONFLICT`）；无通用 `/transition`、不物理删除。审计 action：`wish.created`/`wish.updated`（摘要只记 `changedFields` 键名）/`wish.visibility_changed`/`wish.archived`。
- 幂等与反垃圾：`Idempotency-Key` 只存 SHA-256 与 canonical payload hash；同 actor 同 key 同 payload 重放 200 返回原需求且不耗限流额度，不同 payload 409 `IDEMPOTENCY_CONFLICT`；actor 行锁内 1 小时创建 ≥20 次返回 429 `RATE_LIMITED` + `Retry-After`（`AppError.headers` 透传）。
- 页面与导航：`/` 真实最新 3 条公开需求与总数/空态、`/discover` 原生 GET 筛选分页/非法参数提示/空态、`/wishes/[slug]` 匿名公开详情、`/submit` 创建（默认私有、实时预览、字段级可访问错误、幂等 key `useRef`）、`/wishes` 我的需求、`/wishes/edit/[wishId]` 私有管理（编辑/可见性/两段式归档确认/状态历史）；`SiteHeader` M2 Badge 与桌面/移动端导航、`WorkspaceShell` 的 `需求` 真实标签、工作区 Overview 真实未归档计数；`/validated`、`/build-opportunities`、`/shipped` 保留诚实占位。
- 实测（全部在最终代码本地通过）：`pnpm verify` exit 0（format/lint 0 warning/typecheck + **unit 12 文件 66 测试** + **真实 PG integration 8 文件 30 测试**）；清理 `.next` 后带 `.env` 与无 `.env` `pnpm build` 均通过（最终 `.next` 为恢复 `.env` 后干净构建，所有页面 `ƒ (Dynamic)`）；`E2E_PORT=3100 pnpm test:e2e` **11 个 Chromium 测试全部通过（21.7s）**；fresh 空临时库 `migrate deploy` + `seed`×2 通过（0 用户/工作区/Wish/历史/审计，10 类别，`pg_trgm` 已启用，临时库已删）；主库 E2E 后残留计数全 0（10 类别）；`docker compose config --quiet` 通过；OpenAPI PyYAML 解析 26 path 键 / 34 schemas（M2 7 path / 9 操作）。

### 未完成 / 不要误以为已存在

- **M3–M6 全部业务未实现**：Evidence（含公开证据摘要）、分诊/通用 `/transition` 与 `triage`/`needs_info`/`validating`/`validated`/`not_now` 流转、五维评估、平台治理后台、Brief、Build Opportunity/申请/项目、进度/Delivery/审核、试用反馈/`adopted`、通知、邮件 outbox、支付、AI、恢复归档、数据导出/删除 SLA 均未实现。`/validated`、`/build-opportunities`、`/shipped` 是诚实空态页；OpenAPI 中 `/wishes/{wishId}/evidence|transition|assessment|briefs` 等是未实现的后续草案。
- **Docker/Compose 运行时未验证**：CLI 存在但 daemon 不可用；仅 config 校验通过。`docker build`/`compose up`/容器迁移/health/邮件卷需在有 Docker 环境补验。
- **Resend 真实投递未验证**；没有生产 API Key。M1 起不做邮件 outbox/重试队列；Provider 失败时邀请保留 pending、返回 502，管理员需撤销重试。
- **M2 远端 CI 未运行**（仅本地提交、未 push）。
- **验收测试边界**：AT-021（M1 成员范围）、AT-002/003/004/005/006 与 AT-022/023/024/025 的 M2 范围通过；**AT-001 仅部分通过**（“证据摘要”子项待 M3）；AT-007–AT-020 全部 Deferred；**AT-008 的 C-02 修订仍待 M3 开工前完成**。
- `.env`、`.tmp`、数据库数据、`node_modules`、`.next`、生成的 Prisma Client、Playwright 浏览器/报告都不进 Git；新机器重装。本机 `.tmp` 工具/原生 PostgreSQL 数据目录也是忽略的临时物。

### 许可证

仓库已有 Apache-2.0 `LICENSE`（项目所有者初始提交），继续保留；除非所有者明确决定，不替换。上线前法律/隐私/删除保留策略审查仍有效（C-14）。

## 4. Windows（无 Docker）配置步骤

以下在 PowerShell 运行。当前工作目录可用任何纯英文路径，避免空格/特殊字符。

### 4.1 前置软件

1. Git for Windows。
2. Node.js 24 LTS（或至少 22.12+；Prisma 7 不接受 Node 23；本机用 Node `v22.23.4`）。`node -v`。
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
- `AUTH_SECRET`、`AUTH_URL` 为必填/规范配置；`EMAIL_PROVIDER=resend` 需真实 `EMAIL_PROVIDER_API_KEY` 与已核验 `EMAIL_FROM`，只放部署环境；不要在生产设 `ALLOW_LOCAL_EMAIL_CAPTURE=true`（只有 Playwright 本地测试配置显式使用）。
- 行尾用 LF（仓库 `.gitattributes` 强制）；Windows 建议 `git config core.autocrlf false`。

### 4.3 原生 PostgreSQL 角色/数据库（新机器）

```powershell
psql -U postgres -h localhost
CREATE ROLE wishship LOGIN PASSWORD 'wishship_dev_password' CREATEDB;
CREATE DATABASE wishship OWNER wishship;
\q
$env:PGPASSWORD='wishship_dev_password'; psql -U wishship -h localhost -d wishship -c "SELECT 1;"
```

若角色/库已存在，不重复创建；确认 owner/密码可连接。不要把连接串指向生产/共享库。`wishship` 是本地开发角色、非超级用户（可 `CREATE EXTENSION pg_trgm`，因它是目标数据库 owner）。

### 4.4 安装、迁移、seed、启动

```powershell
pnpm install --frozen-lockfile
pnpm db:migrate:deploy
pnpm db:seed
pnpm dev
```

- `postinstall` 执行 `prisma generate`，生成被忽略的 `lib/generated/prisma`；缺失时 `pnpm db:generate`。
- 迁移顺序必须保持：`20261221000000_m0_baseline` → `20261221060000_m1_identity_workspace_access` → `20261230000000_m2_wishes`。新迁移目录名必须排在所有既有迁移之后（不要用早前缀让 fresh DB 找不到扩展或父表）。
- `pnpm db:seed` 幂等 upsert `wish_categories` 10 个参考类别（`is_active=true`），不插入用户、工作区或 Wish。
- 打开 <http://localhost:3000>，`GET /health` 应 `{"status":"ok","checks":{"database":"ok"}}`。
- `/sign-in` 输入邮箱 → `/sign-in/check-email`；查 `.tmp/mail` 中最新 JSON 的 `text` 里一次性链接并在浏览器打开（同一浏览器 origin，默认 `localhost:3000`）。登录后可去 `/workspaces` 创建工作区/邀请、`/submit` 提交需求、`/discover` 浏览公开需求、`/wishes` 查看我的需求；本地邀请链接 `/invitations/<token>` 需登录匹配邮箱后点击接受。控制台不会打印链接/Token；不要把 `.tmp/mail` 内容贴到公开 issue。

### 4.5 测试与构建

```powershell
pnpm verify
pnpm exec playwright install chromium   # 首次；不要用 Linux 的 --with-deps
pnpm build
$env:E2E_PORT = '3100'; pnpm test:e2e    # 3000 被占用时；默认 3000
```

- `pnpm verify` = format:check → lint（`--max-warnings=0`）→ typecheck → 单元（12 文件 66 测试）→ 真实 PostgreSQL 集成（8 文件 30 测试）；不用 SQLite/内存。
- E2E 当前共 **11 个 Chromium 用例**（health 1、public-shell 5、m1-auth-workspaces 1、m2-wishes 4；`m2-wishes` 内为串行测试）。`playwright.config.ts` 设置测试 `APP_URL/AUTH_URL=http://localhost:<E2E_PORT>`、生产模式本地 `next start`、`EMAIL_PROVIDER=file`、`EMAIL_CAPTURE_DIR` 与显式 `ALLOW_LOCAL_EMAIL_CAPTURE=true`，并用同一 `.tmp/mail` 捕获一次性链接。`webServer` 健康探测为 `127.0.0.1`；Next.js 16 会把 loopback 请求 URL 规范为 `localhost`，浏览器测试 origin 用 `localhost`，不要混用 `127.0.0.1`/`localhost`（Cookie 不同源）。
- **改代码后跑 E2E 前必须先重新 `pnpm build`**（E2E 用 `next start` 读 `.next`，不会热更新源码）。清理 `.next` 若遇 Windows ReparsePoint/EPERM：先关闭 Next 进程，对 `.next` 内 `-Attributes ReparsePoint` 子项执行 `cmd /c rmdir "<fullpath>"`，再 `Remove-Item -LiteralPath '.next' -Recurse -Force`（不要删 `node_modules` 或源码）。
- 若 3000 被其他服务占用，先排查；**不要停无关进程**，用 `E2E_PORT=3100`（当前机器 3000 是无关 Gitea PID 7300、3001 是另一项目 Vite PID 32632）。Playwright 自己启动 Next 服务并等 `/health`，结束自动回收子进程。
- Auth.js 配置懒初始化，`next build` 不需要数据库/secret；M2 公开数据页 `/`、`/discover`、`/wishes/[slug]` 均为 `force-dynamic`，不会因无数据库在构建期静态预渲染失败。无 `.env` 构建验证可临时 `Move-Item .env .env.bak`，务必在 `try/finally` 里恢复。
- `.prettierignore` 忽略 `docs`、`api/openapi.yaml`、`db/schema.sql`、`.tmp` 等；`HANDOFF.md`/`README.md`/`AGENTS.md` 会被 `pnpm format` 处理，`docs/**` 与 OpenAPI/SQL 需手动保持格式整洁。`AGENTS.md` 末尾的 `nextjs-agent-rules` / `nextjs-agent-upgrade` 块由 Next 维护，不要删。
- 新机器若 `pnpm install` 遇原生 pnpm 12 栈溢出，可临时用可用 pnpm JS 入口做冻结依赖安装，再用精确 pnpm 12.4.1 执行脚本；不要让 lockfile 漂移。
- 本机 M2 会话默认 PATH Node 是 21.5.0 且无全局 pnpm；使用进程级 PATH 指向 `C:\Users\Administrator\AppData\Local\pi-node\current`（Node 22.23.4）与 `.tmp\bin`（pnpm 12.4.1），`TEMP/TMP` 指向 `.tmp\temp`，`PLAYWRIGHT_BROWSERS_PATH` 指向 `.tmp\playwright-browsers`。新机器应安装合规 Node 24/22.12+ 与 pnpm 12.4.1；不要假定 `.tmp` 工具路径跨机器存在。
- 集成/E2E 会创建带随机后缀 `@example.test` 的测试身份/工作区并在 `afterAll` 清理；失败中断可能残留测试行，可在本地按 `@example.test` 邮箱后缀核对后事务清理（先 `wish_status_history`/`idempotency_keys`/`audit_logs`/`wishes`，再 `workspace_invitations`/`workspaces`/`app_users`/`auth_users`），不删除非测试数据。长内联 `node -e` 含 `$` 或中文在 PowerShell 易转义出错，复杂脚本写入 `.tmp/*.mjs` 再执行；连数据库优先用 `pg` Client 解析 `process.env.DATABASE_URL`（`new URL(...)`），不要用正则拆密码。

## 5. M0–M2 代码地图与边界（当前）

```text
app/
  api/auth/[...nextauth]/route.ts        Auth.js handlers
  api/v1/workspaces/...                  M1 REST（列表/创建、overview、members、invitations、revoke、transfer）
  api/v1/workspace-invitations/[token]/accept/route.ts
  api/v1/public/wish-categories/route.ts          M2 公开类别（GET）
  api/v1/public/wishes/route.ts                   M2 公开列表（GET，匿名，只含公开白名单状态且未归档）
  api/v1/public/wishes/[slug]/route.ts            M2 公开详情（GET，匿名，私有/归档/不存在统一 404）
  api/v1/wishes/route.ts                          M2 我的需求列表（GET，登录）与创建（POST，登录，Idempotency-Key 可选）
  api/v1/wishes/[wishId]/route.ts                 M2 私有详情（GET）与内容编辑（PATCH，strict）
  api/v1/wishes/[wishId]/visibility/route.ts      M2 显式可见性切换（POST，confirmPublicConsent）
  api/v1/wishes/[wishId]/archive/route.ts         M2 归档（POST，仅 submitted → archived）
  page.tsx / discover/page.tsx                    首页最新公开需求与总数、Discover 筛选分页列表（均 force-dynamic）
  wishes/[slug]/page.tsx                          匿名公开详情（force-dynamic，与预览同组件）
  submit/page.tsx                                 提交问题（登录；默认私有；预览+隐私提示+字段错误）
  wishes/page.tsx                                 我的需求（登录，noindex,nofollow，可按 workspaceSlug/status/visibility/q/sort 筛选）
  wishes/edit/[wishId]/page.tsx                   私有详情/管理（登录，noindex,nofollow，编辑/可见性/归档/历史）
  sign-in/、sign-in/check-email/                  魔法链接入口与提示
  workspaces/、workspaces/[slug]/、...[slug]/members/   工作区（Overview 含真实未归档需求计数）
  invitations/[token]/                            登录后接受邀请
  validated|build-opportunities|shipped/          M3–M5 诚实占位空态页（无对应后端能力）
components/wish/                     status-pill、wish-card（WishCard/PrivateWishCard/WishTagList）、
                                     public-wish-content-view（共用公开视图）、privacy-notice、wish-form、
                                     visibility-actions、archive-wish-button
components/auth|layout|ui|workspace/ 表单/壳/成员管理（workspace-shell 支持 active="wishes"）；客户端组件不授权
lib/auth/ lib/providers/email/       Auth.js 懒初始化、safeRelativeCallbackUrl、EmailProvider 端口与实现
lib/http/                            route（透传 AppError.headers 与 no-store）、csrf、body、validation
                                     （unrecognized_keys → 字段级 details.fields）、client（自定义 headers）、errors
lib/config/env.ts                    Zod env（AUTH_SECRET 必填、AUTH_URL、EMAIL_*）
modules/auth/ modules/access/ modules/audit/   Actor/Token、工作区角色策略、writeAudit（entityType 含 "wish"）
modules/wish/
  constants.ts                       WISH_STATUSES、PUBLIC_WISH_STATUSES（11 个非 draft/archived）、PUBLIC_WISH_SORTS、WISH_CATEGORY_CATALOG、WISH_LIMITS
  errors.ts validation.ts dto.ts     错误码构造、Zod strict/查询 schema（含空串归一化）、11/17/26 字段 DTO 映射与 canonical hash
  application/policy.ts              纯策略：canViewPrivateWish/canManageWish/computeWishPermissions/canArchiveFromStatus/isPubliclyDiscoverable
  application/access.ts              事务内资源读取/成员角色与行锁授权（非成员/不可见抛统一 404）
  application/wish-queries.ts        公开 SQL（白名单谓词、ILIKE 转义、tags @>、静态排序映射）与私有 Prisma 查询/计数/历史/类别
  application/wish-service.ts        创建（限流+幂等同事务）、更新、可见性、归档（行锁重读+历史+审计）
prisma/schema.prisma + migrations/   M0（pgcrypto）/M1（身份与工作区）/M2（wishes 四表与 pg_trgm）迁移；seed 仅 10 类别
tests/unit|integration|e2e|support/   M0–M2 实际测试与夹具（单元 12/66、集成 8/30、E2E 11）
docs/adr/0003... 0004...              M1 与 M2 技术裁决及边界
```

关键约束：

- 页面读走服务端授权查询（`getActor` + application/queries），外部写走 `/api/v1`（`withApiHandler` + Zod + 事务服务）；不要新建 Server Actions 业务写接口形成第二套规则。Auth.js 自身 `/api/auth` 路由由库处理。
- 业务授权不接受前端传的 `userId/workspaceId/ownerUserId/role/status/visibility`；Membership 查询带有效成员约束；不可见/跨租户/非 UUID 资源统一 404，已公开可见但无管理权 403。公开页面与私有页面路由不要混淆：`/wishes/[slug]` 是匿名公开详情，私有详情/管理在 `/wishes/edit/[wishId]`。
- 新增公共查询字段或改 `PublicWishSummary`/`PublicWishDetail` 前必须走 ADR/契约评审并保持显式 allowlist 测试（11/17 键集合断言）与 `PublicWishContentView` 同源；绝不把 ORM 行直接序列化到公共响应，也不塞 `evidenceSummary` 假计数。
- 状态推进只能走服务端专用动作并同事务写历史与审计；M2 只有 `archive`（`submitted → archived`），M3 实现 `/transition` 时必须走 `submitted → triage → validating`（先完成 C-02 的 AT-008 修订），不得开放任意 `status` PATCH。
- 邀请数据库只能存哈希，原始 Token 只出现在邮件链接；幂等键只存 SHA-256；日志/审计/响应不返回 Token 或需求私有正文。邀请邮件发送是事务提交后的同步 Provider 调用（失败 502 留 pending，无重试队列）。
- `audit_logs` 是私有表，不提供公共 API；参考 `db/schema.sql` 不是运行时迁移脚本；`api/openapi.yaml` 已冻结 M1/M2 端点，但 M3+ 草案不是已实现能力，仓库暂无自动完整 OpenAPI 契约测试套件。

## 6. 下一步：仅 M3（未获明确授权前不要开始）

M3 目标（详见 `docs/AGENT_TASKS.md` M3、`docs/IMPLEMENTATION_PLAN.md` §6.2/§6.3、PRD §5/§6/§7 与 ADR-0001）：证据收集、分诊与机会评估。不包含 Brief/公开建造机会/申请建造/交付反馈（M4/M5），也不包含支付或 AI 自动判定。

- **开工前置（硬门槛）**：
  - 用户明确授权 M3。
  - **C-02**：用户确认后把 AT-008 修订为 `submitted → triage → validating` 两步（无权限用户两步都拒绝）；保留 PRD 状态机，不跳确定性状态。
  - **C-03（M3 部分）/C-04（平台治理部分）/C-11**：版本化 `ReadinessPolicy`（M3 只检查已有条件，`build_ready` 完整 Brief 条件在 M4 才放行——注意 `build_ready` 最终准入依赖 M4 Brief，M3 不得提前放开无 Brief 的 `build_ready`）；独立证据按不同已认证 actor 去重、高质量证据仅认可 `verified` 可复现样本/工作流数据（不把“愿意提供样本”当收到样本）；平台 Moderator 审公开内容与私有数据访问分开审计，`build_ready` 例外只由平台治理角色批准并写理由；每个评估维度强制 `rating`/`rationale`/`evidenceRefs`（无证据显式空数组+说明），`evidenceRefs` 必须同 Wish 且调用者有权查看；证据按类型 Zod payload Schema、`actor_user_id` 服务端注入不可伪造、`consent_scope`/`verification_status` 与公开许可字段、适用参与类型去重；样本默认只存外链/许可说明，原件文件存储延后。
- 预期数据/模块边界（先列迁移与文件计划再实施）：参考表 `evidence`、`validation_activities`、`opportunity_assessments`（`wish_relations` 属相似/合并确认，不在 M3 顺手做自动合并）；模块 `modules/evidence`、`modules/validation`（或验证状态服务）、`modules/assessment`、审核/分诊 application 服务 + Wish 通用状态服务（扩展 M2 的 `submitted → archived` 边界，提供受控恢复/其他归档规则前先写清转换表）。
- 预期 API/UI：添加证据、受控分诊/状态转换（专用 `/transition` 或明确动作，服务端策略+历史+审计+条件前置校验）、五维评估表单与理由展示、Moderator/Workspace Owner/Admin 分诊审核列表与动作、公开详情与 AT-001 所需的**真实公开证据摘要**（仅统计/展示允许公开的核验后摘要，尊重 `consent_scope` 与私有样本原件不可见）。
- 预期验收补充：AT-007（证据类型与同意）、AT-008（修订后两步流转与越权拒绝）、AT-009/010（建造准入拒绝列表与受控例外，范围受 M4 Brief 约束的口径写清）、AT-011（五维 `evidenceRefs` 同 Wish 权限校验）、扩展 AT-022 状态历史/审计；复验 **AT-001 全条**（补上证据摘要子项后 AT-001 才能算完整通过），并保持 AT-002/003/006/021/023/024/025 回归。

## 7. Git 与版本同步

- 只推 `main` 的正常快进历史，不 force push；未经用户确认不 `git push`、不重启服务。保留 Apache-2.0 LICENSE。
- 每个里程碑只提交相关内容；提交前用 `git status --short`、`git diff --cached --name-only` 与 `git check-ignore` 确认 `.env`/`.tmp`/`.next`/`lib/generated`/数据库数据/Playwright 报告未加入。本地开发根目录 `CHANGES.log` 是项目开发日志，按团队规范维护。
- 远端历史记录：M1 以 `dc086ed` + `f2eac9b` 推送且后者 Actions run 50689927195 成功；基点 `8bfcdeb`。**M2 只做本地提交、未推送**，其 GitHub Actions 未运行；以后若用户授权推送，必须以推送后新 commit 的实际 Actions 结果为准，不能沿用 M1 绿灯。Actions 需 CI-only `AUTH_SECRET`（workflow 已有），本地 `docker compose config` 若跑 `migrate` 服务需相应 env（见 workflow）。
- `AGENTS.md` 末尾 Next.js 自动块（nextjs-agent-rules / upgrade reminders）由 Next 工具在读/生成时维护；不要无故删，随工作提交保持树干净。
- 未提交/推送前不能写“CI 已通过”。`docs/IMPLEMENTATION_STATUS.md` 的 Git 状态与 Not completed 要与最终 Git 事实一致（本地 SHA 未提交前不要编造）。

## 8. 快速排障

| 现象                                                     | 处理                                                                                                                                                            |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install` 报 Node/Prisma preinstall 失败            | 确认 Node 24/22.12+（非 23）；重新装依赖                                                                                                                        |
| `pnpm install` 原生二进制栈溢出（当前 Windows 受限环境） | 用可用 JS pnpm 入口冻结安装/确认 lockfile 未漂移；项目脚本仍用精确 pnpm 12.4.1；新机器优先正规安装                                                              |
| `psql` 找不到 / 密码认证失败（脚本正则拆错密码）         | 加 PostgreSQL 17 bin 到 PATH；密码含特殊字符时不要在 PowerShell 用正则拆 URL 再传 `psql`，直接用 `pg` Client + `new URL(process.env.DATABASE_URL)`              |
| DB 连接失败                                              | 查 PG 服务/端口/`.env` URL/pg_hba；用本地 `wishship` 角色；确认库 owner（`pg_trgm` 扩展需要目标库 owner）                                                       |
| Prisma `schema` 错误                                     | DATABASE_URL 保持 `?schema=public`；adapter 解析                                                                                                                |
| Playwright 缺 Chromium                                   | `pnpm exec playwright install chromium`（Windows 不用 `--with-deps`）；浏览器产物忽略                                                                           |
| E2E 3000 占用 / 3001 占用                                | 查占用（当前 3000 Gitea、3001 另一项目 Vite，勿停）；`$env:E2E_PORT='3100'; pnpm test:e2e`；确保 origin 是 `localhost:<port>` 且邀请/登录链接同源               |
| 改了代码但 E2E 行为没变                                  | E2E 跑的是 `next start` 生产产物；先安全清理 `.next` 再 `pnpm build`，然后重跑 `test:e2e`                                                                       |
| E2E 页面顶栏出现“部分筛选参数无效”                       | 检查查询参数是否触发 schema 拒绝（公开 `status` 只允许公开白名单，`limit ≤ 50`，`sort` 仅白名单）；原生 `<select>` 的 `""` 已归一化，其他非空非法值会按设计提示 |
| `page.evaluate(fetch('/api/...'))` 报 URL 解析失败       | 先 `await page.goto('/discover')` 等跳到同源页面再执行相对路径 `fetch`（`about:blank` 无 base origin）                                                          |
| `meta[name="robots"]` 断言超时                           | 公开页未配 `robots` 时 Next 不输出该 meta，用 `locator.count() === 0` 或 `not.toContain('noindex')` 思路，不要无条件等 `getAttribute`；私有页用 `.first()`      |
| Playwright 按钮选择器 strict 冲突（如“保存修改”）        | 用 `{ exact: true }` 精确匹配（避免同时匹配“放弃未保存修改”），并限定在对应 `form`/`region` 内                                                                  |
| 魔法链接跳错 host/登录后丢失会话                         | `AUTH_URL`/`APP_URL` 与浏览器访问 origin 必须一致；Next 16 会把 loopback 请求规范为 localhost，别把 `127.0.0.1` 与 `localhost` 混用。Playwright 配置已处理      |
| 登录邮件看不到                                           | 本地 `EMAIL_PROVIDER=file` 查 `.tmp/mail` JSON（忽略）；确认 `AUTH_SECRET`≥32 且非占位符；控制台不打印 Token 是预期                                             |
| 邀请 502                                                 | 邀请已记录 pending 但邮件 Provider 失败；看结构化日志非敏感字段，管理员撤销后重试；真实 Resend key/from 未验证                                                  |
| `AUTH_SECRET` 配置错误                                   | `lib/config/env.ts` 只报字段名；生产占位符拒绝；不要输出/提交秘密                                                                                               |
| Next build 清 `.next` EPERM / 符号链接报错               | 确认无 Next 进程后，先 `cmd /c rmdir` 删 `.next` 内 ReparsePoint 子项，再递归删被忽略的 `.next` 后构建；不要删 `node_modules`/schema                            |
| PostgreSQL 17 原生集群在 `.tmp` 是当前机器专用           | 进程/端口不在时按 §4 启动原生服务或重建本地集群；不要把 `.tmp` 当跨机器持久事实                                                                                 |

## 9. 交付前复核清单（M2 本地完成状态）

- [x] `git status --short` 仅包含预期源码/测试/文档/迁移/ADR；`.env`、`.tmp`、PG 数据、生成 Prisma、`.next`、报告均被忽略（`git check-ignore` 已验证）。
- [x] Windows 本机验证：Node 22.23.4（合规 engines）/pnpm 12.4.1 跑脚本/原生 PostgreSQL 17.12；偏差与 workaround 已在本文件与状态文档记录。
- [x] M2 实际通过 `pnpm verify`（含 format:check/lint 0 warning/typecheck/unit 12 文件 66 测试/integration 8 文件 30 测试）、清理 `.next` 后的带 env 与无 env `pnpm build`、Chromium E2E 11 测试全过（`E2E_PORT=3100`）、fresh 空库 M0→M1→M2 迁移与 seed×2（0 业务数据、10 类别，临时库已删）、`docker compose config --quiet`。未验证的 Docker 运行时/Resend 真实投递/M2 远端 CI 均如实写明未验证，没有冒充通过。
- [x] 服务端授权、公共/私有 11/17/26 DTO 白名单、不可区分 404、公开同意/撤回清空/重新公开新时间戳、专用归档与并发保护、幂等哈希/重放/冲突、限流 `Retry-After`、审计不含私有正文有成功+拒绝断言；未提前做 M3–M6、未调用 LLM、未编造证据或市场数据。
- [x] `docs/IMPLEMENTATION_STATUS.md` 已更新为 M2 实际结果（AT-001 明确记为部分通过，C-02 保持开放）；`docs/IMPLEMENTATION_PLAN.md`、README、ADR-0004、HANDOFF、`AGENTS.md`、`api/openapi.yaml`、`db/schema.sql` 已同步；根目录追加 `CHANGES.log`。
- [x] M2 只本地提交（Conventional Commits），**未 `git push`**；远端 GitHub Actions 结果待用户授权推送后按新 run 实际结果另行记录。
