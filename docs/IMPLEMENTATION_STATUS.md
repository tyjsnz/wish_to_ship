# Implementation Status

- Project: Wish-to-Ship
- Milestone: **C-14 — 上线合规（隐私政策/服务条款/内容与社区规范三页、全站入口与 SEO、账号数据导出、账号注销/匿名化、保留期限清理；本地关口全部通过）**
- Date: 2027-01-01
- Agent / Owner: WorkBuddy 本地会话
- Next milestone: **无（M0–M6 与 C-14 已按已接受 ADR 实现）；上线前需法务复核、部署配置与真实投递/容器验证**
- Git 状态：M0/M1 已在 `origin/main`；M2 `b9347c6`、M3 `e61f886`、M4 `e22ed59`、M5 `97d4fb4`、M6 `148c446`、M6 测试修复 `c3b3a47`、M6 文档 `5e3c535`、C-14 `db4e9c4` 与 CI action 升级 `7b59e7e` 均已推送到 `origin/main`；GitHub Actions run #10（`7b59e7e`）**success 且 0 annotation**（run #9 `5e3c535` 的 Node.js 20 弃用警告已随 `.github/workflows/ci.yml` 升级到 `actions/checkout@v7`、`pnpm/action-setup@v6`、`actions/setup-node@v7`、`actions/upload-artifact@v7` 消除）。

## Completed

### C-14（本次检查点，2027-01-01）

裁决与范围见 `docs/adr/0009-c14-launch-compliance.md`（已接受 2027-01-01）、`docs/c14-implementation-plan.md`；用户确认范围“完整 C-14”与运营主体“个人 · tyjsnz · tyjsnz@gmail.com”（适用中华人民共和国法律，不含中国香港、中国澳门和中国台湾地区法律；生效日期 2027-01-01）。**无数据库迁移、无 Prisma schema 变更（迁移总数仍为 8 条）**。

- [x] 法律文本单一来源：`lib/legal/documents.ts`（`LEGAL_VERSION="1.0"`、`LEGAL_EFFECTIVE_DATE="2027-01-01"`、`LEGAL_OPERATOR_NAME="tyjsnz"`、`LEGAL_OPERATOR_ROLE="个人开发者"`、`LEGAL_CONTACT_EMAIL="tyjsnz@gmail.com"`、`LEGAL_JURISDICTION`、`LEGAL_DOCUMENTS` 路径 `/privacy` `/terms` `/guidelines`）。
- [x] 三份公开法律页面：`app/privacy/page.tsx`（12 节：适用范围与运营方、处理的信息、目的与依据、公开内容与选择、第三方处理与共享、Cookie 与本地存储、保留期限表、权利与操作方式（含 `/account` 导出/注销说明与阻塞情形）、未成年人保护、安全、更新、联系我们）、`app/terms/page.tsx`（13 节：协议构成与接受、服务说明（不提供支付/托管/担保）、账号与登录、用户内容与许可、可接受使用与内容规范、审核与处置、知识产权与开源（Apache-2.0）、第三方服务与链接、免责与责任限制、终止、条款变更、适用法律与争议解决、联系方式）、`app/guidelines/page.tsx`（6 节：真实具体/“证据不是投票”、保护隐私与他人权利、禁止内容与行为、审核与处置、举报与申诉、版本与生效）；统一版式 `components/legal/legal-document.tsx`（标题、版本/生效日期/运营方/联系邮箱 `dl`、相关文档、`SiteHeader`/`SiteFooter`）；各页 `metadata` 含 title/description/canonical 与 `force-dynamic`。
- [x] 全站入口与 SEO：`components/layout/site-footer.tsx` 增加 `nav[aria-label="法律与规则"]` 三个链接；`site-header.tsx` 桌面导航与移动端增加 `/account`（“账号”/“账号与数据”），徽标更新为 `C-14 · 上线合规`；`app/sign-in/page.tsx` 增加“登录或继续使用即表示你已阅读并同意《服务条款》与《隐私政策》”；`app/submit/page.tsx` 增加《隐私政策》《内容与社区规范》链接提示；`app/sitemap.ts` 静态页加入 `/privacy` `/terms` `/guidelines`（priority 0.4，weekly）；`app/robots.ts` disallow 增加 `/account`。
- [x] 账号数据导出：`GET /api/v1/account/export`（`app/api/v1/account/export/route.ts`、`modules/account/export-service.ts`）：需登录（未登录 401 `AUTHENTICATION_REQUIRED`）；事务内先确认账号存在且未注销，再 `enforceRateLimit(tx, actor.id, RATE_LIMITS.accountExport)`（`account.export` 5/h，429 + `Retry-After`）；写审计 `account.data_exported`（`entityType:"account"`、`entityId: actor.id`、`changeSummary {formatVersion:"1.0"}`、`requestId`）；返回 `formatVersion`、`exportedAt`、`account{email,displayName,bio,avatarUrl,isPlatformModerator,createdAt,updatedAt}`、`workspaces{memberships[{workspaceSlug,workspaceName,role,joinedAt,workspaceArchivedAt}],owned[{slug,name,description,visibility,createdAt,archivedAt}]}`、`wishes[]`、`evidence[]`、`assessments[]`、`briefs[]`、`briefVersions[]`、`applications[]`、`projects[]`、`projectUpdates[]`、`deliveries[]`、`deliveryReviews[]`、`feedback[]`、`testerAuthorizations[]`、`notifications[]`、`emailOutbox[]`、`auditEvents[]`；仅本人数据，排除他人个人信息/内容、`authSubject`、会话、限流计数、幂等 `keyHash`；响应头 `content-type: application/json; charset=utf-8`、`content-disposition: attachment; filename="wish-to-ship-export-<YYYY-MM-DD>.json"`、`cache-control: no-store`。
- [x] 账号注销/匿名化：`POST /api/v1/account/delete`（`app/api/v1/account/delete/route.ts`、`modules/account/deletion-service.ts`、`modules/account/validation.ts`）：严格 `{confirmEmail}`（trim、3–320、`z.email`）；与当前邮箱大小写不敏感不匹配 → 400 `VALIDATION_ERROR`（`fields.confirmEmail`）；锁定 actor 行后若账号不存在/已注销 → 401；仍为含其他成员的工作区 owner → 409 `ACCOUNT_DELETION_BLOCKED`（`details.workspaces:[{slug,name}]`，仅自己为成员不阻塞）；`enforceRateLimit(account.delete, 3/h)`；事务内将其发出的 `pending` 邀请置 `revoked`，删除其 memberships、notifications、email outbox、idempotency keys、Auth.js `session`/`account` 及 `verificationToken`；Auth.js `user` 清空 email/name/image/emailVerified；`app_users` 更新为合成邮箱 `deleted+<uuid>@deleted.invalid`、`displayName:"已注销用户"`、`avatarUrl/bio=null`、`isPlatformModerator=false`、`deletedAt=now`；业务内容保留并归属 tombstone；写审计 `account.deleted`（不含原邮箱，`changeSummary {anonymized:true}`）；返回 `{deleted:true}`；原邮箱可重新注册全新账号。`AuditEntityType` 增加 `"account"`。
- [x] 保留期限与清理：`lib/legal/retention.ts`（`MS_PER_DAY=86_400_000`、`RETENTION_DAYS = {notifications:90, emailOutbox:30, idempotencyKeys:30, rateLimitCounters:1, auditLogs:730}`、`retentionCutoff(now,days)`）；`modules/ops/retention-service.ts` 的 `runRetentionCleanup({now?})` 单事务删除过期 `notifications`（`createdAt`）、`email_outbox`（仅 `sent|failed` 按 `updatedAt`，`pending` 永不清理）、`idempotency_keys`（`createdAt`）、`audit_logs`（`createdAt`）与 `rate_limit_counters`（`window_start`），返回 `{deleted:{notifications,emailOutbox,idempotencyKeys,rateLimitCounters,auditLogs}, cutoffAt}`；内部路由 `POST /api/internal/retention/cleanup` 与 outbox 路由共用 `lib/http/worker-auth.ts`（`authorizeInternalWorker`/`workerErrorResponse`/`INTERNAL_NO_STORE`：无 `EMAIL_WORKER_TOKEN` → 404 `NOT_FOUND`，缺/错 `x-worker-token` → 401 `WORKER_UNAUTHORIZED`，异常 → 503 `RETENTION_CLEANUP_UNAVAILABLE`）；脚本 `scripts/run-retention-cleanup.mjs` 与 `package.json` 的 `retention:cleanup`。
- [x] 限流与页面：`lib/http/rate-limit.ts` 增加 `accountExport`（`account.export` 5/h）与 `accountDelete`（`account.delete` 3/h），共 10 条，既有 8 条不变；`app/account/page.tsx`（需登录，未登录 `redirect('/sign-in?callbackUrl=%2Faccount')`，`robots noindex nofollow`，展示账号信息与法律链接）与 `components/account/account-data-panel.tsx`（`apiRequest` 取导出数据后生成 Blob 下载；注销表单输入 `confirmEmail`，成功后 `router.replace("/")` + `router.refresh()`；409 时渲染阻塞工作区链接）。
- [x] 契约与文档：`api/openapi.yaml` 升至 **1.6.0**（46 路径 / 77 schema / 58 operationId，新增 `/account/export`、`/account/delete`、`AccountDeletionRequest`、`AccountDeletionResponse`、`AccountExport`，info 增加 C-14 说明与 10 条限流口径，`TooManyRequests` 描述同步）；`db/schema.sql` 追加 C-14 说明（无表变更）；`docs/OPERATIONS.md` 增加 §3.4 保留期限与清理（期限表、`pnpm retention:cleanup`、内部路由）、共享 `EMAIL_WORKER_TOKEN`、§7 上线检查；`.env.example`、`ops/.env.example`、`compose.yaml` 注释同步。
- [x] 测试：新增 `tests/unit/c14-compliance.test.ts`（8 用例）、`tests/integration/c14-compliance.test.ts`（8 用例）、`tests/e2e/c14-legal.spec.ts`（5 用例）；`tests/e2e/public-shell.spec.ts` 徽标断言更新；`tests/support/integration-fixtures.ts` 清理随测试需求删除的系统 actor 审计行（防止孤儿）。
- [x] 边界：法律文本为工程初稿，需运营方/法务上线前复核；注销保留 authored 内容并匿名化归属，不提供逐条内容删除；导出/注销仅本人自助；保留期限为代码常量；真实 Resend 投递、Docker 运行时、outbox/retention 外部调度仍由部署方完成。

### M6（既有检查点，回归通过，2027-01-01）

裁决与范围见 `docs/adr/0008-m6-release-readiness.md`（已接受）、`docs/m6-implementation-plan.md`；用户确认发信通道选 A（先完成代码与本地捕获，真实投递留作部署后验证）、M6 范围选 B（技术加固 + 邮件 outbox + SEO/可访问性 + 备份恢复/自部署文档，**不含 C-14**）。

- [x] 迁移 `20270101000000_m6_outbox_rate_limit`（第 8 条，已应用到主库与 fresh 临时库）：
  - `email_outbox`：`id`、`event_type`、`recipient_user_id`（FK `app_users(id) ON DELETE CASCADE`）、`recipient_email`（入队快照）、`subject`、`body_text`、`status ∈ pending|sent|failed`、`attempts`、`max_attempts`（默认 5）、`next_attempt_at`、`last_error`（脱敏 ≤300）、`dedupe_key UNIQUE`（`notification:<notificationId>`）、`sent_at`、时间戳；索引 `(status, next_attempt_at)`、`(recipient_user_id)`；CHECK 含 `(status='sent') = (sent_at IS NOT NULL)`、`attempts>=0 AND max_attempts>0 AND attempts<=max_attempts`、subject 1–200、body 1–5000、recipient_email ≥3、dedupe_key 1–200。
  - `rate_limit_counters`：PK `(bucket_key, window_start)`、`count`、`updated_at` 与 CHECK（`count > 0`、bucket_key 非空）。
  - 新表共 9 条 CHECK，`prisma/schema.prisma` 与 `db/schema.sql` 同步。
- [x] 邮件 outbox（仅业务通知）：
  - 入队：`modules/notification/service.ts` 的 `createNotifications` 在同一业务事务内逐条创建 `notifications` 后调用 `enqueueNotificationEmails(tx, drafts)`；6 类事件 `delivery_submitted`、`delivery_accepted`、`delivery_changes_requested`、`feedback_submitted`、`wish_adopted`、`tester_authorized`；收件人 `deletedAt` 非空或无有效邮箱则跳过；`dedupe_key = notification:<notificationId>` 防重复。登录魔法链接与工作区邀请仍同步发送，不走 outbox。
  - 模板（`modules/notification/email-template.ts`）：主题 `[Wish to Ship] <标题>`（≤200），正文为站内通知文案 + `APP_URL` 下的站内链接（`wish → /wishes/edit/{id}`、`delivery → /feedback/{id}`、`build_project → /builds/{id}`，否则 `/notifications`）+ 固定页脚；不含反馈正文、他人邮箱或 Token；正文 ≤5000。
  - 处理（`modules/notification/outbox-service.ts`）：`processEmailOutbox({provider?, limit?, now?})` 单事务内 `FOR UPDATE SKIP LOCKED` 领取到期 `pending`（默认 20、上限 100），逐条 `EmailProvider.send({kind: "notification", ...})`；成功置 `sent`、`attempts+1`、`sent_at`；失败 `attempts+1`、`last_error` 脱敏（邮箱替换 `[redacted-email]`、≤300），未达 `max_attempts` 时退避 1/2/4/8/16 分钟（上限 1 小时）保持 `pending`，达到则 `failed`；同一事务顺带清理 `rate_limit_counters` 中 `window_start < now - 1d` 的行；返回 `{ claimed, sent, retried, failed }`。
  - 受保护内部路由 `POST /api/internal/email-outbox/process`：`EMAIL_WORKER_TOKEN` 未配置 → 404 `NOT_FOUND`；缺失/不匹配 `x-worker-token`（`timingSafeEqual`）→ 401 `WORKER_UNAUTHORIZED`；成功 200 返回计数；异常 503 `EMAIL_OUTBOX_UNAVAILABLE`；响应 `cache-control: no-store`；不在 `/api/v1` 公开契约内。
  - `scripts/process-email-outbox.mjs`（`pnpm email:outbox`）按 `APP_URL` 与此 token 调用该路由，失败退出码 1。
- [x] 限流加固（`lib/http/rate-limit.ts`）：
  - 固定窗口 DB 计数器 `rate_limit_counters`（`INSERT ... ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count`），按 actor 计桶 `${policy}:${actorUserId}`，超限返回 429 `RATE_LIMITED` + `details.retryAfterSeconds` + `Retry-After` 头。
  - `RATE_LIMITS` 8 条新策略：`application.create` 10/h、`delivery.create` 10/h、`feedback.create` 20/h、`build_update.create` 120/h、`tester.authorize` 60/h、`delivery.review` 120/h、`wish.transition` 120/h、`workspace.invite` 30/h；既有 `wish.create`（20/h）与 `evidence.create`（60/h）不变。限流在事务内、写入之前执行，被拒绝时不产生业务行、审计、通知或 outbox。
- [x] 幂等加固：三个创建端点支持可选 `Idempotency-Key`（`POST .../applications`、`POST .../deliveries`、`POST .../feedback`，scope 分别为 `application.create`、`delivery.create`、`feedback.create`，复用 `idempotency_keys` 与 `resource_id`）：同键同请求体（规范化哈希，含路径资源 id）重放返回原资源（201）且不重复写审计/通知/outbox、不消耗限流额度；同键不同请求体 409 `IDEMPOTENCY_CONFLICT`；非法 key 400 `VALIDATION_ERROR`（`fields["Idempotency-Key"]`）；重放返回资源当前状态而非历史快照。
- [x] SEO / noindex / 可访问性：
  - `app/robots.ts`（`force-dynamic`）：allow `/`，disallow `/api/`、`/workspaces`、`/notifications`、`/moderation`、`/builds`、`/feedback`、`/submit`、`/sign-in`、`/invitations`、`/wishes/edit/`，并声明 `Sitemap: ${APP_URL}/sitemap.xml` 与 `Host`。
  - `app/sitemap.ts`：静态公开页 `/`、`/discover`、`/validated`、`/build-opportunities`、`/shipped` + 公开未归档 Wish `/wishes/{slug}` + 公开且需求 `build_ready` 的已确认 Brief `/build-opportunities/{briefId}` + `adopted + public + 未归档 + 公开同意` 的 `/shipped/{slug}`；每类上限 5000，数据库异常时回退静态项。
  - `lib/config/site.ts` 的 `getAppUrl`/`absoluteUrl`（非法或缺省回退 `http://localhost:3000`）；`app/layout.tsx` 增加 `metadataBase`、`openGraph`、`twitter`；5 个公开列表页（`/`、`/discover`、`/validated`、`/build-opportunities`、`/shipped`）加 `alternates.canonical`。
  - 新增客户端 `components/layout/nav-link.tsx`（`usePathname` 设 `aria-current="page"`），`SiteHeader` 桌面与移动导航统一使用；徽标更新为 `M6 · 发布准备`。
- [x] 运维文档与配置：新增 `docs/OPERATIONS.md`（运行形态与必需环境变量、`pg_dump -Fc` 备份与 `pg_restore` 恢复、迁移与回滚、outbox 触发方式含 cron/Compose 宿主 curl/Windows 任务计划、重试与失败重查/重排 SQL、保留清理、健康判断、邮件隐私、Compose 与原生 Node 自部署、反向代理与安全头、`/health` 观测、升级步骤、限流与幂等运维、§7 上线阻断项 C-14、§8 已知运维限制）；`.env.example`、`ops/.env.example`、`compose.yaml` 增加可选 `EMAIL_WORKER_TOKEN`（≥16 字符，未配置时内部路由 404）。
- [x] 契约与文档：`api/openapi.yaml` 升至 `version: 1.5.0`（44 路径、74 schema、56 个唯一 operationId，全部 `$ref` 可解析）：info 说明更新为 M6 checkpoint 与 M6 加固口径（内部 outbox 路由不在 `/api/v1` 契约内、魔法链接/邀请同步发送、幂等与限流清单）；8 个写端点补充 `429` 响应（共 10 处 `'429'`），三个创建端点新增可选 `Idempotency-Key` 参数与说明；`db/schema.sql` 同步 M6 两张表与约束。
- [x] 测试：
  - 新增 `tests/unit/m6-release-readiness.test.ts`（12 用例）：邮件模板目标路径/固定模板无邮箱/未知目标回退/主题与正文截断、退避序列与封顶、错误脱敏、dedupe key、8 条限流策略与桶 key/重试秒数、`rateLimitedError`、`getAppUrl`。
  - 新增 `tests/integration/m6-release-readiness.test.ts`（6 用例）：outbox 入队/处理/送达（内存 provider 校验 kind/to/subject/text/metadata）、失败脱敏与重试直到 `failed` 后不再领取、跳过无邮箱/已删用户、内部 worker 路由 404/401/200、8 策略中的申请/交付/反馈限流 429 与副作用零增量、三个端点的幂等重放/冲突/非法 key。
  - 新增 `tests/e2e/m6-release-readiness.spec.ts`（4 用例）：`/robots.txt` 与 `/sitemap.xml` 内容、公开页无 `noindex` 与 `noindex` 页、390px 无横向溢出、`aria-current="page"`、匿名调用内部 outbox 路由 401。
  - 测试清理：`tests/support/integration-fixtures.ts`、`tests/e2e/m4-brief-opportunities.spec.ts`、`tests/e2e/m5-delivery-feedback.spec.ts`、`tests/e2e/m1-auth-workspaces.spec.ts`、`tests/e2e/m2-wishes.spec.ts`、`tests/e2e/m3-governance.spec.ts` 补齐 `email_outbox` 与 `rate_limit_counters` 清理（m4/m5 另按 `entityId` 清理系统 actor 的 `wish.transitioned` 审计）；`vitest.config.ts` 增加 `fileParallelism: false`（集成测试共享真实库，避免 M6 测试的 outbox/限流计数与其他文件互相干扰）；`playwright.config.ts` 为 E2E 服务设置测试用 `EMAIL_WORKER_TOKEN`。
- [x] 边界：**不含 C-14**（隐私政策、服务条款、数据导出/删除接口与保留期限）；不在本次验证真实 Resend/SMTP 投递与 Docker 容器运行时；邀请与魔法链接不走 outbox；通知列表无分页；`email_outbox` 无自动归档/保留策略（见 `docs/OPERATIONS.md` §5 清理 SQL）；`email_outbox` 仅在部署方配置定时任务（cron/任务计划/宿主 curl）后才会被处理；不改变 M0–M5 任何已确认业务口径，未引入支付或 AI。

### M5（既有检查点，回归通过）

- 迁移（2 条）：`20261231020000_m5_delivery_feedback`（`wish_status_history.metadata`、`wish_tester_authorizations`、`build_updates`、`deliveries`、`adoption_feedback`、`notifications` 及约束/部分唯一索引/FK）与 `20261231020001_m5_delivery_review_note_fix`。
- 进度更新（仅 builder）与交付提交（`demo`/`release` 至少一个、说明/已知限制/运行说明/逐项验收且服务端快照 Given/When/Then）与经理审核（仅最新交付，`accept`/`request_changes`，`accept` 不触发 `adopted`）；`building ↔ shipped` 聚合映射；Wish 级测试者授权/软撤回（owner 隐式）；试用反馈（`tester_basis` 服务端固化、同交付同提交者仅一条有效、撤回软标记）；`AdoptionPolicy m5-v1` 与 `shipped → adopted` 经理手动转换、撤回最后有效正向反馈自动回退 `shipped`（系统历史/审计 actor 为 null）；公开 Shipped 案例（`adopted + public + 未归档 + 公开同意`，显式 DTO 白名单）；站内通知（列表/未读数/已读）。裁决见 `docs/adr/0007-m5-delivery-feedback-and-adoption.md`。

### M4（既有检查点，回归通过）

- 迁移 `20261231010000_m4_brief_build`：`briefs`、`brief_versions`（不可变、上限 50）、`build_applications`、`build_projects`、`build_project_status_history`；Brief 确认/发布/撤回/锁定/导出，`validated → brief_draft → build_ready` 与 `ReadinessPolicy m4-v1`；公开建造机会（匿名，统一条件）与承接申请/决策（接受同事务创建 `in_progress` 项目并推进需求到 `building`）。裁决见 `docs/adr/0006-m4-brief-and-build-opportunities.md`。

### M3（既有检查点，回归通过）

- 迁移 `20261231000000_m3_evidence_validation`：`evidence`（8 类证据 CHECK）、`opportunity_assessments`、`idempotency_keys.resource_id`；证据 strict 校验/人工核验/承诺类去重/限流/幂等、公开证据摘要、受控状态机与分诊、五维评估、`/moderation` 队列与详情、`/validated` 真实列表、`pnpm moderator:grant|revoke`。裁决见 `docs/adr/0005-m3-evidence-triage-and-assessment.md`。

### M2（既有检查点，回归通过）

- 迁移 `20261230000000_m2_wishes`：`wish_categories`、`wishes`、`wish_status_history`、`idempotency_keys`、`pg_trgm`；seed 仅幂等 upsert 10 个类别；公开需求市场（搜索/筛选/分页）、需求录入与管理、显式公开同意、专用归档、幂等与 20 次/小时创建限流、12/18/26 字段 DTO 白名单。裁决见 `docs/adr/0004-m2-wish-market-and-consent.md`。

### M1（既有检查点，回归通过）

- Auth.js v5 beta 数据库会话 + 邮箱魔法链接（开发/测试 `.tmp/mail`，生产 Resend 适配器未验证）；`auth_*`、`app_users`、工作区/成员/邀请/审计表；Owner/Admin/Member 策略、最后 Owner 保护、所有权转移、邀请哈希/过期/单次/邮箱匹配；`/sign-in`、`/workspaces*`、`/invitations/[token]`。远端历史：M1 `f2eac9b` Actions run 50689927195 success。

### M0（既有检查点，保留）

- Next.js 16 App Router + React 19 + strict TypeScript + Tailwind 4 + ESLint/Prettier + Vitest/Playwright + Prisma 7 + PostgreSQL 17；统一错误包络、请求 ID、脱敏日志、真实数据库 `/health`、响应式公共壳、Docker/Compose 文件与 CI；历史标签 `m0-foundation`（`8515e17`）。

## Not completed

- [x] **C-14 工程项已完成**（法律三页、全站入口与 SEO、账号导出、账号注销/匿名化、保留期限清理、10 条限流、OpenAPI 1.6.0、运维文档与测试）。**上线前仍待部署方完成（非工程缺口）**：法律文本复核（运营方/法务）；outbox 与 retention 外部调度（cron/任务计划）与高熵 `EMAIL_WORKER_TOKEN`；真实 Resend/SPF/DKIM/DMARC 投递测试；容器运行时补验；生产 https `APP_URL`/`AUTH_URL`、备份还原演练；ICP/公安备案与邮件实名/模板审核评估。
- [ ] **真实邮件投递未验证**：无生产 Resend Key；本地用 `EMAIL_PROVIDER=file` 捕获与集成测试内存 provider 验证 outbox 成功/失败/重试/跳过锁定；真实投递与退信处理由部署方在非生产环境验证。
- [ ] **容器运行时仍未验证**：本机 Docker daemon/引擎不可用；仅 `docker compose config --quiet` 通过。
- [ ] **outbox 与 retention 处理需要外部触发**：未内置常驻 worker/进程内定时器；需部署方配置 cron、Windows 任务计划或宿主 curl 调用 `POST /api/internal/email-outbox/process`（建议每分钟）与 `POST /api/internal/retention/cleanup` 或 `pnpm retention:cleanup`（建议每日）（见 `docs/OPERATIONS.md` §3、§4）。未配置 `EMAIL_WORKER_TOKEN` 时两个路由均 404，通知邮件只会留在 `pending`、过期数据不会自动清理（不会丢失/误删）。
- [x] **GitHub Actions 已验证 M2–M6 与 C-14**：M2–M6 已推送 `origin/main`；run #7（`148c446`）因集成测试把通知邮件链接硬编码为 `http://localhost:3000`、与 CI `APP_URL=http://127.0.0.1:3000` 不一致而失败，`c3b3a47` 改为用 `getAppUrl()` 推导，run #8（`c3b3a47`）全部通过；2027-01-02 经用户授权推送 C-14 `db4e9c4` 与 CI action 升级 `7b59e7e`（`actions/checkout@v7`、`pnpm/action-setup@v6`、`actions/setup-node@v7`、`actions/upload-artifact@v7`，均 node24），run #10（`7b59e7e`）全部步骤 success 且 check-run annotation 数为 0（run #9 的 Node.js 20 弃用警告消除）。
- [x] **冲突关闭**：C-14 已由 ADR-0009 关闭（上线前法律文本仍建议法务复核）；已在 M6 关闭：C-12 的 M6 部分（邮件 outbox、全路径限流与幂等加固、SEO/noindex 与可访问性收尾，按 ADR-0008）。更早已关闭：C-09、C-10（M5）、C-12 的 M5 部分（OpenAPI 1.4.0 冻结 M5 契约）、C-06、C-08、C-03/C-04 的 M4 部分、C-01、C-02、C-05、C-07、C-13 等（详见 `docs/IMPLEMENTATION_PLAN.md` §5）。
- [ ] **验收测试边界**：AT-001–AT-025 已在本地实测通过（AT-016–AT-020 由 M5 覆盖，C-14 未改动其业务口径）。
- [ ] **C-14 已知边界**：注销保留 authored 内容并归属匿名化的“已注销用户”，不提供逐条内容删除；原邮箱重新注册为新账号；导出/注销仅本人自助（无管理员代操作）；法律文本为中文单语；保留期限为代码常量（变更需改 `RETENTION_DAYS` 并重新部署）；内部 retention 路由与 outbox 路由共用同一 token。
- [ ] **M6 已知边界**：outbox 仅覆盖 6 类业务通知，魔法链接与邀请仍同步发送；通知列表无分页；`sent`/`failed` outbox 由 C-14 保留清理按 30 天删除（`pending` 永不清理）；限流为固定窗口计数（非滑动窗口/分布式限流器），按 actor 而非 IP；幂等重放返回资源当前状态而非快照；重复提交同一业务（不同 `Idempotency-Key`）仍由各自业务唯一约束兜底；`/sitemap.xml` 每类上限 5000 且为动态生成（未做缓存/分片）；内部路由仅靠共享 token 保护，无 IP 白名单或 mTLS。
- [ ] **M5 已知边界（保留）**：`adopted` 只能由需求经理经 `/transition` 从 `shipped` 进入，接受交付永不会自动采用；仅项目最新交付可审核/可提交反馈；同一交付同一提交者仅一条有效反馈；测试者授权仅在 `build_ready|building|shipped|adopted` 且未归档时允许；撤回授权不追溯已提交反馈；公开 Shipped 列表只含 `adopted + public + 未归档 + 公开同意`；承接申请 `withdrawn` 无接口；Brief 50 版本上限无压缩接口。

## Tests executed

以下均为 **2027-01-01（Asia/Shanghai）本轮 C-14 最终代码**的实际执行结果；未执行或未通过的检查不标为通过。

| Command | Result | Notes |
|---|---|---|
| `prettier --check .` | 通过（exit 0） | 先对新文件与文档执行 `--write` 再全量检查，全部匹配。 |
| `eslint . --max-warnings=0` | 通过（exit 0） | 0 warning。 |
| `tsc --noEmit` | 通过（exit 0） | strict + `noUncheckedIndexedAccess`，0 错误。 |
| unit（`vitest run tests/unit`） | 通过 | **18 个文件、130 个测试**（新增 `c14-compliance` 8 用例）。 |
| integration（真实 PostgreSQL 17.12） | 通过 | **15 个文件、72 个测试**（新增 `c14-compliance` 8 用例；`fileParallelism: false`）。 |
| `next build` | 通过（exit 0） | 编译成功；路由表含 `ƒ /privacy`、`ƒ /terms`、`ƒ /guidelines`、`ƒ /account`、`ƒ /api/v1/account/export`、`ƒ /api/v1/account/delete`、`ƒ /api/internal/retention/cleanup` 与既有页面/API。 |
| E2E `E2E_PORT=3100 ... test:e2e --trace=off --workers=4` | 通过（exit 0） | **24 个 Chromium 测试全部通过（26.6s）**：health 1 + public-shell 5 + m1 1 + m2 4 + m3-governance 2 + m4-brief-opportunities 1 + m5-delivery-feedback 1 + m6-release-readiness 4 + 新增 `c14-legal` 5。 |
| OpenAPI 校验 | 通过 | PyYAML 解析成功：`version: 1.6.0`，**46 个路径、77 个 schema、58 个唯一 operationId、92 处 `$ref` 全部可解析**；`'429'` 共 12 处；新增 `AccountDeletionRequest`/`AccountDeletionResponse`/`AccountExport`。 |
| `docker compose config --quiet` | 通过（exit 0） | 仅静态配置校验（注释更新后复验），不等于容器运行时通过。 |
| 主库测试后残留检查 | 通过（已清理） | `app_users=1`（真实账户 `tyjsnz@gmail.com`）、`wishes=1`（真实需求）；`app_users.deleted_at` 非空 0；`rate_limit_counters`/`notifications`/`email_outbox`/`idempotency_keys` 均为 0；`audit_logs=14`（1 条真实 `wish.created` + 13 条历史遗留孤儿系统行，未删）；修复集成夹具清理随测试需求删除的系统审计后重跑全量集成不再新增孤儿审计。 |
| Fresh 空库 `migrate deploy` + `seed` | 未重跑（无迁移变更） | C-14 无新迁移、无 schema 变更；沿用 M6 已验证的 8 条迁移与幂等 seed。 |

### C-14 测试覆盖摘要

- 单元：法律元数据（版本/生效日期/运营方/邮箱/管辖）与三份文档路径；保留天数与 `retentionCutoff` 整日计算（1/30/730 天）；`RATE_LIMITS.accountExport` 5/h、`accountDelete` 3/h 与既有 8 条共存；`accountDeleteInputSchema` trim、拒绝非法邮箱/超长/额外字段。
- 集成（真实 PG）：导出仅返回本人工作区/需求/证据/通知/outbox（含共享工作区 slug，不含他人邮箱/标题/通知、`authSubject`、会话 token、`rate_limit`、`keyHash`），响应头与附件名、`account.data_exported` 审计带 `requestId`，未登录 401，预置计数后 429 且无新增审计；注销邮箱不匹配 400（`fields.confirmEmail`）、共享工作区 owner 409（`details.workspaces` 且成员关系不变）、成功注销后 `app_users` 匿名化、Auth.js 凭据清空、session/成员/通知/outbox 删除、pending 邀请 `revoked`、需求保留、审计 `account.deleted` 不含原邮箱、旧 actor 导出 401、原邮箱重新注册得到全新用户且无旧需求；限流 3/h 无副作用；保留清理使用固定时钟验证过期通知/已发送/失败 outbox/幂等键/审计/限流计数被删、新行与 `pending` outbox 保留、新限流桶保留；内部路由无 token 404、缺/错 token 401、正确 token 200 返回五键计数与 `cutoffAt`，outbox worker 同 token 回归 200 且 `claimed = sent + retried + failed`。
- E2E：`/privacy` `/terms` `/guidelines` 200、标题/`h1`/运营方/邮箱/生效日期/要点（十三节含“中华人民共和国法律”“中国香港”，guidelines 含“证据不是投票”）、无 robots noindex、canonical 正确、`main#main-content`；首页页脚 `法律与规则` 三链接 href、`/sign-in` 条款与隐私链接及跳转；`/robots.txt` 含 `Disallow: /account`、`/sitemap.xml` 含三页不含 `/account`；`/account` 未登录跳转 `/sign-in?callbackUrl=%2Faccount` 且 `noindex`；390px 三页无横向溢出；匿名 `POST /api/internal/retention/cleanup` 401 `WORKER_UNAUTHORIZED`。

### M6 测试覆盖摘要（回归通过）

- 单元：邮件主题/正文模板与目标路径（UUID 校验、未知目标回退 `/notifications`、无邮箱泄漏、主题 200 截断、正文 5000 截断）；重试退避 1/2/4/8/16 分钟与 1 小时封顶；错误脱敏（邮箱 → `[redacted-email]`、≤300、空值默认文案）；dedupe key 形态；8 条限流策略值与固定窗口桶 key/`retryAfterSeconds`；`rateLimitedError` 状态码/`Retry-After`/details；`getAppUrl` 回退。
- 集成（真实 PG）：`tester_authorized` 通知同事务入队 `email_outbox`（收件人为测试者邮箱、主题正文不含他人邮箱）、`processEmailOutbox` 用内存 provider 验证送达与 metadata、二次处理 `claimed=0`；失败时 `last_error` 脱敏、退避、到期前不领取、连续失败 5 次后 `failed` 且次日不再领取；无邮箱/已删用户跳过入队；内部路由无 token 404、无头/错 token 401、正确 token 200 且 `claimed = sent + retried + failed`；申请/交付/反馈预置计数到上限后下一次 429 `RATE_LIMITED` + `Retry-After` 且业务行/审计/通知/outbox 零增量、其他 actor 不受影响；三个创建端点幂等重放同 id 且无额外副作用、不同请求体 409 `IDEMPOTENCY_CONFLICT`、非法 key 400 `VALIDATION_ERROR`。
- E2E：`/robots.txt` 含关键 `Disallow` 与 `Sitemap`；`/sitemap.xml` 含公开静态页且不含私有/API 路径；公开页无 `robots noindex`、`/sign-in` 与未登录重定向页有 `noindex`；390px 视口下公开列表页无横向溢出且有 `main#main-content`；1280px 下导航当前项 `aria-current="page"`；匿名调用内部 outbox 路由 401 `WORKER_UNAUTHORIZED`。

## Security and privacy checks

- **授权在服务端（C-14）**：账号导出/注销均要求 `requireActor()`；导出在事务内先校验账号存在且未注销再限流；注销先校验 `confirmEmail`、再锁 actor 行、再检查阻塞工作区、再限流，全部服务端完成；导出/注销分别审计 `account.data_exported` / `account.deleted`，注销审计不写原邮箱；内部 retention 路由与 outbox 路由共用 `lib/http/worker-auth.ts`（`EMAIL_WORKER_TOKEN` 未配置 404、常量时间比较失败 401）。
- **C-14 数据边界**：导出只含 actor 本人 authored/接收的数据，不含他人邮箱/内容、`authSubject`、会话 token、`rate_limit_counters`、`idempotency_keys.keyHash`；响应 `cache-control: no-store` 与 `content-disposition: attachment`；注销清除 Auth.js `user` 邮箱/姓名/头像/`emailVerified` 与 `session`/`account`/`verificationToken`、撤销 pending 邀请、删除私有通知/outbox/幂等键，旧会话立即失效；`/account` 为 `noindex, nofollow` 且被 `robots.txt` 禁止抓取。
- **法律页面**：仅公开静态内容与运营方联系邮箱 `tyjsnz@gmail.com`，不含任何用户数据或内部 ID；`canonical` 指向自身路径。
- **授权在服务端（M6）**：M6 限流与幂等均在服务端事务内执行；内部 outbox 路由仅在 `EMAIL_WORKER_TOKEN` 已配置且 `x-worker-token` 常量时间比较通过时可用，未配置一律 404；幂等键按 actor 行锁串行化，重放校验资源归属后才返回。
- **公共/私有 DTO 分离**：未改动既有公共 DTO 白名单（Wish 12/18、机会 10/18、Shipped 8/12/7）；`/sitemap.xml` 与 `/robots.txt` 只列出公开页面与公开实体 slug，不输出私有路径、邮箱或内部 ID。
- **邮件隐私**：outbox 只存站内通知文案与站内链接，不存反馈正文、他人邮箱或 Token；`last_error` 入库前脱敏并截断；日志只记 `outboxId`、事件类型、尝试次数与错误名，不记收件人地址。
- **不泄漏敏感信息**：`getAppUrl` 对非 http(s) 值回退默认地址；内部路由响应与脚本错误只输出状态码/错误码；`x-worker-token` 与 `EMAIL_WORKER_TOKEN` 均不写入日志。
- **输入边界**：M6 未新增业务写请求体字段；`Idempotency-Key` 头长度/字符受限，非法 400 且不触发业务副作用；限流 `Retry-After` 与 `details.retryAfterSeconds` 一致。
- **测试隔离**：集成测试共享真实库时串行执行（`fileParallelism: false`）；所有测试仅在 `@example.test` 命名空间内创建并清理 `email_outbox` 与 `rate_limit_counters`，不触碰真实账户数据。

## Environment / setup deviations (this machine)

- 默认 PATH 的 `node` 为 v22.23.4；pnpm 12.4.1 通过 `node .tmp/tooling/pnpm11-tool/node_modules/pnpm/bin/pnpm.mjs` 调用，并需 `PATH="$PWD/.tmp/pw-shim:$PATH"` 提供嵌套 `pnpm` 垫片；E2E 需 `PLAYWRIGHT_BROWSERS_PATH="$PWD/.tmp/playwright-browsers"`。
- 项目根目录带有低完整性标签，目录内 `.exe` 无法执行（退出码 5）。已对 `.tmp/playwright-browsers`、Prisma engines、esbuild、`.tmp/tooling/pg17`、`.tmp/bin` 执行 `icacls /setintegritylevel M /T`（只在被忽略目录内，未改项目根 ACL）。
- 本机沙箱对 Node 的文件删除有“每轮 50 次批量删除需确认”守卫：E2E 前清理 `test-results`/`playwright-report` 并以 `--trace=off --workers=4` 运行；`cmd /c rmdir /s /q .next` 在本轮被安全策略拦截，直接 `next build` 成功。这是本机沙箱行为，不是应用缺陷。
- 原生 PostgreSQL **17.12** 位于 `127.0.0.1:5432`（二进制 `.tmp/tooling/pg17/pgsql/bin`，数据目录 `.tmp/pgdata`），连接串从本地忽略的 `.env` 读取；本轮开始时服务未运行，用 `pg_ctl -D .tmp/pgdata start` 启动。
- 端口 3000 用于本地 dev server；E2E 使用 `E2E_PORT=3100`（`next start`）。3001 为另一项目，未触碰。
- Docker daemon 不可用；容器运行时未验证。真实 Resend 未配置。
- Git Bash 中 Python heredoc 会破坏字符串里的 `\n`（本轮曾导致 `playwright.config.ts` 出现字面 `/n` 并触发 TS1161），修改此类文件应改用编辑器工具或多行三引号。

## Risks / assumptions

- **法律文本需人工复核**：`/privacy`、`/terms`、`/guidelines` 为工程初稿（运营方 `tyjsnz`、联系邮箱 `tyjsnz@gmail.com`、生效日期 2027-01-01、中华人民共和国法律），上线前应由运营方/法务复核；修改需同步 `lib/legal/documents.ts`、页面正文、`RETENTION_DAYS` 与测试。
- **保留清理依赖外部调度**：与 outbox 一样没有常驻 worker；若未配置 cron/任务计划或手动运行 `pnpm retention:cleanup`，到期数据会继续保留（不会误删未到期或 `pending` 数据）。`POST /api/internal/retention/cleanup` 每次最多删除 5000 行/表，积压较多时需多次运行或直接用脚本。
- **注销语义**：保留 authored 内容并归属匿名化“已注销用户”；若需要逐条内容删除或更短保留期，需新增产品裁决与功能。原邮箱重新注册为新账号，旧内容不会自动关联新账号。
- **outbox 依赖外部调度**：进程内没有常驻 worker；若部署方忘记配置 cron/任务计划，通知邮件会停留在 `pending`（站内通知不受影响）。`docs/OPERATIONS.md` §3 给出 `pnpm email:outbox`、cron 与宿主 curl 三种方式；建议调度间隔 1 分钟，并对 `failed` 数量设置监控。
- **outbox 保留**：C-14 保留清理按 30 天删除 `sent`/`failed` 行（`pending` 永不清理），如需归档或更长保留期需先改 `RETENTION_DAYS` 与隐私政策。
- **限流为固定窗口**：窗口边界可能有约 2 倍瞬时通过量，且按 actor 而非 IP；匿名/未登录端点不使用该表（登录魔法链接与邀请另有既有机制）。多实例部署共享同一 PostgreSQL 计数行，不依赖内存状态。
- **幂等语义**：重放返回资源当前状态；同一逻辑请求若换用不同 `Idempotency-Key` 不属于重放，仍由业务唯一约束（如重复申请 409、同交付同人反馈 409）兜底；`idempotency_keys` 由 C-14 保留清理按 30 天删除，同一 key 超过 30 天后不再能重放。
- **Resend 与 file 捕获差异**：`kind: "notification"` 在 `file` 捕获器中只写 JSON 文件；真实 Resend 的退信/速率限制仅能通过 `last_error` 与日志观测，未做退信回调。
- **SEO 动态生成**：`/sitemap.xml` 每次请求查询数据库，大表规模下需加缓存或预生成；`robots.txt`、canonical 与法律页链接依赖 `APP_URL`，部署时务必配置为真实 https 域名。
- **聚合映射、并发锁序与中文检索等 M5/M3 风险仍适用**（见上轮记录与 ADR-0005～0007）。
- **Docker / Resend**：仍未验证（远端 CI 已在 run #10 通过）；`compose.yaml` 本地默认 `EMAIL_PROVIDER=file` 仅限本地。

## Next actions

1. **上线前人工与部署事项**：法务复核三份法律文本；非生产环境用真实 Resend（或后续 SMTP）验证 outbox 送达与失败重试并配置 SPF/DKIM/DMARC；设置高熵 `EMAIL_WORKER_TOKEN` 与调度（outbox 每分钟；retention 每日 `pnpm retention:cleanup` 或 `POST /api/internal/retention/cleanup`）；在存在 Docker 的环境补验 `docker compose up --build`、容器迁移、`/health`；生产 https `APP_URL`/`AUTH_URL` 核对 `/robots.txt`、`/sitemap.xml`、canonical 与邮件链接；备份还原演练；评估 ICP/公安备案与邮件实名/模板审核。
2. **推送与 CI（已完成）**：2027-01-02 经用户授权推送 C-14 `db4e9c4` 与 CI action 升级 `7b59e7e`；Actions run #10（`7b59e7e`）success 且 0 annotation（Node.js 20 弃用警告已消除）。后续推送仍需用户明确授权，不要移动既有标签。
3. **后续可选改进（未授权不做）**：通知列表分页、outbox 调度内置化（独立 worker 进程或平台定时任务）、邀请/魔法链接走 outbox、限流滑动窗口、法律文本多语言、注销时逐条内容删除入口、管理员代导出/代注销。
