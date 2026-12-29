# Implementation Status

- Project: Wish-to-Ship
- Milestone: **M2 — 公开需求市场与需求录入（本地关口全部通过；容器运行时未补验）**
- Date: 2026-12-30
- Agent / Owner: OpenCode（Big Pickle）/ 本地会话
- Next milestone: **M3 尚未开始**（需用户明确授权；开工前必须先裁决 C-02 并修订 AT-008）
- Git 状态：M0/M1 已在 `origin/main`（M1 实现 `dc086ed`、clean-CI 修复 `f2eac9b`，基点 `8bfcdeb`）；**M2 仅做本地 Conventional Commit 提交，不推送 `origin/main`，因此 GitHub Actions 未运行、远端 CI 未验证**。

## Completed

### M2（本次检查点）

- [x] 数据模型与迁移 `20261230000000_m2_wishes`：新增 `wish_categories`、`wishes`、`wish_status_history`、`idempotency_keys` 四张表，启用 `pg_trgm`；外键 `wishes.owner_user_id` RESTRICT、`wishes.workspace_id` CASCADE、`wishes.category_key` RESTRICT、`wish_status_history.wish_id` CASCADE、`wish_status_history.actor_user_id` RESTRICT、`idempotency_keys` 两外键 CASCADE。`contact_share_*`、`assigned_moderator_id`、`wish_relations` 按 ADR-0004 延后到所属里程碑，未建空壳列/表。
- [x] 数据库 CHECK 与索引：`current_solution` NOT NULL 且 btrim 长度 2–2000（C-01）；`title` 5–140、`problem_statement` 20–10000、`target_user` 2–300、`usage_scenario` 5–2000；`public_ref ~ '^W-[A-Z0-9]{8}$'`、`slug ~ '^[a-z0-9]{18}$'`；`tags` cardinality ≤ 10；`(visibility='public') = (public_consent_at IS NOT NULL)`；`(status='archived') = (archived_at IS NOT NULL)`；4 个字段 `gin_trgm_ops` 索引、tags GIN、公开发现部分索引（含 `(status, created_at DESC, id DESC)`）与普通 B-tree 索引。
- [x] 分类种子与幂等（C-13）：`prisma/seed.ts` 仅幂等 upsert `WISH_CATEGORY_CATALOG` 的 10 个软件问题类别（`automation`、`file_processing`、`data_sync`、`dev_tools`、`team_collaboration`、`internal_tools`、`customer_support`、`reporting_analytics`、`integration_plugin`、`other`），**不插入任何用户、工作区、Wish、历史或审计行**。
- [x] C-07 显式公开同意：表单默认 `private`；创建 `public` 或私有→公开必须显式传 `confirmPublicConsent === true`（否则 400 `PUBLIC_CONSENT_REQUIRED`），写入当次 `publicConsentAt`；公开→私有立即清空 `publicConsentAt`；重新公开必须重新勾选且写入**严格更新**的 `publicConsentAt`（`clock_timestamp()`，同事务读取保证递增）；同值切换为 200 无变更且不写审计。可见性只能通过专用 `POST /api/v1/wishes/{wishId}/visibility` 改变，`PATCH /api/v1/wishes/{wishId}` 使用 `.strict()`（拒绝 `visibility`/`status`/`workspaceSlug`/`workspaceId`/`ownerUserId` 及空对象 `{}`，返回 400 `VALIDATION_ERROR` 且未知键进入 `details.fields`）。
- [x] M2 权限与存在性保护（ADR-0004 §3）：个人 Wish 仅创建者可见/可管；工作区 Wish 当前有效成员可读，创建者（仍是有效成员）或工作区 `owner`/`admin` 可编辑内容/改可见性/归档；退出工作区的原创建者按非成员处理返回 404；平台 `is_platform_moderator` 不自动获得私有读取权。API 未登录访问 `/api/v1/wishes*` 返回 401 `AUTHENTICATION_REQUIRED`；不可见/不存在/非 UUID 的 `wishId` 与非成员 `workspaceSlug` 分别返回统一 `WISH_NOT_FOUND` / `WORKSPACE_NOT_FOUND`（404 响应体除 `requestId` 外逐字节一致）；可见但无权管理返回 403 `WISH_ACTION_FORBIDDEN`。页面 `/wishes`、`/wishes/edit/[wishId]`、`/submit` 未登录重定向 `/sign-in?callbackUrl=...`，非成员 `workspaceSlug` 404。
- [x] M2 状态与归档边界：创建固定 `status='submitted'`，同事务写 `wish_status_history`（`from_status=NULL → submitted`）与 `wish.created` 审计；编辑内容在事务内锁行重读后写 `wish.updated` 审计（摘要只含 `changedFields` 键名数组，不记私有正文，且无字段变化时不写审计）。仅提供专用 `POST .../archive` 执行 `submitted → archived`（行锁内重读状态，原子更新 `status`+`archived_at`、写历史含可选 `reason`（≤500 字）与 `wish.archived` 审计）；重复归档 409 `WISH_ALREADY_ARCHIVED`，非 `submitted` 非归档状态 409 `WISH_STATE_CONFLICT`。不提供通用 `/transition`、不做物理删除。
- [x] 公开检索与脱敏（C-13/C-01/C-07）：公共查询在 SQL 层强制 `visibility='public' AND archived_at IS NULL AND status IN PUBLIC_WISH_STATUSES`（`PUBLIC_WISH_STATUSES` 为排除 `draft`/`archived` 的 11 个状态）；`q` ≤120 字分词（空格切分，token AND），在 `title`/`problem_statement`/`target_user`/`usage_scenario` 上做转义 `%`/`_`/`\` 后的 `ILIKE` 子串匹配（中文短词实测召回）；`tag` 精确匹配（小写归一化，`tags @>`）、`category`（启用类别）、`status`（限公开白名单）筛选；`sort` 白名单 `newest`（默认）/`oldest`/`recently_updated`，静态 SQL `ORDER BY` 映射并带 `id` 稳定次级排序；`page ≥ 1`、`1 ≤ limit ≤ 50`（默认 20），`total` 与 `items` 在同一事务同一 WHERE 计算。公开 `status`/`visibility`/`sort` 查询参数把原生 GET 表单提交的 `""` 归一化为 `undefined`（`sort` 回落 `newest`），但 `status=archived`/`draft`、未知键仍报 400。
- [x] 公共/私有 DTO 严格分离：`toPublicWishSummary` 精确 **11 字段**白名单；`toPublicWishDetail` 精确 **17 字段**白名单（无 `id`、`ownerUserId`、`workspace*`、邮箱/电话/联系方式、Auth 身份字段，也不返回占位的 `evidenceSummary` 或 `publicBrief`）；`toWishPrivateDetail` 独立 **26 字段**（含服务端计算的 `permissions: { canEdit, canChangeVisibility, canArchive }`），OpenAPI 中不再用 `allOf` 继承公共 schema，三者均 `additionalProperties: false`。
- [x] 幂等与基础限流（C-12）：`POST /api/v1/wishes` 可选 `Idempotency-Key`（trim 后 1–128 字符，非法格式 400 `IDEMPOTENCY_KEY_INVALID`），库表只存 `sha256(key)` 与 canonical JSON 请求体的 `request_hash`，唯一约束 `(actor_user_id, scope, key_hash)`；事务内先锁当前 actor 的 `app_users` 行串行化：同 actor 同 key 同 payload 重放返回原需求 HTTP 200（不重复建行、不写重复历史/审计、不占限流额度），同 key 不同 payload 返回 409 `IDEMPOTENCY_CONFLICT`；近 1 小时创建 ≥20 次返回 429 `RATE_LIMITED` 并带 `Retry-After` 响应头（`AppError.headers` 经 `withApiHandler` 透传，保留 `cache-control: no-store`）。
- [x] M2 冻结的 7 个 Route Handler（9 个 HTTP 操作）：`GET /api/v1/public/wish-categories`、`GET /api/v1/public/wishes`、`GET /api/v1/public/wishes/{slug}`、`GET|POST /api/v1/wishes`、`GET|PATCH /api/v1/wishes/{wishId}`、`POST /api/v1/wishes/{wishId}/visibility`、`POST /api/v1/wishes/{wishId}/archive`；统一经 `withApiHandler`（Next 16 异步 params、JSON 解析与体积上限、Zod、同源 Origin + JSON Content-Type + `Sec-Fetch-Site` CSRF、统一 `{ error: { code, message, details?, requestId } }` 与 `X-Request-Id`、安全错误日志不记正文/SQL）。
- [x] 页面与交互（全部真实数据库读写、无虚构数字）：
  - `/`：真实最新 3 条公开需求与真实公开总数；无公开需求时显示诚实空态 `还没有公开需求`；保留 `#how-it-works`、`#current-stage` 与阶段边界说明。
  - `/discover`：匿名公开列表，原生 `<form method="get">` 支持关键词/类别/公开状态（仅公开白名单）/精确标签/排序与分页；无效参数显示 `部分筛选参数无效` 提示并回退默认查询；无结果显示 `没有找到符合条件的公开需求`；`export const dynamic = "force-dynamic"`。
  - `/wishes/[slug]`：匿名公开详情，`force-dynamic`；与预览共用 `toPublicWishDetail` 和 `PublicWishContentView`（详情 `headingLevel="h1"`）；私有/归档/不存在/格式非法 slug 均走同一个 404 `需求未找到`（`generateMetadata` 失败只返回通用标题 + `noindex`），正常公开页不输出 `noindex`。
  - `/submit`：登录门槛 + 成员 `workspaceSlug` 校验；`WishForm` 默认私有、实时 `PrivacyNotice` 与公开预览（明确提示“预览与实际公开字段同源”）、字段级错误 `${id}-error` + `aria-invalid`/`aria-describedby`、`role="alert"`；创建时幂等 key 保存在 `useRef` 跨重试复用；创建与可见性确认合并为单一原生 `<form>`，不嵌套 `<form>`。
  - `/wishes`（`noindex, nofollow`）：我的需求列表，范围为本人个人需求 + 当前所属未归档工作区需求（`status` 可筛 `archived` 供本人回看），支持筛选/分页；带有效 `workspaceSlug` 时使用 `WorkspaceShell` 展示 `需求` 标签页，否则用 `SiteHeader`。
  - `/wishes/edit/[wishId]`（`noindex, nofollow`）：私有详情/管理页，展示服务端状态、`StatusHistoryList`、可见性/隐私说明与 `?created=1` 成功提示；`permissions` 控制 `WishForm mode="edit"`（只提交变更字段）、独立 `VisibilityActions`（region `可见性设置`）与两段式内联确认的 `ArchiveWishButton`（region `归档需求`，不用 `window.confirm`）；无权限成员看到只读字段与只读说明，归档后不再显示“工作区当前成员只读”提示。
  - 公共壳与工作区：`SiteHeader` Badge 改为 `M2 · 公开需求市场`，桌面与新增 `<lg` 可见的 `移动端导航` 在登录态包含真实 `我的需求`；`WorkspaceShell` 新增 `需求` 真实链接，`验证 · M3`/`Brief · M4`/`建造 · M5` 保持诚实占位；工作区 Overview 展示真实未归档需求计数与入口；`/validated`、`/build-opportunities`、`/shipped` 仍为诚实占位页。
- [x] 契约与文档同步：`api/openapi.yaml` 冻结上述 7 个 M2 路径的 schema/参数/分页/排序/幂等头/429 `Retry-After`/各错误响应，`info.description` 明确列出 M2 已实现端点并声明 M3–M5 草案路径未实现；`db/schema.sql` 参考约束同步 C-01/C-07/C-13/M2 表（仍非运行时初始化脚本）；新增 `docs/adr/0004-m2-wish-market-and-consent.md`。
- [x] M2 未调用任何 LLM/AI Provider、未引入 Redis、未做文件上传/支付/跨工作区搬运/自动合并，未改变 Apache-2.0 `LICENSE`。

### M1（既有检查点，回归通过）

- [x] Auth.js（`next-auth@5.0.0-beta.32`）+ `@auth/prisma-adapter@2.11.3` 数据库会话；邮箱一次性魔法链接经独立 `EmailProvider` 端口（开发/测试写 `.tmp/mail` JSON，生产适配器为 Resend）；配置懒初始化，构建不依赖运行时密钥或数据库。
- [x] `auth_users`/`auth_accounts`/`auth_sessions`/`auth_verification_tokens` 与 `app_users`（`auth_subject` 一对一）；`workspaces`/`workspace_memberships`/`workspace_invitations`/`audit_logs` 与全部约束；每工作区最多一个 Owner 部分唯一索引。
- [x] 服务端 `getActor()`/`requireActor()`、Owner/Admin/Member 角色策略、最后 Owner 保护、显式并发安全所有权转移（锁工作区行）、邀请 SHA-256 哈希/7 天过期/单次使用/邮箱匹配、事务审计与统一 API 外壳。
- [x] M1 页面 `/sign-in`、`/sign-in/check-email`、`/workspaces`、`/workspaces/[slug]`、`/workspaces/[slug]/members`、`/invitations/[token]`；M2 在其上扩展了真实需求计数和 `需求` 导航，M1 成员/邀请流程在 M2 全量回归（集成 + E2E）中全部再次通过。
- [x] M1 远端 CI 历史记录：`f2eac9b` 的 GitHub Actions run [50689927195](https://github.com/tyjsnz/wish_to_ship/actions/runs/50689927195) **success**（仅代表 M1 当时提交，不代表 M2 本地提交）。

### M0（既有检查点，保留）

- [x] Next.js 16 App Router + React 19 + strict TypeScript + Tailwind 4 + ESLint/Prettier + Vitest/Playwright + Prisma 7 + PostgreSQL 17。
- [x] 统一错误包络、请求 ID、脱敏日志、真实数据库 `/health`、响应式公共壳、基线迁移、Docker/Compose 文件与 CI。
- [x] 历史标签 `m0-foundation`（`8515e17`，不移动/重打）。

## Not completed

- [ ] **M3–M6 全部未开始**：Evidence（样本/访谈/试用意愿/工作流数据等证据、同意范围、核验状态、去重）、分诊与通用状态流转（`triage`/`needs_info`/`validating`/`validated`/`not_now` 及通用 `/transition`）、五维 Opportunity Assessment、审核/分诊后台与平台治理动作、Brief（版本/确认/发布/Markdown）、Build Opportunities/申请/项目、Delivery/审核、试用反馈/`adopted`、通知、邮件 outbox、支付、AI、公开证据摘要、恢复归档、数据导出/删除 SLA 均未实现。`api/openapi.yaml` 中 `/evidence`、`/transition`、`/assessment`、`/briefs` 等路径仅为明确标注“未实现”的后续草案，运行时没有对应路由文件。
- [ ] **容器运行时仍未验证**：本机 Docker daemon/引擎不可用；本轮 `docker compose config --quiet` 通过，未执行 `docker build`/`docker compose up`/容器内迁移/health/邮件卷检查。
- [ ] **真实 Resend 投递未验证**：没有生产 API Key；M2 登录/邀请仍使用本地 `EMAIL_PROVIDER=file`（`.tmp/mail`）验证。邮件失败重试队列/outbox 仍未实现（P1）。
- [ ] **GitHub Actions 未验证 M2**：本轮按要求只做本地提交、不 `git push`，远端 CI 没有运行。
- [ ] **C-02 与 AT-008 冲突保持开放**：`docs/ACCEPTANCE_TESTS.md` 的 AT-008 仍写 `submitted` 直接转 `validating`，与 PRD §6.1 的 `submitted → triage → validating` 冲突；M2 刻意不实现 `/transition`，必须在 M3 开工前把 AT-008 修订为两步并补无权限断言。
- [ ] **AT 覆盖边界**：AT-021（M1 成员范围）、AT-002、AT-003、AT-004、AT-005、AT-006 以及 AT-022/AT-023/AT-024/AT-025 的 M2 范围已验证；**AT-001 的“证据摘要”子项因 Evidence 属于 M3 而延后，AT-001 整体记为部分通过**；AT-007–AT-020 全部 Deferred。不能把 M2 测试通过写成 AT-001–AT-025 全量通过。

## Files changed

以下为本次 M2 新增/修改文件（M0/M1 文件仅列被 M2 触碰者）：

### 数据库、契约与配置

- `prisma/schema.prisma`（新增 `WishCategory`/`Wish`/`WishStatusHistory`/`IdempotencyKey` 模型与关系，枚举仍以字符串+CHECK 保持一致）
- `prisma/migrations/20261230000000_m2_wishes/migration.sql`（新建）
- `prisma/seed.ts`（幂等 upsert 10 个类别）
- `db/schema.sql`（参考 SQL 同步 M2 列/CHECK/索引/`wish_categories`/`idempotency_keys`）
- `api/openapi.yaml`（M2 路径与 DTO schema 冻结，草案标注未实现）

### 领域、应用服务与基础设施扩展

- `modules/wish/constants.ts`、`modules/wish/errors.ts`、`modules/wish/validation.ts`、`modules/wish/dto.ts`
- `modules/wish/application/policy.ts`、`modules/wish/application/access.ts`、`modules/wish/application/wish-queries.ts`、`modules/wish/application/wish-service.ts`
- `modules/audit/audit.ts`（`AuditEntityType` 增加 `"wish"`）
- `lib/http/errors.ts`（`AppError.headers`）、`lib/http/route.ts`（透传安全 `AppError.headers`）、`lib/http/validation.ts`（`unrecognized_keys` 映射到具体字段 `details.fields`）、`lib/http/client.ts`（`apiRequest` 支持自定义 headers）

### API 路由

- `app/api/v1/public/wish-categories/route.ts`
- `app/api/v1/public/wishes/route.ts`、`app/api/v1/public/wishes/[slug]/route.ts`
- `app/api/v1/wishes/route.ts`、`app/api/v1/wishes/[wishId]/route.ts`
- `app/api/v1/wishes/[wishId]/visibility/route.ts`、`app/api/v1/wishes/[wishId]/archive/route.ts`

### 页面与组件

- `app/page.tsx`、`app/discover/page.tsx`、`app/wishes/[slug]/page.tsx`（替换 M1 占位/骨架页）
- `app/submit/page.tsx`（替换占位页）、`app/wishes/page.tsx`、`app/wishes/edit/[wishId]/page.tsx`（新建）
- `app/workspaces/[slug]/page.tsx`（真实未归档需求卡片与入口）
- `components/wish/status-pill.tsx`、`components/wish/wish-card.tsx`、`components/wish/public-wish-content-view.tsx`、`components/wish/privacy-notice.tsx`、`components/wish/wish-form.tsx`、`components/wish/visibility-actions.tsx`、`components/wish/archive-wish-button.tsx`
- `components/layout/site-header.tsx`（M2 Badge、桌面/移动端真实导航）、`components/layout/workspace-shell.tsx`（`wishes` 真实标签页）

### 测试与文档

- `tests/unit/wish-policy.test.ts`、`tests/unit/wish-dto.test.ts`、`tests/unit/wish-validation.test.ts`（新建）
- `tests/integration/wish-lifecycle.test.ts`、`tests/integration/wish-access.test.ts`、`tests/integration/wish-search-api.test.ts`（新建，连真实 PostgreSQL）
- `tests/e2e/m2-wishes.spec.ts`（新建，4 个串行 E2E 用例）、`tests/e2e/public-shell.spec.ts`（Badge 与移动端导航更新）
- `tests/support/integration-fixtures.ts`（扩展 M2 用户/Wish 测试夹具与清理）
- `docs/IMPLEMENTATION_STATUS.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/adr/0004-m2-wish-market-and-consent.md`、`HANDOFF.md`、`README.md`、`AGENTS.md`、`CHANGES.log`

## Database migrations

按顺序共 3 条迁移（`_prisma_migrations` 记录一致）：

1. `20261221000000_m0_baseline`：`CREATE EXTENSION IF NOT EXISTS pgcrypto`。
2. `20261221060000_m1_identity_workspace_access`：Auth.js 四表、`app_users`、`workspaces`、`workspace_memberships`、`workspace_invitations`、`audit_logs`。
3. `20261230000000_m2_wishes`：`pg_trgm`、`wish_categories`、`wishes`、`wish_status_history`、`idempotency_keys` 及全部 CHECK/FK/索引。目录名 `20261230000000` 显式排在 M0/M1 之后，避免 fresh DB 外键/扩展顺序错误。

实测结果：

- **Fresh 空临时库**（`wishship_m2_fresh_my91etkp`，验证后 `DROP DATABASE ... WITH (FORCE)` 已删除）：`prisma migrate deploy` 成功；`prisma db seed` 连续执行两次成功（幂等）；核验 `auth_users=0`、`app_users=0`、`workspaces=0`、`wishes=0`、`wish_status_history=0`、`audit_logs=0`、`wish_categories=10`、`pg_trgm` 扩展已启用（`pg_extension` 计数 1）。
- **本机主库 `wishship`**：3 条迁移已应用；M2 最终一轮全量 E2E 结束后实测 `auth_users=0`、`app_users=0`、`workspaces=0`、`wishes=0`、`wish_categories=10`、`idempotency_keys=0`、`audit_logs=0`（E2E 早期失败轮次遗留的 `@example.test` 测试数据已按测试邮箱后缀精确事务清理，未触碰任何非测试数据——当前库本身除测试数据外无其他业务行）。`db/schema.sql` 未作为初始化脚本执行。

## Tests executed

以下均为 **2026-12-30（Asia/Shanghai）本轮 M2 最终代码**的实际执行结果；未执行或未通过的检查不标为通过。

| Command | Result | Notes |
|---|---|---|
| `pnpm verify` | 通过（exit 0） | 依次通过 `format:check`（Prettier）、`lint`（ESLint 9 `--max-warnings=0`，0 warning）、`typecheck`（`tsc --noEmit`，strict + `noUncheckedIndexedAccess`）、unit、integration。 |
| unit — `pnpm test:unit`（含在 verify 内） | 通过 | **12 个文件、66 个测试**（M1/M0 的 9 文件 45 测试 + 新增 `wish-policy` 5、`wish-dto` 6、`wish-validation` 10 共 21 测试；`wish-validation` 含原生 GET `""` 归一化回归测试）。 |
| integration — `pnpm test:integration`（含在 verify 内，真实 PG 17.12） | 通过 | **8 个文件、30 个测试**（M1 的 5 文件 16 测试 + 新增 `wish-lifecycle` 7、`wish-access` 3、`wish-search-api` 4 共 14 测试），覆盖事务历史/审计、CHECK 直插拒绝、公开同意与重新公开时间递增、重复/并发归档、幂等重放/冲突/哈希存储、限流 429+`Retry-After` 与重放不占额度、权限矩阵/平台 Moderator 不越权、逐字节一致 404、中文搜索/通配符转义/筛选/排序/分页一致、CSRF/严格 PATCH/错误包络无堆栈 SQL。 |
| `pnpm build`（带本地 `.env`，安全清理 `.next` 后） | 通过（exit 0） | Next.js 16.5.3；所有 App Router 页面均输出为 `ƒ (Dynamic)`（`/`、`/discover`、`/wishes/[slug]` 等公开数据页已 `force-dynamic`）。 |
| `pnpm build`（无 `.env`/无运行时密钥，最终代码复跑） | 通过（exit 0） | 临时 `Move-Item .env .env.bak-for-build` 在 `try/finally` 中执行，构建后确认 `.env` 已恢复且备份文件不存在；随后恢复 `.env` 再次清理 `.next` 执行 `pnpm build` 亦 exit 0，最终 `.next` 来自有 `.env` 的干净构建。 |
| E2E — `E2E_PORT=3100 pnpm test:e2e`（针对上述干净 build 产物） | 通过（exit 0） | **11 个 Chromium 测试全部通过（21.7s）**：`health` 1 + `public-shell` 5 + `m1-auth-workspaces` 1 + `m2-wishes` 4。M2 覆盖匿名公开浏览/搜索/类别/标签/非法参数提示/公开 17 字段 DTO/无 `noindex` 与非 PII、跨工作区隔离与成员只读/Owner 管理、可访问表单错误/公开预览/显式同意与重新勾选/归档两段确认、390px 移动端无横向溢出与移动导航；`afterAll` 清理本次测试用户/工作区/Wish/审计/幂等记录。3100 端口结束后无监听残留。 |
| fresh DB `migrate deploy` + `seed` ×2 | 通过 | 见上节；临时库已删除，0 业务行、10 类别。 |
| 主库测试后残留检查 | 通过 | 最终 E2E 后 SQL 计数全部为 0（`wish_categories=10`）。 |
| `docker compose config --quiet` | 通过（exit 0） | 仅配置静态校验通过，**不等于容器运行时通过**。 |
| OpenAPI YAML 解析（Python `yaml.safe_load`） | 通过 | 26 个 path 键、34 个 component schemas；其中 7 个 M2 path（9 个操作）为已实现契约，其余后续草案在 `info.description` 标明未实现；`PublicWishSummary` 11 字段、`PublicWishDetail` 17 字段、`WishPrivateDetail` 26 字段（无 `allOf`）、`WishCategory` 3 字段，均 `additionalProperties: false` 且全字段 required。非完整契约测试套件。 |
| GitHub Actions（M2） | 未运行（不声称通过） | 按要求本地提交、不推送。 |

执行环境：Windows（win32）、Node **v22.23.4**（`pi-node\current`，进程级 PATH，满足 `engines` `^22.12.0 || >=24.0.0`）、pnpm **12.4.1**（`.tmp\bin\pnpm.cmd`）、原生 PostgreSQL **17.12**（`127.0.0.1:5432`，非 Docker）。E2E 使用 `E2E_PORT=3100`（`baseURL=http://localhost:3100`，`webServer` 为 `next start --hostname 127.0.0.1 --port 3100`，Playwright 配置已处理 Next 16 loopback URL 规范化为 `localhost` 的差异）。

### 历史检查点测试记录（非本轮 M2 结果）

- M1（2026-12-21，`dc086ed`/`f2eac9b`）：`verify` 通过（unit 9 文件 45 测试、integration 5 文件 16 测试）、带 env 与无 env `build` 通过、fresh 空库 M0→M1 迁移与 seed×2 通过、`E2E_PORT=3100` Chromium E2E 7 测试通过、`docker compose config --quiet` 通过；`f2eac9b` 的 GitHub Actions run 50689927195 为 **success**。M2 全量测试已把 M1 全部用例作为回归再次跑绿（本地），但未重新触发远端 CI。

## Acceptance tests

对照 `docs/ACCEPTANCE_TESTS.md` 原文逐条记录，未完整满足判据的条目不记为全量通过：

- **Passed（M2 范围内判据全部满足并有自动化测试）**：
  - **AT-021（M1 成员范围）**：M1 既有用例在 M2 全量回归中再次通过。
  - **AT-002**：匿名直接访问私有 Wish 公开 slug URL 得统一 404 页面，访问 `/api/v1/public/wishes/{slug}` 得 404 `WISH_NOT_FOUND`（private/archived/unknown/非格式 slug 的 body 除 `requestId` 外逐字节一致），访问私有 API 得 401，不泄漏存在性。
  - **AT-003**：跨用户/跨工作区替换 `wishId` 读取/修改返回统一 404 或按已公开可见性规则不泄漏私有内容；响应不含目标标题、描述、成员信息；非成员 `workspaceSlug` 列表/创建均 404；退出工作区的原创建者同样 404。
  - **AT-004**：缺标题/问题描述/发生场景/当前解决办法等必填或长度不符时，前端显示字段级错误并聚焦/关联错误（`aria-invalid`、`${id}-error`、`role="alert"`），服务端 Zod 同时拒绝（400 `VALIDATION_ERROR` + `details.fields`）。
  - **AT-005**：创建/编辑选择与详情页 `VisibilityActions` 均实时显示公开预览与隐私提示；预览与公开详情共用 `toPublicWishDetail` 和 `PublicWishContentView`；切 Private 明确提示仅本人/工作区成员可见，公开必须显式勾选同意。
  - **AT-006**：账户有邮箱的 Alice 创建公开需求后，公共 API 与页面均无 `email`/`phone`/`private_contact`/`ownerUserId`/`workspace*`/Auth 身份字段（11/17 精确键集合断言 + 页面正文断言）。
  - **AT-022（M2 生命周期范围）**：创建/内容编辑/可见性切换/归档同事务写 `wish_status_history`（创建与归档状态迁移）与 `audit_logs`（`wish.created`/`wish.updated`/`wish.visibility_changed`/`wish.archived`），含 actor、action、entity（`entityType='wish'`）、时间与变更摘要；私有正文不入审计摘要；失败/拒绝操作无成功审计。M3 后续状态流转接入时须扩展复验。
  - **AT-023**：公开搜索/类别/标签/状态/排序/分页均只返回 `visibility='public' AND archived_at IS NULL` 且状态属于公开白名单的需求，`total` 与 `items` 一致，`status=archived`/`draft` 筛选被拒绝。
  - **AT-024（归档主分支）**：所有者通过专用归档动作后，公开列表与公开详情立即不再展示（按 ADR-0004 不公开陈列归档状态），`wish_status_history` 与审计保留，不物理删除；重复/并发归档有确定 409。M3 的恢复归档及其他状态归档规则届时扩展。
  - **AT-025（M2 API 范围）**：M2 全部 7 个路由的字段错误、未登录、无权限、不存在、状态/幂等冲突、限流错误均使用统一 `{ error: { code, message, details?, requestId } }` 包络，不返回堆栈或 SQL（集成测试与 E2E 断言）。
- **Partially passed（不计入全量通过）**：
  - **AT-001**：公开列表、标题、摘要、类别、状态、无邮箱/内部评论/私有附件已验证；判据中的**“证据摘要”子项延至 M3**（M2 无 Evidence 表，拒绝伪造 `evidenceSummary` 或计数）。待 M3 证据摘要上线后复验全条。
- **Deferred（未开始实现，不声称通过）**：
  - AT-007–AT-020（含 AT-008：C-02 两步流转冲突仍待 M3 开工前修订；AT-009/010 建造准入与例外属 M3/M4；AT-011 五维评估 M3；AT-012/013 Brief M4；AT-014/015 机会与申请 M4；AT-016/017 进度与交付 M5；AT-018/019/020 交付/反馈/`adopted` M5）。端到端主流程（`ACCEPTANCE_TESTS.md` §3）在 M3–M5 完成前整体 Deferred。

## Security and privacy checks

- **授权在服务端**：`getActor()` 只从数据库会话解析；所有私有查询在 SQL/Prisma `where` 内带 `ownerUserId` 或有效 `workspaceMembership` 约束，不是“先查全表再 UI 隐藏”；`workspaceId`/`ownerUserId`/`status`/`visibility` 等服务器持有字段无法通过 strict schema 注入（测试覆盖）。
- **公共/私有 DTO 与查询分离**：公共查询使用显式列清单 `PUBLIC_SUMMARY_SELECT`/`PUBLIC_DETAIL_SELECT`（不 SELECT `owner_user_id`/`workspace_id`），DTO 映射器显式构造 11/17 字段；公共 SQL WHERE 强制公开+未归档+非 draft 白名单。公共页面 `force-dynamic`，公共 API 响应 `cache-control: no-store`，避免跨用户缓存泄漏。
- **SEO/索引隔离**：`/wishes` 与 `/wishes/edit/[wishId]` 均 `noindex, nofollow`；公开详情仅在正常可见时允许索引，私有/归档/不存在统一走通用 `notFound()` 与通用 metadata（`noindex`），不在 metadata 中回显私有标题。
- **审计与日志最小披露**：`wish.updated` 摘要只写 `changedFields` 字段名；`wish.visibility_changed` 只写前后可见性与同意时间；归档 `reason` 仅写 `wish_status_history.reason`（审计摘要记必要元数据），日志不写需求正文/邮箱全文/Idempotency-Key 原文（库内只存 SHA-256）。
- **CSRF 与输入边界**：写方法要求 `application/json` + 同源 `Origin` 校验与 `Sec-Fetch-Site` 拒绝跨站；请求体有大小上限与 JSON 解析错误包络；Zod `.strict()` 拒绝多余字段并把未知键映射为字段级错误；搜索 `q` 长度上限与 `ILIKE` 通配符转义防 `%`/`_` 通配注入；原生 GET 空串归一化不会把 `archived`/`draft` 放进公共筛选。
- **限流与并发**：创建限流与幂等判断都在 `app_users` 行锁事务内，多实例共享同一 PostgreSQL 仍有效；可见性/归档/编辑均事务内锁行（`FOR UPDATE`）后重读当前状态，测试覆盖并发重复归档只有一次成功。
- **AI / 外部数据外发**：M2 无任何 LLM 调用，没有私有或公开数据发往第三方模型；无对象存储/文件上传。

## Environment / setup deviations (this machine)

- 默认 PATH 的 `node` 是 `v21.5.0`（不受支持）；本会话每条 PowerShell 均显式前置 `$env:PATH = "$PWD\.tmp\bin;C:\Users\Administrator\AppData\Local\pi-node\current;$env:PATH"` 使用 Node **v22.23.4** 与 `.tmp\bin\pnpm.cmd`（pnpm **12.4.1**），并设置 `$env:TEMP/$env:TMP = "$PWD\.tmp\temp"`、`PLAYWRIGHT_BROWSERS_PATH=$PWD\.tmp\playwright-browsers`。未永久修改系统 PATH。
- 原生 PostgreSQL 17.12 位于 `127.0.0.1:5432`（二进制在忽略目录 `.tmp\tooling\pg17\pgsql\bin`，数据目录 `.tmp\pgdata`）；数据库连接凭据从本地忽略 `.env` 的 `DATABASE_URL` 解析（不要在脚本里用易错的正则拆密码去跑 `psql`，可直接用 `pg` Client 连接）。
- 3000 端口由无关 Gitea（PID 7300）占用、3001 端口由另一项目 Vite（PID 32632）占用，**均未停止或触碰**；M2 E2E 使用 `E2E_PORT=3100`，结束后 3100 无监听残留。
- `.env` 被 `.gitignore` 忽略，已配置 `DATABASE_URL` 与 `EMAIL_PROVIDER=file`；无 `.env` 构建通过临时重命名 `.env`（`try/finally` 恢复）完成。
- 安全清理 `.next`：Windows 下 `.next/node_modules` 可能含 ReparsePoint/Junction，先对 `-Attributes ReparsePoint` 子项执行 `cmd /c rmdir` 再 `Remove-Item -Recurse -Force`，避免 EPERM 或误删链接目标。
- Docker CLI 存在但 daemon 不可用；容器运行时未验证。真实 Resend 未配置。

## Risks / assumptions

- **中文检索扩展性**：`pg_trgm` GIN 索引可加速含 ≥3 字符 trigram 的 `ILIKE` 子串匹配，但 1–2 字中文短词（如“发票”两字共 1 个汉字 trigram 时视具体分词/字节而定）在数据量大时可能无法有效命中 trigram 索引而退化顺序扫描；M2 数据规模下实测毫秒级通过，M6 或真实规模压测时需评估 `pg_trgm` 阈值/`word_similarity` 或专用分词方案（不引入外部搜索集群的约束不变）。
- **限流与幂等记录治理边界**：当前只在 `POST /api/v1/wishes` 做 20 次/小时/人的创建限流；登录、公开读取等端点依赖 M6 的全局限流。`idempotency_keys` 表 M2 没有 TTL 定时清理任务（记录随 Wish/用户 CASCADE 删除，长期运行需在 M6 增加保留期清理任务，清理前需评估重放窗口）。
- **同意时间戳依赖数据库时钟**：重新公开时 `publicConsentAt` 递增依赖 PostgreSQL `clock_timestamp()` 同一事务内比较，已实测严格增大；若客户端时钟不同不影响服务端判定（前端未参与时间戳生成）。
- **M2 状态机刻意收窄**：M2 只允许 `submitted → archived`，归档后不能恢复（UI 明示“不可撤销”），也不能转私有或编辑；若 M3 允许更多状态归档或恢复，需要补充状态机表、历史与权限规则，不能把 M2 规则硬编码进通用状态服务。
- **AT-001 证据摘要缺口**：公开详情页目前用文字说明证据核验将在 M3 开放，未展示 `evidenceSummary`；这是有意遵守“不编造证据计数”，AT-001 全量验收依赖 M3。
- **Docker / Resend / 远端 CI**：容器运行时、真实 Resend 投递、M2 提交的 GitHub Actions 均未验证；`compose.yaml` 本地默认 `EMAIL_PROVIDER=file`/`ALLOW_LOCAL_EMAIL_CAPTURE=true` 只限本地使用，生产必须切换 Resend 并关闭本地捕获开关。Auth.js v5 beta（`5.0.0-beta.32`）升级需重跑认证与全量 E2E。

## Next actions

1. **停在 M3 之前**：本轮 M2 只提交到本地分支（不 `git push`）；未经用户明确授权不开始 M3（Evidence、分诊/状态机、评估、审核后台）。
2. 若需远端 CI 或同步远端仓库，先由用户确认后再执行 `git push` 并查看对应 commit 的 GitHub Actions 实际 run 结果，再回填本节（不得沿用 M1 的绿灯）。
3. M3 开工前必须先完成的前置裁决：
   - **C-02 / AT-008**：把 `docs/ACCEPTANCE_TESTS.md` AT-008 改为 `submitted → triage → validating` 两步，并补无权限用户在每一步都被拒绝的断言（不改 PRD 状态机迁就测试）。
   - **C-03（M3 部分）/C-04（M3 平台治理部分）/C-11**：确认 `ReadinessPolicy` 版本化规则、独立/高质量证据定义、`build_ready` 平台例外权限边界、五维 `evidenceRefs` 与证据按类型 Schema/去重/同意范围/公开范围；冻结 M3 OpenAPI 与测试计划后再写代码。
   - 实现 Evidence 与公开证据摘要后，补做 **AT-001** 的证据摘要子项并复验 AT-007/008/009/010/011/022。
4. 在有 Docker 的环境补验 `docker compose up --build`、容器迁移退出码、`/health`、本地邮件卷与登录；在有真实 Resend key 的非生产环境验证投递/退信/限流。
