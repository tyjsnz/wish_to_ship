# ADR-0008: M6 发布前加固（邮件 outbox、限流/幂等、SEO 与运维文档）

- 状态：已接受（2027-01-01）
- 授权依据：用户提问 “M6 是邮件通知部分吗？是我要怎么搭建一个邮件服务吗？先讨论一下再开发”，在了解 M6 范围与发信通道选项后回复 “按你说的来”，确认：
  - 发信通道选 **A**：先完成 outbox 代码与本地捕获（`EMAIL_PROVIDER=file`）验证，真实 Resend/SMTP 投递留作部署后验证项；
  - M6 范围选 **B**：技术加固（限流/幂等、邮件 outbox、契约与安全回归）+ SEO/noindex/移动端可访问性 + 备份恢复与自部署文档；**不包含 C-14 合规**（隐私政策、服务条款、数据导出/删除接口与保留期限）。
- 上位约束：`docs/PRD.md`（§4.6/§4.7、LOOP-001、§12.4、§12.5）、`docs/IMPLEMENTATION_PLAN.md` §6 依赖矩阵、`docs/AGENT_TASKS.md` M6、`docs/ACCEPTANCE_TESTS.md`、ADR-0001、ADR-0003–0007。

## 1. 范围

### 1.1 邮件 outbox（仅业务通知）

- 业务通知邮件（站内通知的六个事件：`delivery_submitted`、`delivery_accepted`、`delivery_changes_requested`、`feedback_submitted`、`wish_adopted`、`tester_authorized`）在**同一数据库事务**内写入 `email_outbox`；请求不等待第三方邮件服务。
- **不发 outbox 的邮件**：登录魔法链接（Auth.js）与工作区邀请保持现有同步发送（点击即时有效，改动会破坏 M1 行为）。
- 表 `email_outbox`：`id`、`event_type`、`recipient_user_id`（FK `app_users` ON DELETE CASCADE）、`recipient_email`（入队时快照）、`subject`、`body_text`、`status ∈ pending|sent|failed`、`attempts`、`max_attempts`（默认 5）、`next_attempt_at`、`last_error`（脱敏/截断 ≤300 字符）、`dedupe_key`（唯一，`notification:<notificationId>`，保证同一条站内通知不重复入队）、`sent_at`、`created_at`、`updated_at`。索引 `(status, next_attempt_at)`。
- 邮件内容只由固定模板生成：主题 `[Wish to Ship] <站内通知标题>`，正文为站内通知的固定文案 + `APP_URL` 下的站内跳转链接（`/wishes/edit/{id}`、`/feedback/{id}`、`/builds/{id}` 或 `/notifications`）。**不包含**反馈正文、交付说明正文、他人邮箱、Token 或对象存储链接。
- 处理：`processEmailOutbox({ provider?, limit?, now? })` 在事务内用 `FOR UPDATE SKIP LOCKED` 领取到期的 `pending` 行（默认 20 条/批），逐条调用 `EmailProvider.send({ kind: "notification", ... })`；成功置 `sent` 并写 `sent_at`；失败则 `attempts+1`、记录脱敏后的 `last_error`，未达 `max_attempts` 时按指数退避 `1m, 2m, 4m, 8m, 16m`（上限 1 小时）重排 `next_attempt_at`，达到上限置 `failed`（不再自动重试，需人工处理或重新入队）。
- 触发方式：受保护内部路由 `POST /api/internal/email-outbox/process`（请求头 `x-worker-token` 与 `EMAIL_WORKER_TOKEN` 常量时间比较；未配置 token 时路由返回 404，token 不匹配 401）；`scripts/process-email-outbox.mjs`（`pnpm email:outbox`）调用该路由。路由非 `/api/v1`，不进入公共 OpenAPI v1 契约，只在运维文档说明。
- 入队时若收件人无邮箱或邮箱为空则跳过该邮件（事务不失败）；若站内通知写入成功但 outbox 写入失败，整个事务回滚（不出现无邮件记录的通知静默丢信）。
- 幂等与重试安全：同一 `dedupe_key` 唯一；`sent` 行永不再次发送。
- 真实投递（Resend 或后续 SMTP）不在本次代码验收内：提供本地捕获端到端验证 + 集成测试用内存 provider 验证成功/失败/重试/退化/跳过锁定；生产投递验收与真实凭据由部署方完成（记录在状态文档）。

### 1.2 限流加固

- 新表 `rate_limit_counters (bucket_key TEXT, window_start TIMESTAMPTZ, count INT, updated_at TIMESTAMPTZ, PRIMARY KEY (bucket_key, window_start))`，固定窗口计数，`INSERT ... ON CONFLICT ... DO UPDATE ... RETURNING count` 原子自增。
- 通用错误：HTTP 429，`code: "RATE_LIMITED"`，`details.retryAfterSeconds`，响应头 `Retry-After`（秒）；与其他错误包络一致。
- 策略（按已认证 actor 计数；超限不产生任何业务写入/审计/通知/outbox）：

| 策略名 | 端点/动作 | 限制 |
| --- | --- | --- |
| `application.create` | `POST /api/v1/briefs/{briefId}/applications` | 10 次/小时 |
| `delivery.create` | `POST /api/v1/build-projects/{projectId}/deliveries` | 10 次/小时 |
| `feedback.create` | `POST /api/v1/deliveries/{deliveryId}/feedback` | 20 次/小时 |
| `build_update.create` | `POST /api/v1/build-projects/{projectId}/updates` | 120 次/小时 |
| `tester.authorize` | `POST /api/v1/wishes/{wishId}/testers` | 60 次/小时 |
| `delivery.review` | `POST /api/v1/deliveries/{deliveryId}/review` | 120 次/小时 |
| `wish.transition` | `POST /api/v1/wishes/{wishId}/transition` | 120 次/小时 |
| `workspace.invite` | `POST /api/v1/workspaces/{slug}/invitations` | 30 次/小时 |

- 现有 `wish.create`（20/小时，按已创建 wish 计数）与 `evidence.create`（60/小时，按 evidence 计数）**保持现状**，不迁移到新表，避免改动已验收语义。
- 旧计数行由 worker 顺带清理（`window_start < now() - 1 day`）。

### 1.3 幂等加固

- 现有 `wish.create` 与 `evidence.create` 的 `Idempotency-Key` 行为不变。
- 新增可选 `Idempotency-Key`（1–128 非空白字符；无效 400 `VALIDATION_ERROR`，字段 `Idempotency-Key`）：
  - `POST /api/v1/briefs/{briefId}/applications`（scope `application.create`，资源 `build_application`，`wishId` 取 Brief 的 Wish）
  - `POST /api/v1/build-projects/{projectId}/deliveries`（scope `delivery.create`，资源 `delivery`）
  - `POST /api/v1/deliveries/{deliveryId}/feedback`（scope `feedback.create`，资源 `adoption_feedback`）
- 重放语义：同一 actor + scope + key + 相同规范化请求体（含路径资源 id）→ 返回第一次创建的资源（同 201 响应体形状），**不重复**创建资源、写审计、写通知/outbox 或消耗限流配额；同一 key 不同请求体 → 409 `IDEMPOTENCY_CONFLICT`。复用 `idempotency_keys`（`resource_id` 已有），事务内先锁 actor 行串行化同 actor 的创建；重放时仍按当前最新权限/可见性重新读取资源（不可见或已删除按对应 404/403 处理，不泄露）。
- 幂等重放不保证返回“历史快照”：返回资源的当前状态（例如申请后续被经理拒绝，重放会返回已拒绝的申请）。

### 1.4 SEO / noindex 与可访问性收尾

- 新增 `app/robots.ts`（`force-dynamic`）：允许公开页面，禁止抓取 `/api/`、`/workspaces`、`/notifications`、`/moderation`、`/builds`、`/feedback`、`/submit`、`/sign-in`、`/invitations`、`/wishes/edit/`；声明 sitemap 地址；不硬编码域名，读取 `process.env.APP_URL`（未设置时回退 `http://localhost:3000`，仅开发用），避免无环境变量构建失败。
- 新增 `app/sitemap.ts`（`force-dynamic`）：仅列公开静态页（`/`、`/discover`、`/validated`、`/build-opportunities`、`/shipped`）与公开内容——公开未归档 Wish 详情 `/wishes/{slug}`、公开建造机会详情 `/build-opportunities/{briefId}`（`brief published + public + 当前版本已确认` 且 Wish 公开未归档）、公开 Shipped 案例 `/shipped/{slug}`（`adopted + public + 未归档 + 有公开同意`）。**不包含**私有工作区、私有 Wish、私有交付、通知、Brief 草稿或任何用户邮箱；每类最多 5000 条。
- 公开页面 metadata 补齐：`app/layout.tsx` 增加 `metadataBase`（`APP_URL`，缺省 `http://localhost:3000`）、默认 `openGraph`（type website、站点名、描述）与 `twitter`（summary）；公开列表/详情页补充 canonical（使用 `process.env.APP_URL` 回退缺省值，页面均为 `force-dynamic`）。私有页面继续输出 `robots: { index: false, follow: false }`（复核全部私有页，包括 `/sign-in/check-email`、工作区、通知、管理、构建、反馈、提交与编辑页）。
- 可访问性/移动端：复核导航 `aria-current`、表单 label/`aria-describedby`/错误提示 `role="alert"`、只读图标按钮 `aria-label`、颜色对比与 390px 窄屏不横向溢出；修复发现的问题，并新增移动端 E2E 冒烟（首页/发现页导航与跳过链接可聚焦、公开页无横向溢出、私有页 noindex、`robots.txt`/`sitemap.xml` 可访问且 sitemap 不含私有路径）。

### 1.5 运维与自部署文档

- 新增 `docs/OPERATIONS.md`：
  - 备份与恢复：`pg_dump -Fc` 定期备份、恢复演练步骤、迁移前备份；Prisma 迁移只前进，失败通过“修复迁移/恢复备份”处理，不手改 `_prisma_migrations`；`db/schema.sql` 只是参考。
  - 邮件 outbox：worker 触发（cron/计划任务示例与 `pnpm email:outbox`）、监控指标（pending/failed 积压）、失败重试与人工重排 SQL、保留与清理（`sent` 行 30 天、`rate_limit_counters` 1 天）。
  - 自部署：Docker Compose 与原生 Node 两种路径、必需/可选环境变量、反向代理 HTTPS 与 `AUTH_URL`/`APP_URL`、健康检查 `/health`、日志为 JSON（`requestId`、脱敏）、进程守护、升级与回滚步骤、真实邮件/对象存储/AI 的后续接入位。
  - 上线前待办（C-14 合规不在本次范围，明确列为上线阻断项）。
- `.env.example`、`ops/.env.example`、`compose.yaml` 增加可选 `EMAIL_WORKER_TOKEN`；README 更新运行与 worker 说明。

### 1.6 明确非目标

- C-14：隐私政策、服务条款、数据导出/删除端点与保留期限、真实法务审查。
- 真实 Resend/SMTP 生产投递验收与生产密钥；Docker 容器运行时验证；`git push` 与远端 CI。
- 支付/托管、AI（P1）、公开开发者信用分、邀请/登录邮件改走 outbox、通知分页/归档（仅保留现有最多 100 条）。
- 新业务状态、M0–M5 已确认口径的任何修改。

## 2. 数据与迁移

- 新迁移 `20270101000000_m6_outbox_rate_limit`：
  - `CREATE TABLE email_outbox (...)`，FK `recipient_user_id → app_users(id) ON DELETE CASCADE`，CHECK：`status IN ('pending','sent','failed')`、`attempts >= 0`、`max_attempts > 0`、`attempts <= max_attempts`、`char_length(subject) BETWEEN 1 AND 200`、`char_length(recipient_email) >= 3`；`UNIQUE (dedupe_key)`；索引 `(status, next_attempt_at)`、`(recipient_user_id)`。
  - `CREATE TABLE rate_limit_counters (...)`，PK `(bucket_key, window_start)`，CHECK `count >= 0`、`char_length(bucket_key) BETWEEN 1 AND 200`；索引 `(window_start)`。
- Prisma：新增 `EmailOutbox` 模型与 `AppUser.emailOutbox` 反向关系；`rate_limit_counters` 用原生 SQL 访问（不建 Prisma 模型，避免无必要的客户端模型）。
- `lib/generated/prisma` 重新生成；`db/schema.sql` 同步。

## 3. 模块与文件计划

- 配置：`lib/config/env.ts`（可选 `EMAIL_WORKER_TOKEN` 最少 16 字符）；`.env.example`、`ops/.env.example`、`compose.yaml`、`scripts/process-email-outbox.mjs`、`package.json`（`email:outbox`）。
- 邮件 outbox：
  - `modules/notification/constants.ts`（事件文案/重试常量/跳转路径映射）
  - `modules/notification/email-template.ts`（纯函数，构建主题/正文/链接）
  - `modules/notification/outbox-service.ts`（`buildOutboxDedupeKey`、`enqueueNotificationEmails`、`processEmailOutbox`、`sanitizeOutboxError`）
  - `modules/notification/service.ts`：`createNotifications` 改为逐条创建通知并同事务入队（查询收件人邮箱；`dedupe_key = notification:<id>`）
  - `lib/providers/email/types.ts`：`EmailKind` 增加 `"notification"`
  - `app/api/internal/email-outbox/process/route.ts`
- 限流/幂等：
  - `lib/http/rate-limit.ts`（策略表、`enforceRateLimit`、`rateLimited`）
  - `modules/build/application/application-service.ts`、`delivery-service.ts`、`modules/feedback/application/feedback-service.ts`、`tester-service.ts`、`modules/wish/application/wish-transition-service.ts`、`modules/workspace/application/invitation-service.ts`：接入限流；前三个创建端点接入 `Idempotency-Key`
  - 对应 route handler 读取并传递 `Idempotency-Key` 头
- SEO：`app/robots.ts`、`app/sitemap.ts`、`app/layout.tsx`、公开页 canonical（首页/发现/已验证/机会列表与详情/已交付列表与详情/公开需求详情）
- 文档：`docs/OPERATIONS.md`、`docs/IMPLEMENTATION_STATUS.md`、`HANDOFF.md`、`AGENTS.md`、`README.md`、`docs/IMPLEMENTATION_PLAN.md`、`CHANGES.log`、`api/openapi.yaml`（1.5.0：说明限流/幂等覆盖与 M6 完成；不加入内部 worker 路由）、`db/schema.sql`

## 4. 测试计划

- 单元：
  - 邮件模板（标题/正文截断、跳转路径映射、不含敏感字段占位）；
  - 退避计算（1m/2m/4m/8m/16m、上限 1h）、错误脱敏（移除邮箱、截断 300）、dedupe key；
  - `sanitizeOutboxError`、`parseIdempotencyKeyHeader` 现有测试保持；
  - 限流策略表常量与 `Retry-After`/`details.retryAfterSeconds` 形状（`rateLimited` 纯函数）。
- 集成（真实 PG）：
  - outbox：触发一次 `delivery_submitted`/`tester_authorized` 通知后 `email_outbox` 有对应 `pending` 行且 `recipient_email` 正确、`body_text` 不含反馈正文/其他邮箱；`processEmailOutbox` 成功发送后置 `sent`、写 `sent_at`、不重复发送；`failNext` 时 `attempts=1`、`status=pending`、`next_attempt_at` 延后、`last_error` 不含邮箱；连续失败到 `max_attempts` 置 `failed` 且不再被处理；未到期行不被领取；`limit` 批量生效；并发处理同一批只发送一次（两路 `processEmailOutbox` 并行验证 `SKIP LOCKED`）；无邮箱用户跳过 outbox；
  - 限流：对 `POST feedback`/`POST deliveries`/`POST applications` 连续请求超限返回 429 `RATE_LIMITED`、`Retry-After`、无新增资源/审计/通知，另一用户不受影响；
  - 幂等：`Idempotency-Key` 对申请/交付/反馈重放返回同一资源 id、不重复写审计/通知/outbox、不重复消耗限流；差异内容 409 `IDEMPOTENCY_CONFLICT`；不同 key 正常创建；无效 key 400；
  - 回归：现有 13 个集成测试文件全部通过；
  - 内部 worker 路由：未配置 token 404、错误 token 401、正确 token 200 并实际发送（用 file capture）；可选在集成中直接调用 route handler（不经过网络，构造 Request）验证鉴权头。
- E2E：
  - 既有 15 个用例全部通过（清理新增 `email_outbox`、`rate_limit_counters` 测试数据）；
  - 新增 `m6-release-readiness.spec.ts`：`/robots.txt` 包含 `Disallow: /api/` 与 sitemap 地址；`/sitemap.xml` 含静态公开页与 APP_URL、不含 `/workspaces`/`/notifications`/`/builds`；私有页（`/wishes`、`/notifications` 未登录跳转）与公开页 robots meta 语义；390px 窄屏公开页无横向滚动且导航可达；跳过链接可聚焦。
- 全量：`pnpm verify`、`next build`（含无 `.env` 构建验证）、`E2E_PORT=3100 pnpm test:e2e --trace=off --workers=4`、fresh 库 8 条迁移 + `seed`×2 + `db/schema.sql` 校验（可选）+ 主库残留检查。

## 5. 风险与缓解

- 事务内调用第三方邮件导致长事务：worker 是小批量（默认 20）且 `SKIP LOCKED`，生产可通过降低批量/超时缓解；文档提示 outbox 处理失败不影响业务事务。
- 固定窗口限流在窗口边界有最多 2 倍突发：MVP 可接受，以 `Retry-After` 与 `details` 明示，后续如需滑动窗口再升级策略版本。
- 幂等重放返回资源当前状态而非历史快照：已在契约中说明，不保证状态回放。
- `sitemap` 查询大表：限制每类 5000 条并只选公开谓词，依赖现有索引；上市前如数据量增大再加缓存/分页 sitemap。
- 邮件 outbox 含收件人邮箱快照：属于必要投递数据，不通过任何 API 暴露；仅 worker 与运维 SQL 可见；文档要求按保留策略清理。
- 本地 `EMAIL_PROVIDER=file` 捕获目录在 `.tmp/mail`（忽略）；生产未配置 `EMAIL_PROVIDER` 时 worker 返回 503，不静默丢失请求（记录 `last_error` 并在状态文档注明）。
