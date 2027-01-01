# Wish-to-Ship

[![CI](https://github.com/tyjsnz/wish_to_ship/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/tyjsnz/wish_to_ship/actions/workflows/ci.yml)

Wish-to-Ship 把真实软件问题转化为经过验证、可描述、可验收的开发机会，并在交付后用真实试用反馈确认是否被采用。它是“问题发现 → 证据验证 → Brief → 建造 → 采用反馈”的闭环，不是创意社区、外包交易市场或自动写代码工具。

> 当前代码已实现 **M0 工程底座、M1 身份/工作区/权限、M2 公开需求市场/需求录入、M3 证据/分诊流转/五维评估/平台审核队列、M4 Brief/公开建造机会与承接申请、M5 交付、试用反馈、采用与公开 Shipped 案例、M6 发布准备与加固（邮件 outbox、按 actor 限流与幂等加固、SEO/noindex/可访问性、运维文档），以及 C-14 上线合规（隐私政策、服务条款、内容与社区规范三页，全站入口与 SEO，账号数据导出与注销/匿名化，保留期限清理）**（M0–M6 与 C-14 本地关口通过，GitHub Actions CI run #10 已通过且无警告；M0–M6 与 C-14 均已推送到远端）。支付与 AI（P1）未实现。上线前仍需部署方完成法务复核、真实 Resend 投递验证、Docker 运行时补验与 outbox/retention 定时调度（见 [运维手册](docs/OPERATIONS.md)）。

> 在另一台机器（尤其是 Windows、无 Docker）继续开发前，请先读 [跨机器交接手册](HANDOFF.md)。给 Coding Agent 的仓库约束在 [AGENTS.md](AGENTS.md)。

## 文档

- [产品需求 PRD](docs/PRD.md)
- [技术设计](docs/TECHNICAL_DESIGN.md)
- [数据库参考结构](db/schema.sql)
- [API 契约](api/openapi.yaml)
- [里程碑任务](docs/AGENT_TASKS.md)
- [验收测试](docs/ACCEPTANCE_TESTS.md)
- [UI 规范](docs/UI_DESIGN.md)
- [已确认的计划口径](docs/adr/0001-accepted-plan-decisions.md)
- [M0 工程基线与变更计划](docs/adr/0002-m0-engineering-baseline.md)
- [M1 身份、工作区与权限实现裁决](docs/adr/0003-m1-identity-workspace-implementation.md)
- [M2 需求市场、公开同意与中文搜索裁决](docs/adr/0004-m2-wish-market-and-consent.md)
- [M3 证据、分诊与机会评估裁决](docs/adr/0005-m3-evidence-triage-and-assessment.md)
- [M4 Brief 与建造机会裁决](docs/adr/0006-m4-brief-and-build-opportunities.md)
- [M5 交付、试用反馈与采用裁决](docs/adr/0007-m5-delivery-feedback-and-adoption.md)
- [M6 发布准备与加固裁决](docs/adr/0008-m6-release-readiness.md)
- [C-14 上线合规裁决（法律文本、导出/注销、保留期限）](docs/adr/0009-c14-launch-compliance.md)
- [运维手册（备份恢复、outbox 与 retention 调度、失败重查、上线检查）](docs/OPERATIONS.md)
- [跨机器交接手册（Windows + DeepSeek Harness）](HANDOFF.md)
- [仓库 Agent 约束](AGENTS.md)

`db/schema.sql` 是设计参考，不是运行时初始化脚本。运行时结构由拥有该实体的里程碑通过 Prisma migration 逐步添加。

## 技术栈

- Next.js 16 App Router、React 19、TypeScript 严格模式
- PostgreSQL 17、Prisma 7、`@prisma/adapter-pg`
- Auth.js（`next-auth`）数据库会话 + 邮箱一次性魔法链接、`@auth/prisma-adapter`
- Tailwind CSS 4 与可访问的组件原语
- Zod、Vitest、Playwright
- pnpm、Docker Compose、GitHub Actions

## 环境要求

- Node.js **24 LTS**（或 22.12+；Prisma 7 不支持中间的 Node 23）。仓库的 `.nvmrc` 指向 24。
- pnpm 12.4.1（由 `packageManager` 声明）。
- 使用容器路径时安装 Docker Desktop / Docker Engine 与 Compose。**容器运行时仍未在本项目验证**。
- 宿主机路径需要可用的 PostgreSQL 17。
- M1 起 `AUTH_SECRET` 必填且至少 32 字符；本地/测试还必须有 `AUTH_URL` 与邮件捕获设置。

## 从零启动

### 宿主机开发（Windows 无 Docker 的完整步骤见 HANDOFF §4）

```bash
cp .env.example .env
# 编辑 .env：把 AUTH_SECRET 换成随机值，例如 openssl rand -base64 32
# 可选；若系统 Node/pnpm 版本不符，先切换到 Node 24 和 pnpm 12.4.1
pnpm install --frozen-lockfile
pnpm db:migrate:deploy
pnpm db:seed
pnpm dev
```

打开 <http://localhost:3000>，访问 `/sign-in` 输入邮箱。本地默认 `EMAIL_PROVIDER=file`，登录与邀请邮件会保存到 `.tmp/mail` 下的 JSON 文件（仓库已忽略）。打开邮件正文中的一次性链接即可完成登录；控制台不会输出 Token 或链接。首次登录自动创建 `app_users` 资料，之后可以创建私有工作区并邀请成员。

宿主机 Windows 的逐项步骤（Node/pnpm、PostgreSQL 服务、`.env`、PowerShell 命令）见 [交接手册的 Windows 配置章节](HANDOFF.md#4-windows无-docker配置步骤)。

### 容器路径（配置存在；运行时待有 Docker 的环境补验）

```bash
cp .env.example .env
# 编辑 .env：必须把 AUTH_SECRET 换成 32+ 字符真实随机值；占位符在 production 会被拒绝
docker compose up --build
```

打开 <http://localhost:3000>。Compose 会启动 PostgreSQL、应用迁移与幂等 seed（含 10 个需求类别字典），再启动 Web；本地邮件捕获写入 `mail_capture` 卷，可在容器内 `/app/.tmp/mail` 查看。M1、M2 的容器运行时和真实邮件投递都没有在本项目执行，不能据此声称生产部署已验收。

停止服务：`docker compose down`。需要清空本地数据库卷时使用 `docker compose down -v`。

## 完整体验流程（本地）

1. 打开 <http://localhost:3000>，点击「登录」，用任意自己的邮箱请求魔法链接；本地到 `.tmp/mail` 的最新 JSON 里复制一次性链接打开。
2. 进入「提交问题」`/submit` 提交一个需求（默认私有；选择公开必须勾选显式授权）。提交后自动进入需求详情页。
3. 在需求详情页完成「提交 → 分诊 → 验证 → 已验证」闭环：
   - 「证据与核验」：添加证据（样本意愿、访谈意愿、试用意愿、工作流数据等），有管理权限者可人工核验（通过 / 驳回 / 重置）；
   - 「推进状态与机会评估」：按受控路径逐步推进（不能跨级），查看进入「待建造」前的准入检查，并填写/追加五维机会评估（评级、理由、证据引用、总体理由、建议）。
   - 状态推进到「已验证」后，在「Brief 与公开建造机会」面板填写 Brief 草稿并保存、确认当前版本、发布为公开机会（可撤回、可导出 Markdown）；Brief 修改会生成新版本并需重新确认。确认公开且需求进入「待建造」后，`/build-opportunities` 才匿名可见。
4. 公开需求可在 `/discover`、`/validated` 和 `/wishes/[slug]` 被匿名浏览；登录用户可在公开详情页登记样本/访谈/试用意愿（默认私有，选择公开才计入去重公开摘要）。
5. 公开建造机会：匿名访问 `/build-opportunities` 列表与 `/build-opportunities/[briefId]` 详情；登录用户（非需求所有者）提交承接申请（方案、预计周期、作品链接），申请为 `pending` 不代表认领。需求经理在需求管理页的 Brief 面板接受或拒绝（拒绝需填原因）；接受后同事务创建 `in_progress` 建造项目并把需求推进到「建造中」。Builder 在 `/builds` 查看自己的申请与项目。
6. 平台审核员：先完成一次登录以创建账户，然后在项目目录运行 `pnpm moderator:grant <你的登录邮箱>`（撤销用 `pnpm moderator:revoke <邮箱>`）；刷新后导航出现「审核队列」`/moderation`，可对公开需求分诊、归档/恢复与核验公开证据。审核员看不到私有需求、私有证据，也不管理 Brief 或承接申请。
7. 工作区：`/workspaces` 创建工作区并邀请成员；工作区概览展示真实成员/需求/验证计数，工作区需求由创建者或 Owner/Admin 管理。

## 认证与邮件

- **认证库**：Auth.js 负责邮箱魔法链接 Token、数据库会话、Cookie、CSRF 与 `/api/auth/*`。业务层只从 `getActor()` 获取应用用户，不接受客户端提供的角色/工作区授权依据。
- **登录与退出**：`/sign-in` 请求邮件；`/sign-in/check-email` 提示检查邮箱；工作区壳页提供退出按钮。
- **本地邮件捕获器**：`EMAIL_PROVIDER=file`，输出目录由 `EMAIL_CAPTURE_DIR` 指定（默认 `.tmp/mail`）。文件包含原始登录/邀请链接，必须保持忽略，不能提交或公开。
- **生产邮件**：`EMAIL_PROVIDER=resend`，配合 `EMAIL_PROVIDER_API_KEY` 与已核验的 `EMAIL_FROM`。M1 未验证真实 Resend 投递；生产环境的 `file` 被拒绝，只有 Playwright 配置会在 `NODE_ENV=production` 的本地构建服务上显式设置 `ALLOW_LOCAL_EMAIL_CAPTURE=true`。
- **邀请规则**：随机 Token 只出现在邮件与链接中，数据库只存 SHA-256 哈希；邀请 7 天过期、单次使用，必须已登录且邮箱匹配。过期/重复/撤销 Token 均有确定拒绝结果。
- **不记录敏感内容**：结构化日志和 API 错误日志不写邮箱全文、Token、邀请链接或 Cookie；邀请 Token 路径段在错误日志中替换为 `[REDACTED]`。
- **业务通知邮件（M6 outbox）**：交付提交/接受/要求修改、反馈提交、被采用、被授权测试者 6 类站内通知在业务事务内同时写入 `email_outbox`（登录魔法链接与工作区邀请仍同步发送，不走 outbox）。处理由受保护内部路由 `POST /api/internal/email-outbox/process` 完成（需 `EMAIL_WORKER_TOKEN` ≥16 字符，未配置时返回 404；`x-worker-token` 缺失/不匹配返回 401）；本地或服务器可运行 `pnpm email:outbox`，生产按 [运维手册](docs/OPERATIONS.md) §4 配置 cron/任务计划。失败按 1/2/4/8/16 分钟退避、最多 5 次后标记 `failed`，`last_error` 已脱敏；未处理的通知邮件只会留在 `pending`，不会丢失。真实 Resend 投递仍未验证。

## 常用命令

| 命令                                | 用途                                                       |
| ----------------------------------- | ---------------------------------------------------------- |
| `pnpm dev`                          | 本地开发服务器                                             |
| `pnpm build` / `pnpm start`         | 生产构建与启动                                             |
| `pnpm format` / `pnpm format:check` | 格式化 / 只检查                                            |
| `pnpm lint`                         | ESLint，禁止 warning                                       |
| `pnpm typecheck`                    | TypeScript                                                 |
| `pnpm test:unit`                    | 纯单元测试                                                 |
| `pnpm test:integration`             | 使用真实 PostgreSQL 的集成测试                             |
| `pnpm test`                         | 单元 + 集成                                                |
| `pnpm test:e2e`                     | Playwright；需先构建并配置数据库与 `AUTH_SECRET`           |
| `pnpm verify`                       | 格式、Lint、类型、单元与集成检查                           |
| `pnpm db:generate`                  | 生成 Prisma Client                                         |
| `pnpm db:migrate:deploy`            | 应用已有迁移                                               |
| `pnpm db:migrate --name <name>`     | 创建开发迁移                                               |
| `pnpm db:seed`                      | 执行可重复的 seed                                          |
| `pnpm db:reset`                     | 重置本地数据库并重新 seed（仅本地）                        |
| `pnpm moderator:grant <email>`      | 将已登录过的账户设为平台审核员                             |
| `pnpm moderator:revoke <email>`     | 撤销平台审核员权限                                         |
| `pnpm email:outbox`                 | 处理一批到期的通知邮件 outbox（需 `EMAIL_WORKER_TOKEN`）   |
| `pnpm retention:cleanup`            | 按保留期限清理过期通知/outbox/幂等键/限流计数/审计（C-14） |

第一次运行 Playwright 前安装浏览器：`pnpm exec playwright install chromium`。

`pnpm test:e2e` 默认使用 `http://localhost:3000` 并启动 `next start`。如果本机 3000 端口被占用，可以设置 `E2E_PORT`，例如 PowerShell：

```powershell
$env:E2E_PORT = "3100"
pnpm test:e2e
```

E2E 配置会把 `APP_URL`/`AUTH_URL` 指向该测试 origin，在生产模式的本地测试服务中启用文件邮件捕获，并从同一个本地捕获目录读取一次性链接。测试辅助设置只在 Playwright 配置里生效，生产入口没有免认证或默认文件邮件捕获。

集成测试和 seed 必须连接真实 PostgreSQL，不会退回到 SQLite 或内存数据库。本地测试使用 `.env` 中的 `DATABASE_URL`；测试数据不得指向生产库。

## 环境变量

`.env.example` 是可复制模板，`.env` 被忽略。

- `DATABASE_URL`：PostgreSQL 连接配置（`?schema=public` 由 Prisma 适配器解析）。
- `APP_URL`：公开的应用地址。
- `AUTH_URL`：Auth.js 回调与登录链接使用的规范 origin；本地为 `http://localhost:3000`。
- `AUTH_SECRET`：**M1 必填**，至少 32 字符；生产/容器拒绝模板占位符。生成后用密钥管理注入，不能提交。
- `EMAIL_PROVIDER`：`file`（仅本地/测试）或 `resend`（生产适配器）；未填时非 production 默认 file，production 必须显式配置。
- `EMAIL_CAPTURE_DIR`：本地捕获目录，默认 `.tmp/mail`。
- `EMAIL_PROVIDER_API_KEY`、`EMAIL_FROM`：Resend 适配器使用的密钥与发件人；真实密钥只在部署环境设置。
- `ALLOW_LOCAL_EMAIL_CAPTURE`：仅 Playwright 本地测试服务在 production 模式下允许 `file` 的显式保护值；正常生产不得启用。
- `EMAIL_WORKER_TOKEN`（M6/C-14，可选）：内部路由（`/api/internal/email-outbox/process`、`/api/internal/retention/cleanup`）与 `pnpm email:outbox` 的共享令牌，至少 16 字符；未配置时两个内部路由返回 404，通知邮件保持 `pending`、过期数据不会被自动清理。生产用密钥管理注入，不提交。
- `EMAIL_*`（其余）、`LLM_*`、`STORAGE_*`：后续 Provider 的预留配置；M0–M6 均不调用 AI Provider 或对象存储。
- `NEXT_OUTPUT=standalone`：仅容器构建使用，`Dockerfile` 已设置。

`lib/config/env.ts` 在服务端按需校验配置；错误只报告字段名，不回显 URL 或密钥。Auth.js 配置懒初始化，构建阶段不需要数据库或运行时密钥。

## 目录与边界

```text
app/                页面与 Route Handler（只做协议、认证上下文和响应映射）
  api/auth/         Auth.js 认证路由
  api/internal/     内部运维路由（M6 outbox 处理 `/api/internal/email-outbox/process`、C-14 保留清理 `/api/internal/retention/cleanup`，由 `x-worker-token` 保护）
  api/v1/           M1 工作区/成员/邀请 API，M2 `/public/wishes*`、`/public/wish-categories` 与 `/wishes*`，M3 证据/核验/流转/评估/就绪/审核，M4 Brief/确认/发布/撤回/导出、公开机会、承接申请/决策、建造项目 API，M5 进度更新/交付/审核/试用反馈/测试者授权/采用与撤回/公开已采用案例/站内通知 API
  robots.ts / sitemap.ts  动态 `/robots.txt` 与 `/sitemap.xml`（M6，只列公开路径与公开实体）
  builds/           登录用户的“我的承接”与 `/builds/[projectId]` 项目工作台（交付、审核、进度更新）
  feedback/         试用反馈页 `/feedback/[deliveryId]`
  shipped/          公开已采用案例列表与详情（仅 adopted + public + 未归档 + 公开同意）
  notifications/    站内通知列表
  build-opportunities/ 匿名公开建造机会列表与详情（含登录后申请入口）
  sign-in/          登录与检查邮箱
  moderation/       平台审核员公开需求队列与审核详情（仅公开范围）
  workspaces/       工作区列表、Overview（含真实未归档需求计数）、Members
  invitations/      登录后接受邀请
  discover/         公开需求市场（搜索/类别/状态/标签/排序/分页）
  submit/           登录提交需求（默认私有、公开预览与同意确认）
  wishes/           `/wishes/[slug]` 匿名公开详情、`/wishes` 我的需求、`/wishes/edit/[wishId]` 私有管理（含证据、流转、评估与 Brief/申请审批面板）
components/         可访问 UI、认证表单、成员管理、需求卡片/公开视图/Wish 表单与可见性/归档组件、Brief 内容视图/申请表单/页面壳
lib/auth/           Auth.js 配置
lib/config/         环境校验与公网地址解析（`getAppUrl`/`absoluteUrl`）
lib/db/             数据库适配器、健康检查
lib/http/           统一错误、请求 ID、JSON 校验、同源保护、按 actor 固定窗口限流（`rate-limit.ts`）
lib/providers/email 邮件端口、本地捕获器与 Resend 适配器
modules/auth/       Actor、身份映射、Token 工具
modules/access/     工作区角色策略
modules/workspace/  工作区/成员/邀请应用服务与校验
modules/wish/       Wish 常量、strict 校验、公共/私有 DTO、权限策略、查询与创建/编辑/可见性/归档事务服务、M4 转换图与 `ReadinessPolicy`
modules/evidence/   证据校验、权限策略、录入/核验服务与去重公开摘要
modules/assessment/ 五维评估版本化存储、校验与查询
modules/brief/      Brief 常量/校验/DTO/错误/Markdown 渲染、Brief 版本/确认/发布/撤回/导出服务、公开机会查询
modules/build/      承接申请/决策、交付/审核/进度更新校验、DTO 与事务服务
modules/feedback/   测试者授权、试用反馈与撤回、`AdoptionPolicy m5-v1`、公开 Shipped 查询
modules/notification/ 站内通知写入/列表/已读 + M6 邮件 outbox（模板、入队、处理与重试）
modules/audit/      审计写入（含 wish/证据/评估/brief/申请/项目/授权/交付/反馈实体类型）
scripts/            运维脚本（set-moderator.mjs 平台审核员授权、process-email-outbox.mjs 触发 outbox 处理）
prisma/             schema、版本化迁移与 seed
tests/              单元、真实数据库集成、Playwright E2E
docs/               产品/工程/ADR/实施状态
```

## M1 已提供

- Auth.js 邮箱魔法链接登录、数据库会话、Cookie/CSRF 与退出；应用用户按不可变 `auth_subject` 映射。
- 私有工作区创建与真实成员关系；Owner / Admin / Member 服务端权限矩阵。
- 每个工作区唯一 Owner、最后 Owner 保护，以及显式、原子的所有权转移。
- 成员列表、角色调整/移除、邀请/撤销/接受；邀请 Token 只存哈希、7 天过期、单次使用且邮箱匹配。
- 跨工作区/不存在资源统一 404，不泄漏标题、成员或存在性；API 使用统一 `{ error: { code, message, details?, requestId } }`。
- 成员变更、所有权转移、邀请生命周期与审计同事务；导航和页面只展示服务端授权查询结果或真实空态。
- 单元、真实 PostgreSQL 集成与 Chromium E2E：权限、最后 Owner、并发转移、邀请过期/复用/不匹配、日志脱敏与完整魔法链接流程。

## M2 已提供

- 公开需求市场：首页真实最新 3 条公开需求与真实总数/空态、`/discover` 中文关键词（分词 AND、ILIKE 通配符转义）与类别/公开状态/精确标签/排序（`newest`/`oldest`/`recently_updated`）/分页筛选；匿名 `/wishes/[slug]` 公开详情（`force-dynamic`）。
- 严格的公共/私有 DTO 分离：公开列表摘要固定 12 字段、公开详情固定 18 字段（M3 加入聚合 `evidenceSummary`），不含 `id`、owner/workspace 标识、邮箱/联系方式或证据正文；公开 SQL 强制 `visibility='public'`、未归档且状态属于公开白名单（排除 `draft`/`archived`）。
- 登录用户创建与编辑 Wish（`/submit`、`/wishes`、`/wishes/edit/[wishId]`）：初始 `status='submitted'`；`currentSolution` 必填（可明确写“目前没有解决办法”）；strict `PATCH` 只改内容字段；私有页面全部 `noindex, nofollow`。
- 显式公开同意：默认私有；公开创建或转公开必须 `confirmPublicConsent=true` 并记录当次 `publicConsentAt`；转私有立即清空；撤回后重新公开必须重新勾选并写入新的时间戳；预览与实际公开详情共用 `toPublicWishDetail` 和 `PublicWishContentView`。
- 权限与隔离：个人 Wish 仅创建者可见/可管；工作区 Wish 当前有效成员只读、创建者（仍是成员）或工作区 Owner/Admin 管理；退出成员/非成员/跨工作区/不存在 ID 统一 404（响应除 `requestId` 外一致），可见但无权管理返回 403；平台 Moderator 不自动获得私有读取权。
- 专用归档：`POST /api/v1/wishes/{wishId}/archive` 仅允许 `submitted → archived`（行锁重读、两段式 UI 确认），原子写 `archived_at`、`wish_status_history` 与 `audit_logs`，重复归档 409；归档后的恢复按 M3 受控流转规则执行；不提供任意 `status` 修改接口或物理删除。
- 幂等与反垃圾：`POST /api/v1/wishes` 支持可选 `Idempotency-Key`（库内只存 SHA-256），同键同负载重放 200 且不重复写数据、不耗限流额度，同键不同负载 409；单 actor 每小时创建 ≥20 次返回 429 并带 `Retry-After`。
- 10 个参考类别字典由 `pnpm db:seed` 幂等 upsert（不插入任何用户、工作区或 Wish 演示数据）；M2 契约已冻结于 `api/openapi.yaml`（后续里程碑继续冻结各自契约）。

## M3 已提供

- 证据：8 类证据（发生频率佐证、样本/访谈/试用意愿、工作流数据、付费意愿声明、替代方案不满、其他），按 `private`/`workspace`/`public` 授权范围可见；参与型意愿按（需求, 用户, 类型）去重；手动人工核验（通过/驳回/重置）及审计；不启用 `actual_payment`。
- 公开证据摘要：只展示公开授权且未被驳回的聚合计数（总证据、已核验、去重参与者、各类意愿数），不暴露证据正文、来源、身份或外键。
- 受控状态流转：`submit → triage → validating → validated` 等逐步推进，含 `needs_info`/`not_now`/`archived`/恢复规则；服务端策略校验、同事务状态历史与审计；M3 当时对 `brief_draft`/`build_ready` 等 M4 目标统一拒绝（M4 起已接通），不开放任意 `status` PATCH。
- 准入检查（ReadinessPolicy `m3-v1`）与五维机会评估（问题强度、证据质量、方案空白、MVP 可行性、可持续性）：每维保存评级、理由与证据引用，版本追加，不合成单一黑盒分数，付费意愿仅作声明。
- 平台审核队列 `/moderation`：仅平台审核员可见，只处理公开需求；详情页复用证据核验与治理面板，仅能看到 public 范围证据与公开内容。
- 需求详情页新增「推进状态与机会评估」面板；平台审核员角色通过 `pnpm moderator:grant <email>` 授予（数据库标记 `is_platform_moderator`）。
- 席位边界：M3 时点尚未实现 BuildUpdate 进度更新、交付与交付审核、试用反馈（`adopted`）、通知与支付/AI；这些能力已在 M5 部分实现（见下），支付与 AI 仍未实现。

## M4 已提供

- **Brief（每个 Wish 一个，多版本）**：经理（个人创建者；工作区 Owner/Admin 或仍为成员的创建者）在需求管理页填写 Brief 草稿；每次保存追加不可变的 `brief_versions` 行（上限 50 版本）。首次保存时若需求为 `validated`，同事务自动推进到 `brief_draft`。确认（`POST /brief/confirm`）要求问题与背景、目标用户、目标、MVP 范围、非目标、用户场景、功能需求、Given/When/Then 验收标准、风险全部完整；发布（`POST /brief/publish`）要求当前版本已确认、需求公开且未归档并处于 `brief_draft`。修改已确认/已发布内容会生成新版本并重置为草稿、清空确认（需重新确认）；需求进入 `build_ready` 后锁定 Brief（不能改、不能撤回）。`GET /brief/export` 导出 Markdown（仅 `publicRef`、版本、内容与证据摘要，不含邮箱/内部 ID）。
- **受控状态机与准入 `m4-v1`**：接通 `validated → brief_draft → build_ready`（不可跳级），`brief_draft → validated/archived`、`build_ready → archived`、`building → archived`；`building` 只由接受申请触发（M5 起追加 `building ↔ shipped` 聚合与 `shipped → adopted`，见下）。`ReadinessPolicy` 升至 `m4-v1`：`mvp_scope_missing`/`acceptance_criteria_missing` 由当前 Brief 版本计算，`brief_not_confirmed_public`（硬前提）由“Brief 已发布+公开+当前版本已确认+需求公开未归档”满足；平台 Moderator 带理由例外只能豁免可豁免项并记录 `exceptionApproved`/`policyVersion`，阻塞时写审计不改状态。
- **公开建造机会**：`GET /api/v1/public/build-opportunities`（匿名；`q` 转义 ILIKE 搜索 Brief 标题/问题与需求标题/问题，`category`、分页，严格查询参数）与 `GET /api/v1/public/build-opportunities/{briefId}`（匿名；不满足条件或非法 ID 一律 404 `OPPORTUNITY_NOT_FOUND`）。统一条件：需求 `public` + 未归档 + `build_ready` + 有效公开同意，且 Brief `published` + `public` + 当前版本已确认。公开 DTO 使用精确白名单：摘要 10 字段、详情 18 字段（含实时公开证据摘要），不含 owner/工作区/邮箱或证据正文。页面 `/build-opportunities` 与 `/build-opportunities/[briefId]`；已发布公开 Brief 的需求公开页提供机会入口。
- **承接申请与 BuildProject**：登录的非所有者可申请（方案 30–5000、预计周期、最多 5 个 http/https 作品链接）；机会不可申请 409 `OPPORTUNITY_NOT_OPEN`，重复申请 409 `APPLICATION_DUPLICATE`，申请始终 `pending` 且不创建项目、不改变需求状态。仅需求经理可查看申请列表并接受/拒绝（拒绝必填原因 2–2000）；接受在同一事务内把申请置为 `accepted`、创建 `in_progress` 建造项目（含首条项目状态历史）、把 `build_ready` 需求推进到 `building` 并写需求历史与审计；同一 Brief 可接受多个申请形成独立项目。`GET /build-projects`（本人作为 builder）与 `GET /build-projects/{projectId}`（builder 或需求经理，其余 404）。页面 `/builds`（我的申请与项目）与需求管理页 Brief 面板中的申请审批。
- **权限边界**：Brief 读写、确认、发布、撤回、导出与申请审批仅限需求经理；平台 Moderator 不获得 Brief/申请管理权（对公开未归档需求返回 403 `WISH_ACTION_FORBIDDEN`，其余不可见场景 404）；申请列表不暴露申请人邮箱；公开机会不返回内部用户 ID。
- **契约与文档**：`api/openapi.yaml` 升至 `version: 1.3.0`，冻结 M4 新路径与 `Brief`/`BriefContent`/`PublicOpportunitySummary`/`PublicOpportunityDetail`/`BuildApplication`/`BuildProject` 等 schema（`additionalProperties: false`）；`db/schema.sql` 与迁移 `20261231010000_m4_brief_build` 对齐；新增 `docs/adr/0006-m4-brief-and-build-opportunities.md` 与 `docs/m4-implementation-plan.md`。
- **边界**：M4 时点不包含 BuildUpdate、Delivery/交付审核、试用反馈/`adopted`、通知与邮件 outbox、Shipped 页面、AI Brief 生成、Brief 附件上传、申请撤回接口与平台 Brief 审核后台（交付/反馈/采用/Shipped/站内通知已在 M5 提供，见下）。

## M5 已提供

- **进度更新与交付**：Builder 在 `/builds/[projectId]` 提交进度更新（`GET/POST /api/v1/build-projects/{projectId}/updates`，仅 `in_progress|submitted` 且需求未归档）与交付物（`POST .../deliveries`，仅 `in_progress`、需求 `building`、Brief 当前版本已确认）。交付必须至少有一个 http/https（≤500、无凭据）的 demo 或 release 地址，并提供完成说明（20–5000）、已知限制（2–3000）、运行说明（2–5000）与逐项验收结果（恰好覆盖当前 Brief 版本全部验收标准，失败项需说明）；服务端快照 Given/When/Then，不信任客户端历史。提交后项目转 `submitted`，当没有其他进行中项目时需求聚合为 `shipped`，写项目历史、审计并通知需求经理。
- **交付审核**：仅需求经理可 `POST /api/v1/deliveries/{deliveryId}/review`（`accept` 或 `request_changes`，要求修改必须填写 10–3000 字说明）；只能审核项目最新交付。`accept` 让交付与项目 `accepted`，需求保持 `shipped`——**接受交付不等于 `adopted`**；`request_changes` 让交付 `changes_requested`、项目回 `in_progress`，需求按聚合规则回到 `building`。两者都写项目历史、审计并通知 Builder。
- **测试者授权**：Wish 级 `wish_tester_authorizations`，原始需求者默认具备测试者资格（不建行）；需求经理在需求管理页的测试者面板从 `trial_opt_in` 证据参与者中授权/软撤回（`GET/POST /api/v1/wishes/{wishId}/testers`、`POST .../{testerId}/revoke`）；仅在 `build_ready|building|shipped|adopted` 且未归档时可授权，撤回不追溯已提交反馈。
- **试用反馈与撤回**：原始需求者或有效授权测试者可在 `/feedback/[deliveryId]` 提交反馈（`GET/POST /api/v1/deliveries/{deliveryId}/feedback`）：是否试用、是否解决核心问题、持续使用意愿与说明；`testerBasis`/授权引用由服务端固化，`solved && !tried` 被拒绝；同一交付同一提交者仅一条有效反馈；未试用或未解决都不算正向；提交者可通过 `POST /api/v1/adoption-feedback/{feedbackId}/withdraw` 软撤回（已撤回保留历史）。
- **采用 `adopted` 与自动回退**：`AdoptionPolicy m5-v1` 要求至少一条有效正向反馈（已试用且解决核心问题，来自原始需求者或提交时有效授权的测试者，且所在交付为所属项目最新交付、状态 `submitted|accepted`）。仅需求经理可经 `POST /api/v1/wishes/{wishId}/transition` 从 `shipped` 转 `adopted`（不满足返回 409 `ADOPTION_NOT_READY`）；成功写入 `wish_status_history.metadata`（`policyVersion`、`adoptedByFeedbackIds`、`positiveTesterCount`）、审计 `trigger: "adoption_verified"` 并通知 Builder 与正向反馈测试者。撤回最后一条有效正向反馈时，已采用的需求在同事务内自动回退为 `shipped`（系统历史/审计 actor 为空）。
- **公开 Shipped 案例**：`/shipped` 与 `/shipped/[slug]`（匿名 `GET /api/v1/public/shipped` 与 `/{slug}`）；仅 `adopted + public + 未归档 + 公开同意` 的需求出现；列表按最近采用时间倒序分页，详情展示交付摘要/已知限制/链接与正向反馈/试用反馈计数，不含邮箱、反馈正文或内部用户 ID；不满足或不存在统一 404 `SHIPPED_CASE_NOT_FOUND`。
- **站内通知**：`GET /api/v1/notifications`（`{items, unreadCount}`）与 `POST /api/v1/notifications/{notificationId}/read`；事件含交付提交/接受/要求修改、反馈提交、被采用、被授权测试者；`/notifications` 页面与导航未读数；M5 时点仅数据库内通知，M6 起同步入队邮件 outbox（见下）。
- **契约与文档**：`api/openapi.yaml` 升至 `version: 1.4.0`，M5 全部路径与显式 DTO schema 冻结（无遗留 `UNIMPLEMENTED` 草案）；`db/schema.sql` 同步 M5 表/约束/部分唯一索引与 `wish_status_history.metadata`；新增 `docs/adr/0007-m5-delivery-feedback-and-adoption.md` 与 `docs/m5-implementation-plan.md`。
- **边界**：M5 时点的邮件 outbox、全路径限流/幂等加固、SEO/可访问性收尾与上线前合规已在 M6 与 C-14 补齐（见下）；不包含支付、AI（P1）；承接申请撤回与 Brief 版本压缩仍无接口。

## M6 已提供

- **邮件 outbox**：6 类业务通知（交付提交/接受/要求修改、反馈提交、被采用、被授权测试者）在业务事务内同时写入 `email_outbox`，固定模板（主题 `[Wish to Ship] <标题>` + 站内通知文案 + `APP_URL` 站内链接），不含反馈正文、他人邮箱或 Token；魔法链接与工作区邀请继续同步发送。`processEmailOutbox` 以 `FOR UPDATE SKIP LOCKED` 领取到期行，成功置 `sent`，失败脱敏记录 `last_error` 并按 1/2/4/8/16 分钟退避（封顶 1 小时），最多 5 次后 `failed`；同时清理 1 天前的限流计数行。内部路由 `POST /api/internal/email-outbox/process` 由 `EMAIL_WORKER_TOKEN` 保护（未配置 404、令牌错误 401、成功 200 计数、异常 503），`pnpm email:outbox` 为触发脚本。
- **限流与幂等加固**：`rate_limit_counters` 固定窗口按 actor 计数，新增 8 条策略（申请 10/h、交付 10/h、反馈 20/h、进度更新 120/h、测试者授权 60/h、交付审核 120/h、Wish 流转 120/h、工作区邀请 30/h），超限 429 `RATE_LIMITED` + `Retry-After` 且零副作用；申请、交付、反馈三个创建端点支持可选 `Idempotency-Key`（重放返回原资源当前状态、不重复写审计/通知/outbox/不耗限流；同键不同体 409 `IDEMPOTENCY_CONFLICT`；非法 key 400）。
- **SEO/noindex/可访问性**：`/robots.txt`（禁止私有路径并声明 sitemap）、`/sitemap.xml`（静态公开页 + 公开 Wish/机会/已采用案例，每类上限 5000、异常回退）、`metadataBase`/OpenGraph/Twitter、公开列表页 canonical、`SiteHeader` 导航 `aria-current="page"`；私有页面保持 `noindex, nofollow`。
- **运维文档**：新增 [docs/OPERATIONS.md](docs/OPERATIONS.md)（环境变量、`pg_dump`/`pg_restore` 备份恢复、迁移与回滚、outbox 定时触发（cron/任务计划/宿主 curl）、失败重查与重排 SQL、保留清理、健康判断、Compose 与原生自部署、反向代理与安全头、`/health` 观测、升级步骤、限流与幂等运维、C-14 上线阻断项）。
- **契约与迁移**：`20270101000000_m6_outbox_rate_limit`（`email_outbox`、`rate_limit_counters`）；`api/openapi.yaml` 升至 `1.5.0`（8 个写端点补 `429`、三个创建端点补 `Idempotency-Key` 参数）；`db/schema.sql` 同步。
- **边界**：outbox 无内置定时器，需外部触发；通知列表无分页；限流为按 actor 固定窗口；C-14 后 `email_outbox` 的 `sent`/`failed` 行由保留清理服务按 30 天删除（`pending` 永不清理）。

## C-14 上线合规已提供

- **法律页面**：`/privacy`（隐私政策，12 节，含保留期限表）、`/terms`（服务条款，13 节）、`/guidelines`（内容与社区规范，6 节），公开可索引并列入 `/sitemap.xml`；文本与元数据（版本 1.0、生效日期 2027-01-01、运营方 `tyjsnz`、联系邮箱 `tyjsnz@gmail.com`、适用中华人民共和国法律）单一来源为 `lib/legal/documents.ts`，版式组件 `components/legal/legal-document.tsx`。
- **全站入口**：页脚 `法律与规则` 三个链接；登录页“登录或继续使用即表示你已阅读并同意《服务条款》与《隐私政策》”；需求提交页隐私政策与社区规范链接；导航“账号”入口（桌面 `/account`、移动“账号与数据”）。
- **账号与数据**：`/account`（未登录跳转登录、`noindex, nofollow`）提供数据导出与注销。`GET /api/v1/account/export` 仅返回本人数据（JSON 附件 `wish-to-ship-export-<日期>.json`，`no-store`），写审计 `account.data_exported`，限流 5/h；`POST /api/v1/account/delete` 要求严格 `{confirmEmail}`（大小写不敏感），仍为含其他成员工作区 owner 时 409 `ACCOUNT_DELETION_BLOCKED`，成功后撤销其 pending 邀请、删除成员关系/通知/私有 outbox/幂等键/会话与登录凭据、匿名化账户（`已注销用户`）并保留其 authored 内容、审计 `account.deleted` 不存原邮箱，原邮箱可重新注册；限流 3/h。
- **保留期限与清理**：`lib/legal/retention.ts` 定义通知 90 天、`sent|failed` outbox 30 天、幂等键 30 天、限流计数 1 天、审计日志 730 天；`runRetentionCleanup` 单事务清理；内部路由 `POST /api/internal/retention/cleanup`（与 outbox 共用 `EMAIL_WORKER_TOKEN`）或 `pnpm retention:cleanup` 触发；`docs/OPERATIONS.md` §3.4 给出保留期限表与调度方式。
- **契约与迁移**：`api/openapi.yaml` 升至 `1.6.0`（新增 `/account/export`、`/account/delete` 与对应 schema，说明 10 条限流）；无新迁移、无 Prisma schema 变更。
- **边界**：法律文本为工程初稿，上线前需运营方/法务复核；注销保留 authored 内容并匿名化归属，不提供逐条内容删除；导出/注销仅本人自助（无管理员代操作）；保留期限为代码常量，修改需重新部署。

## 贡献与安全

- 所有权限判断必须在服务端；公共 DTO 使用 allowlist，不能直接序列化 ORM 行。工作区与私有 Wish 数据全部是私有的；公共列表/详情只从带显式公开谓词的公共查询读取并映射到精确字段白名单（Wish 12/18 字段、机会 10/18 字段、Shipped 8/12 字段、ShippedDelivery 7 字段），私有详情/列表页设置 `noindex, nofollow`。
- M6 起：`/sitemap.xml` 与 `/robots.txt` 只输出公开路径与公开实体；通知邮件正文由服务端固定模板生成，不含反馈正文、他人邮箱或 Token；`email_outbox.last_error` 入库前脱敏（邮箱 → `[redacted-email]`，≤300 字符）；内部路由仅共享令牌保护且不写入日志；写端点限流/幂等拒绝时不产生任何业务副作用。
- C-14 起：账号导出仅含本人 authored/接收的数据，不返回他人信息、`authSubject`、会话、限流计数或幂等哈希；导出与注销均写审计且注销审计不存原邮箱；注销后旧会话失效、原账号导出返回 401；`/account` 为 `noindex, nofollow` 并禁止抓取；内部保留清理路由与 outbox 路由同样受 `EMAIL_WORKER_TOKEN` 保护（未配置 404、错 token 401）。
- 不提交真实密钥、个人数据、生产数据库快照或未经核验的市场数字；`.env`、`.tmp`、生成的 Prisma Client、`.next` 与测试报告均被忽略。
- 每个里程碑完成时运行质量检查并更新 [实施状态](docs/IMPLEMENTATION_STATUS.md)；未通过的检查不能标为完成。
