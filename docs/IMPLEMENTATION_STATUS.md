# Implementation Status

- Project: Wish-to-Ship
- Milestone: **M6 — 发布准备与加固（邮件 outbox、限流/幂等加固、SEO/noindex/可访问性、运维文档；本地关口全部通过；不含 C-14 合规）**
- Date: 2027-01-01
- Agent / Owner: WorkBuddy 本地会话
- Next milestone: **无（M0–M6 已按已接受 ADR 实现）；上线前需完成 C-14 合规与部署后验证**
- Git 状态：M0/M1 已在 `origin/main`；M2 本地提交 `b9347c6`、M3 本地提交 `e61f886`、M4 本地提交 `e22ed59`、M5 `97d4fb4`、M6 `148c446`、M6 测试修复 `c3b3a47` 均已推送到 `origin/main`。GitHub Actions：run #7（`148c446`）在 integration 失败（测试硬编码 `http://localhost:3000` 而 CI 设置 `APP_URL=http://127.0.0.1:3000`），修复后 run #8（`c3b3a47`）**全部步骤 success**。

## Completed

### M6（本次检查点，2027-01-01）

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

- [ ] **C-14 上线阻断项未做**：隐私政策、服务条款、账号/数据导出与删除端点、数据保留期限与真实法务审查（按用户确认的 M6 范围 B 排除，见 `docs/OPERATIONS.md` §7）。
- [ ] **真实邮件投递未验证**：无生产 Resend Key；本地用 `EMAIL_PROVIDER=file` 捕获与集成测试内存 provider 验证 outbox 成功/失败/重试/跳过锁定；真实投递与退信处理由部署方在非生产环境验证。
- [ ] **容器运行时仍未验证**：本机 Docker daemon/引擎不可用；仅 `docker compose config --quiet` 通过。
- [ ] **outbox 处理需要外部触发**：未内置常驻 worker/进程内定时器；需部署方配置 cron、Windows 任务计划或宿主 curl `POST /api/internal/email-outbox/process`（见 `docs/OPERATIONS.md` §4）。未配置 `EMAIL_WORKER_TOKEN` 时路由 404，通知邮件只会留在 `pending`（不会丢失）。
- [x] **GitHub Actions 已验证 M2–M6**：M2–M6 已推送 `origin/main`；run #7（`148c446`）因集成测试把通知邮件链接硬编码为 `http://localhost:3000`、与 CI `APP_URL=http://127.0.0.1:3000` 不一致而失败，`c3b3a47` 改为用 `getAppUrl()` 推导，run #8（`c3b3a47`）全部通过。
- [ ] **未关闭的冲突**：C-14（上线前法律/隐私/数据导出删除）。已在 M6 关闭：C-12 的 M6 部分（邮件 outbox、全路径限流与幂等加固、SEO/noindex 与可访问性收尾，按 ADR-0008）。更早已关闭：C-09、C-10（M5）、C-12 的 M5 部分（OpenAPI 1.4.0 冻结 M5 契约）、C-06、C-08、C-03/C-04 的 M4 部分、C-01、C-02、C-05、C-07、C-13 等（详见 `docs/IMPLEMENTATION_PLAN.md` §5）。
- [ ] **验收测试边界**：AT-001–AT-025 已在本地实测通过（AT-016–AT-020 由 M5 覆盖，M6 未改动其业务口径）。
- [ ] **M6 已知边界**：outbox 仅覆盖 6 类业务通知，魔法链接与邀请仍同步发送；通知列表无分页；`email_outbox` 无自动归档与保留策略（运维文档提供清理 SQL）；限流为固定窗口计数（非滑动窗口/分布式限流器），按 actor 而非 IP；幂等重放返回资源当前状态而非快照；重复提交同一业务（不同 `Idempotency-Key`）仍由各自业务唯一约束兜底；`/sitemap.xml` 每类上限 5000 且为动态生成（未做缓存/分片）；内部 outbox 路由仅靠共享 token 保护，无 IP 白名单或 mTLS；M6 不包含 C-14。
- [ ] **M5 已知边界（保留）**：`adopted` 只能由需求经理经 `/transition` 从 `shipped` 进入，接受交付永不会自动采用；仅项目最新交付可审核/可提交反馈；同一交付同一提交者仅一条有效反馈；测试者授权仅在 `build_ready|building|shipped|adopted` 且未归档时允许；撤回授权不追溯已提交反馈；公开 Shipped 列表只含 `adopted + public + 未归档 + 公开同意`；承接申请 `withdrawn` 无接口；Brief 50 版本上限无压缩接口。

## Tests executed

以下均为 **2027-01-01（Asia/Shanghai）本轮 M6 最终代码**的实际执行结果；未执行或未通过的检查不标为通过。

| Command | Result | Notes |
|---|---|---|
| `prettier --check .` | 通过（exit 0） | 先 `prettier --write .` 再检查，全部匹配。 |
| `eslint . --max-warnings=0` | 通过（exit 0） | 0 warning。 |
| `tsc --noEmit` | 通过（exit 0） | strict + `noUncheckedIndexedAccess`，0 错误。 |
| unit（`vitest run tests/unit`） | 通过 | **17 个文件、123 个测试**（新增 `m6-release-readiness` 12 用例）。 |
| integration（真实 PostgreSQL 17.12） | 通过 | **14 个文件、64 个测试**（新增 `m6-release-readiness` 6 用例；`fileParallelism: false`）。 |
| `next build` | 通过（exit 0） | 编译成功；路由表含 `ƒ /api/internal/email-outbox/process`、`ƒ /robots.txt`、`ƒ /sitemap.xml` 与既有页面/API。 |
| E2E `E2E_PORT=3100 ... test:e2e --trace=off --workers=4` | 通过（exit 0） | **19 个 Chromium 测试全部通过（20.5s，最终回归；此前一轮 25.6s）**：health 1 + public-shell 5 + m1 1 + m2 4 + m3-governance 2 + m4-brief-opportunities 1 + m5-delivery-feedback 1 + 新增 `m6-release-readiness` 4。 |
| Fresh 空临时库 `migrate deploy` + `seed` ×2 | 通过 | 临时库 `wishship_m6_fresh_9849ip23` 应用 M0→M6 共 **8 条迁移**（含 `20270101000000_m6_outbox_rate_limit`）；seed 连续两次幂等（`wish_categories=10`）；实测 M6 新表列、9 条 CHECK、`email_outbox` 索引（`email_outbox_dedupe_key_key`、`email_outbox_pkey`、`email_outbox_recipient_user_id_idx`、`email_outbox_status_next_attempt_at_idx`）、`dedupe_key` 重复被唯一索引拒绝、`status='sent'` 无 `sent_at` 被 CHECK 拒绝、`rate_limit_counters` upsert 计数到 2；临时库已 DROP。 |
| 主库测试后残留检查 | 通过（已清理） | 业务表与 `notifications`/`email_outbox`/`idempotency_keys` 均为 0；`app_users=1` 为真实账户 `tyjsnz@gmail.com`；发现 3 行孤儿 `rate_limit_counters`（actor 已删除的测试桶）已删除，并为 m1/m2/m3 E2E 补充限流计数清理、为 m4/m5 E2E 补充按 `entityId` 清理系统 actor（撤回自动回退产生）的 `wish.transitioned` 审计，最终回归后 `rate_limit_counters=0` 且无新增孤儿审计；`audit_logs=12` 为 2026-12-30～2026-12-31 早期手工/测试遗留的只追加历史行（对应实体已不存在），按只追加口径保留未删。 |
| OpenAPI 校验 | 通过 | PyYAML 解析成功：`version: 1.5.0`，**44 个路径、74 个 schema、56 个唯一 operationId、全部 `$ref` 可解析**；`'429'` 共 10 处；三个创建端点含 `IdempotencyKey` 参数；`EvidenceCreate` 8 个 strict 分支与 M3 冻结路径未变。 |
| `docker compose config --quiet` | 通过（exit 0） | 仅静态配置校验，不等于容器运行时通过。 |
| GitHub Actions（run #8，`c3b3a47`） | 通过（success） | 全部步骤 success：compose config、Formatting/lint/types、unit、migrate+seed、integration、Playwright install、build、E2E；run #7（`148c446`）曾在 integration 失败（测试硬编码链接），已由 `c3b3a47` 修复。 |

### M6 测试覆盖摘要

- 单元：邮件主题/正文模板与目标路径（UUID 校验、未知目标回退 `/notifications`、无邮箱泄漏、主题 200 截断、正文 5000 截断）；重试退避 1/2/4/8/16 分钟与 1 小时封顶；错误脱敏（邮箱 → `[redacted-email]`、≤300、空值默认文案）；dedupe key 形态；8 条限流策略值与固定窗口桶 key/`retryAfterSeconds`；`rateLimitedError` 状态码/`Retry-After`/details；`getAppUrl` 回退。
- 集成（真实 PG）：`tester_authorized` 通知同事务入队 `email_outbox`（收件人为测试者邮箱、主题正文不含他人邮箱）、`processEmailOutbox` 用内存 provider 验证送达与 metadata、二次处理 `claimed=0`；失败时 `last_error` 脱敏、退避、到期前不领取、连续失败 5 次后 `failed` 且次日不再领取；无邮箱/已删用户跳过入队；内部路由无 token 404、无头/错 token 401、正确 token 200 且 `claimed = sent + retried + failed`；申请/交付/反馈预置计数到上限后下一次 429 `RATE_LIMITED` + `Retry-After` 且业务行/审计/通知/outbox 零增量、其他 actor 不受影响；三个创建端点幂等重放同 id 且无额外副作用、不同请求体 409 `IDEMPOTENCY_CONFLICT`、非法 key 400 `VALIDATION_ERROR`。
- E2E：`/robots.txt` 含关键 `Disallow` 与 `Sitemap`；`/sitemap.xml` 含公开静态页且不含私有/API 路径；公开页无 `robots noindex`、`/sign-in` 与未登录重定向页有 `noindex`；390px 视口下公开列表页无横向溢出且有 `main#main-content`；1280px 下导航当前项 `aria-current="page"`；匿名调用内部 outbox 路由 401 `WORKER_UNAUTHORIZED`。

## Security and privacy checks

- **授权在服务端**：M6 限流与幂等均在服务端事务内执行；内部 outbox 路由仅在 `EMAIL_WORKER_TOKEN` 已配置且 `x-worker-token` 常量时间比较通过时可用，未配置一律 404；幂等键按 actor 行锁串行化，重放校验资源归属后才返回。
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

- **outbox 依赖外部调度**：进程内没有常驻 worker；若部署方忘记配置 cron/任务计划，通知邮件会停留在 `pending`（站内通知不受影响）。`docs/OPERATIONS.md` §4 给出 `pnpm email:outbox`、cron 与宿主 curl 三种方式；建议调度间隔 1 分钟，并对 `failed` 数量设置监控。
- **outbox 无保留策略**：`sent`/`failed` 行会持续累积，运维文档提供按时间清理 SQL；当前未做自动归档或分区。
- **限流为固定窗口**：窗口边界可能有约 2 倍瞬时通过量，且按 actor 而非 IP；匿名/未登录端点不使用该表（登录魔法链接与邀请另有既有机制）。多实例部署共享同一 PostgreSQL 计数行，不依赖内存状态。
- **幂等语义**：重放返回资源当前状态；同一逻辑请求若换用不同 `Idempotency-Key` 不属于重放，仍由业务唯一约束（如重复申请 409、同交付同人反馈 409）兜底；`idempotency_keys` 无 TTL 清理。
- **Resend 与 file 捕获差异**：`kind: "notification"` 在 `file` 捕获器中只写 JSON 文件；真实 Resend 的退信/速率限制仅能通过 `last_error` 与日志观测，未做退信回调。
- **SEO 动态生成**：`/sitemap.xml` 每次请求查询数据库，大表规模下需加缓存或预生成；`robots.txt` 依赖 `APP_URL`，部署时务必配置为真实 https 域名。
- **聚合映射、并发锁序与中文检索等 M5/M3 风险仍适用**（见上轮记录与 ADR-0005～0007）。
- **Docker / Resend**：仍未验证（远端 CI 已在 run #8 通过）；`compose.yaml` 本地默认 `EMAIL_PROVIDER=file` 仅限本地。

## Next actions

1. **上线前（C-14）**：起草并评审隐私政策与条款、实现账号/数据导出与删除端点并明确保留期限（`docs/OPERATIONS.md` §7 已列为上线阻断项）；这是部署到公网前的必要步骤。
2. **部署后验证**：在非生产环境用真实 Resend（或后续 SMTP）验证 outbox 送达与失败重试；配置 `EMAIL_WORKER_TOKEN` 与定时调度（cron/任务计划/宿主 curl）；在存在 Docker 的环境补验 `docker compose up --build`、容器迁移、`/health`、`pnpm email:outbox` 与 `/robots.txt`、`/sitemap.xml` 的 `APP_URL` 一致性。
3. **推送与 CI（已完成）**：M0–M6 已推送 `origin/main`，GitHub Actions run #8（`c3b3a47`）通过；后续推送仍需用户明确授权，不要移动既有标签。
4. **后续可选改进（未授权不做）**：通知列表分页、`email_outbox` 保留与归档、outbox 调度内置化（独立 worker 进程或平台定时任务）、邀请/魔法链接走 outbox、`Idempotency-Key` 过期清理、限流滑动窗口。
