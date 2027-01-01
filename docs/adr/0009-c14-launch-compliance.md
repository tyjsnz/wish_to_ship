# ADR-0009: C-14 上线合规（隐私政策、服务条款、内容规范、数据导出/注销与保留清理）

- 状态：已接受（2027-01-01）
- 授权依据：用户 “先做 C-14 上线合规，把隐私政策和条款都补上”；范围选择 **完整 C-14**，运营主体选择 **个人 · tyjsnz · tyjsnz@gmail.com**（适用中华人民共和国法律，不含中国香港、中国澳门和中国台湾地区法律；生效日期 2027-01-01）。
- 上位约束：`docs/PRD.md` §12.1（用户可导出和删除其账户数据、删除考虑匿名化与法定留存）、`docs/ACCEPTANCE_TESTS.md` §5 发布阻断项、`docs/IMPLEMENTATION_PLAN.md` C-14、`docs/OPERATIONS.md` §7、ADR-0001、ADR-0003、ADR-0008。
- 说明：本 ADR 记录**工程范围与实现口径**。页面文本按系统真实行为起草，不构成法律意见；正式对外上线前仍建议由运营方或律师复核，并补齐 `docs/OPERATIONS.md` §7 剩余部署项（真实邮件投递、Docker 运行时、备案等）。

## 1. 范围

### 1.1 法律页面与生效方式

- 新增三个公开页面：`/privacy`（隐私政策）、`/terms`（服务条款）、`/guidelines`（内容与社区规范）。均为中文、可被索引、带 canonical 与独立 title/description；页头/页脚复用站点组件，样式与公开页一致。
- 法律文本的版本与主体信息集中在 `lib/legal/documents.ts` 单一来源：
  - 运营方：`tyjsnz`（个人开发者），联系邮箱 `tyjsnz@gmail.com`；
  - 适用法律：中华人民共和国法律（不含中国香港、中国澳门和中国台湾地区法律）；
  - 版本：`1.0`，生效日期：`2027-01-01`；
  - 三份文档的路径/标题/版本/生效日期；隐私政策正文引用的保留天数额取自 `lib/legal/retention.ts` 的 `RETENTION_DAYS`，与清理代码共用同一常量，避免“政策写 90 天、代码删 30 天”的偏差。
- 内容要点（与已实现行为对齐，不承诺未实现能力）：
  - **隐私政策**：收集的信息（邮箱账号、可选资料、用户提交内容、会话与安全日志、通知/outbox、限流计数、幂等键、审计日志）、处理目的、公开内容与显式同意（公开字段、可转私有/归档、公开链接即时失效）、第三方（仅部署方配置的邮件服务与数据库/托管；无广告/追踪 Cookie；不向第三方 AI 提供私有内容）、仅必要会话 Cookie、保留期限表、用户权利与操作方式（访问/更正、`/account` 导出、`/account` 注销、撤回公开同意、联系邮箱）、注销的匿名化语义与阻塞条件、未成年人、安全、存储地点与跨境（取决于部署配置）、政策更新与生效方式、联系方式。
  - **服务条款**：协议接受与变更、服务说明（不提供支付/托管/担保交易，不替代专业意见）、账号与魔法链接安全、用户内容与许可（用户保留所有权；授予运营方提供服务所必需的托管/展示/备份许可；公开内容可被访问与引用）、可接受使用与内容规范、证据与试用反馈真实性、开源许可（Apache-2.0 `LICENSE`）、第三方服务、免责与责任限制（适用法律允许范围内）、终止与注销、适用法律与争议解决（中华人民共和国法律，不含中国香港、中国澳门和中国台湾地区法律；协商不成向运营方住所地有管辖权的人民法院起诉）、联系方式。
  - **内容与社区规范**：真实具体的问题描述、证据诚实（证据不是投票、不虚构样本/支付意愿）、隐私脱敏（不在正文粘贴他人个人信息）、公开前确认、禁止内容与行为（违法/侵权/骚扰/虚假/诈骗/垃圾广告/恶意代码/绕过限流或未授权安全测试）、审核与处置（平台审核员仅审核公开需求；可要求修改、拒绝、下架；违规账号可被限制；申诉联系邮箱）、虚假试用/代填反馈禁止。
- 全站入口：`SiteFooter` 增加三份文档链接；`/sign-in` 增加“登录即表示同意服务条款与隐私政策”的提示与链接；提交需求页在隐私提示附近提示《隐私政策》《内容与社区规范》链接；`/account` 页面提供三份文档与导出/注销入口。

### 1.2 SEO 与私有页收尾

- `app/sitemap.ts` 的静态公开页增加 `/privacy`、`/terms`、`/guidelines`。
- `app/robots.ts` 的 disallow 增加 `/account`。
- `/account` 页面 metadata 设置 `robots: { index: false, follow: false }`。

### 1.3 账号数据导出

- `GET /api/v1/account/export`（需登录；`withApiHandler` 统一错误包络；`cache-control: no-store`；`Content-Disposition: attachment; filename="wish-to-ship-export-<YYYY-MM-DD>.json"`）。
- 返回 JSON（`formatVersion: "1.0"`、`exportedAt`）包含：
  - `account`：当前账户资料（邮箱、显示名、头像/简介、角色标记、创建/更新时间；不含内部 auth subject、会话、令牌）；
  - `workspaces`：自己作为成员的工作区（slug/名称/角色/加入时间）与自己拥有的工作区（slug/名称/描述/可见性/时间）；**不含其他成员的个人信息**；
  - `wishes`：自己拥有的需求（内容字段、可见性、状态、公开同意时间、归档时间、类别、标签、时间戳）；
  - `evidence`、`assessments`、`briefs`、`briefVersions`：自己提交的证据、机会评估、自己创建的 Brief 与自己创建的 Brief 版本；
  - `applications`：自己提交的承接申请；
  - `projects`、`projectUpdates`、`deliveries`、`deliveryReviews`：自己作为 Builder 的项目、自己提交的进度更新、自己提交的交付、自己作为需求经理给出的审核说明；
  - `feedback`：自己提交的试用反馈；
  - `testerAuthorizations`：自己作为测试者获得的授权（含撤回时间与原因）；
  - `notifications`：发给自己的站内通知；
  - `emailOutbox`：发给自己的通知邮件记录（主题/正文/状态/尝试次数/发送时间）；
  - `auditEvents`：自己作为操作者的审计事件（仅 action/entityType/entityId/createdAt，不含 changeSummary 原文）。
- **不包含**：他人邮箱/姓名/头像等个人信息、他人提交的申请/证据/反馈正文、Auth.js 账户与会话/验证令牌、限流计数、幂等键哈希、outbox 内部错误日志。
- 导出在事务内先执行 `RATE_LIMITS.accountExport`（`account.export`，5 次/小时），并写入审计 `account.data_exported`（`entityType: "account"`，摘要不含导出内容）。被限流或无权限时零副作用。
- 仅支持已登录用户本人；匿名调用 401 `AUTHENTICATION_REQUIRED`；已注销账号调用 401。

### 1.4 账号注销（匿名化）

- `POST /api/v1/account/delete`，JSON 严格体 `{ "confirmEmail": string }`（3–320 字符）；`confirmEmail` 与当前登录邮箱大小写不敏感不一致时 400 `VALIDATION_ERROR`（`details.fields.confirmEmail`）。
- 事务内：
  1. `FOR UPDATE` 锁定 `app_users` 行；若账户不存在或已 `deleted_at` 非空 → 401 `AUTHENTICATION_REQUIRED`。
  2. **阻塞条件**：账户仍是某个“拥有其他成员”的工作区所有者 → 409 `ACCOUNT_DELETION_BLOCKED`，`details.workspaces` 返回 `[{ slug, name }]`，提示先转让所有权或移除其他成员；账户保持原样。仅自己一名成员的工作区不阻塞。
  3. `RATE_LIMITS.accountDelete`（`account.delete`，3 次/小时）；超限 429 且零副作用。
  4. 撤销其发出的 `pending` 工作区邀请（`status = "revoked"`）；删除其工作区成员关系。
  5. 删除其接收的 `notifications`、`email_outbox` 行，其 `idempotency_keys`，以及 Auth.js `sessions` / `accounts` 与待使用验证令牌。
  6. 匿名化 `app_users`：`email = "deleted+<uuid>@deleted.invalid"`、`displayName = "已注销用户"`、`avatarUrl = null`、`bio = null`、`isPlatformModerator = false`、`deletedAt = now`；保留该行作为业务外键的匿名占位。
  7. 解除原 `auth_users` 的登录关联：把旧 `auth_users` 行的 `email`、`name`、`image`、`emailVerified` 置空并保留其主键供 tombstone `app_users.auth_subject` 引用。之后原邮箱再次登录会由 Auth.js 创建全新的 `auth_users` 与 `app_users`，**不会恢复**旧账号数据；旧 tombstone 无会话、`deletedAt` 非空，`getActor` 恒拒绝。
  8. 写审计 `account.deleted`（`actorUserId` 为匿名化后的同一行，摘要仅 `{ anonymized: true }`，**不写原邮箱**）。
- 保留语义：其已创建的业务内容（需求、Brief、交付、反馈等）保留并归属匿名化账号，以维持已被他人承接/交付/反馈的引用完整性；公开内容保持公开，用户如希望下架应在注销前自行转私有/归档。运营和审计记录保留至保留期限。
- 前端 `/account` 页提供确认邮箱输入框、阻塞工作区列表（409 details）与成功后的退出跳转；`/account` 需登录，未登录跳转 `/sign-in?callbackUrl=/account`。

### 1.5 保留期限与清理

- 常量 `lib/legal/retention.ts`：

| 数据 | 保留期限 | 清理方式 |
| --- | --- | --- |
| 站内通知 `notifications` | 90 天 | `runRetentionCleanup` / `pnpm retention:cleanup` |
| 邮件 outbox `email_outbox`（仅 `sent`/`failed`） | 30 天（按 `updated_at`） | 同上；`pending` 永不清理 |
| 幂等键 `idempotency_keys` | 30 天 | 同上 |
| 限流计数 `rate_limit_counters` | 1 天 | 同上；outbox worker 仍顺带清理 |
| 审计日志 `audit_logs` | 730 天（2 年） | 同上；部署方可依法律要求延长或归档 |
| 账号资料 | 账号存续期间 | 注销时即时匿名化（见 1.4） |
| 登录会话 | 7 天过期 | 注销时立即删除 |
| 备份 | 由部署方配置（运维手册建议至少保留 14 天用于容灾） | 随备份轮换过期；删除/匿名化后的数据不再进入新备份 |

- `modules/ops/retention-service.ts`：`runRetentionCleanup({ now? })` 在单个事务内按 `RETENTION_DAYS` 计算截止时间并删除上述过期行，返回 `{ deleted: { notifications, emailOutbox, idempotencyKeys, rateLimitCounters, auditLogs }, cutoffAt }`。
- 内部路由 `POST /api/internal/retention/cleanup`：与 outbox worker 共用 `x-worker-token` / `EMAIL_WORKER_TOKEN` 校验（未配置 token 404 `NOT_FOUND`；缺失/错误 401 `WORKER_UNAUTHORIZED`；成功 200 返回计数；异常 503 `RETENTION_CLEANUP_UNAVAILABLE`）；复用抽取的 `lib/http/worker-auth.ts`，outbox 路由改为调用同一 helper 且响应保持不变。路由不属于 `/api/v1` 契约。
- `scripts/run-retention-cleanup.mjs`（`pnpm retention:cleanup`）调用该路由并打印结果；`docs/OPERATIONS.md` 给出 cron / Windows 任务计划 / Compose 宿主 curl 示例。

### 1.6 文档与契约

- 新增 ADR-0009 与 `docs/c14-implementation-plan.md`。
- `docs/OPERATIONS.md`：更新 `EMAIL_WORKER_TOKEN` 说明（同时保护 outbox 与 retention 路由）、新增 `POST /api/internal/retention/cleanup` 与 `pnpm retention:cleanup` 调度、保留期限表、更新 §7 上线阻断项（C-14 工程项已完成；剩余真实邮件、Docker、法务复核、备案）。
- `api/openapi.yaml` → `1.6.0`：新增 `/account/export`（GET 200 JSON、401、429）与 `/account/delete`（POST 200 `{deleted: true}`、400、401、409、429）以及 `AccountDeletionRequest`/`AccountDeletionResponse` schema；描述补充 C-14 与两条新限流策略（10 条按 actor 策略）。
- `db/schema.sql`：无新表/列/迁移（复用既有 `deleted_at` 与 Auth.js 表）；notes 增加 C-14 说明。
- `docs/IMPLEMENTATION_STATUS.md`、`HANDOFF.md`、`AGENTS.md`、`README.md`、`docs/IMPLEMENTATION_PLAN.md`、`CHANGES.log` 同步到 C-14；`docs/IMPLEMENTATION_PLAN.md` 将 C-14 工程实现标为关闭并注明法务复核仍由部署方在上线前完成。

### 1.7 明确非目标

- 不修改 M0–M6 已冻结的业务规则、状态机、权限矩阵、公开 DTO 字段；不改通知/outbox 业务口径。
- 不实现 Cookie 同意弹窗（仅必要会话 Cookie）；不实现站内举报按钮（文档与规范提供联系邮箱）；不实现异步导出任务或导出下载时效（同步返回，当前规模足够）；不做数据保留的自动归档（仅删除过期行）；不做审计日志导出。
- 不做支付/AI/公开开发者信用分等 P1/P2；不声称已获得法律意见或完成法务审查；不验证真实邮件投递与 Docker 运行时；不 `git push`（除非用户另行授权）。

## 2. 数据与迁移

- 无数据库迁移（第 9 条迁移之后无 schema 变化）；`prisma/schema.prisma` 不变，无需 `prisma migrate`。
- TypeScript 侧仅扩展 `modules/audit/audit.ts` 的 `AuditEntityType` 增加 `"account"`。

## 3. 文件计划

- 法律配置与内容：`lib/legal/documents.ts`、`lib/legal/retention.ts`、`components/legal/legal-document.tsx`、`app/privacy/page.tsx`、`app/terms/page.tsx`、`app/guidelines/page.tsx`。
- 入口与 SEO：`components/layout/site-footer.tsx`、`components/layout/site-header.tsx`（显示名链接 `/account`、移动端加“账号与数据”）、`app/sign-in/page.tsx`、`app/submit/page.tsx`、`app/sitemap.ts`、`app/robots.ts`。
- 账号模块：`modules/account/validation.ts`、`modules/account/export-service.ts`、`modules/account/deletion-service.ts`、`app/api/v1/account/export/route.ts`、`app/api/v1/account/delete/route.ts`、`app/account/page.tsx`、`components/account/account-data-panel.tsx`。
- 限流：`lib/http/rate-limit.ts` 增加 `accountExport`、`accountDelete`。
- 保留清理：`modules/ops/retention-service.ts`、`lib/http/worker-auth.ts`、`app/api/internal/retention/cleanup/route.ts`、`app/api/internal/email-outbox/process/route.ts`（改用共享 helper）、`scripts/run-retention-cleanup.mjs`、`package.json`（`retention:cleanup`）。
- 文档：`docs/adr/0009-c14-launch-compliance.md`、`docs/c14-implementation-plan.md`、`docs/OPERATIONS.md`、`docs/IMPLEMENTATION_STATUS.md`、`HANDOFF.md`、`AGENTS.md`、`README.md`、`docs/IMPLEMENTATION_PLAN.md`、`CHANGES.log`、`api/openapi.yaml`、`db/schema.sql`、`.env.example`/`ops/.env.example`（token 注释补充 retention）。
- 测试：`tests/unit/c14-compliance.test.ts`、`tests/integration/c14-compliance.test.ts`、`tests/e2e/c14-legal.spec.ts`；更新 `tests/unit/m6-release-readiness.test.ts`（策略断言）、`tests/e2e/m6-release-readiness.spec.ts`（robots/sitemap 新增项）、`tests/e2e/public-shell.spec.ts`（如改徽标）、`tests/support/integration-fixtures.ts`（如需补充清理）。

## 4. 测试计划

- 单元：
  - 法律文档元数据（路径、版本、生效日期、运营方、联系邮箱、适用法域表述包含“中华人民共和国法律”且正确表述中国香港/中国澳门/中国台湾地区）；
  - `RETENTION_DAYS` 具体值（90/30/30/1/730）与 `retentionCutoff`；
  - 新增限流策略（`account.export` 5/h、`account.delete` 3/h）与既有 8 条不变；
  - 确认注销校验 schema（空/超长/非法邮箱字段被拒）。
- 集成（真实 PG）：
  - 导出：登录用户 200 JSON + attachment 头 + no-store；包含自己的账号/需求/通知/工作区等；不包含他人邮箱/姓名与他人提交内容；不含 authSubject；写审计 `account.data_exported`；限流 5 次/小时后 429 且无新增审计；匿名 401；已注销后 401；
  - 注销：确认邮箱不一致 400；仍是有其他成员的工作区 owner → 409 `ACCOUNT_DELETION_BLOCKED` 且数据不变；成功注销 → 200 `{deleted:true}`，`app_users` 变为匿名占位（`deleted+…@deleted.invalid`、`已注销用户`、`deletedAt` 非空、`isPlatformModerator=false`），Auth.js 旧用户 `email` 为 null、会话/账户删除，成员关系/通知/outbox/幂等键删除，待处理邀请撤销，业务需求保留且归属不变，审计 `account.deleted` 不含原邮箱，后续用旧 actor 导出返回 401；原邮箱创建新 Auth.js 用户 + `ensureAppUserForAuthUser` 生成全新账号且不恢复旧数据；限流 3 次/小时后 429；会话失效（`getActor` 侧依赖 `deletedAt`）；
  - 保留清理：以固定 `now` 验证 `runRetentionCleanup` 只删除超过各期限的 `notifications`(90d)、`email_outbox` `sent`/`failed`(30d，pending 保留)、`idempotency_keys`(30d)、`rate_limit_counters`(1d)、`audit_logs`(730d)；新建数据与未到期行保留；返回计数正确；
  - 内部路由：`POST /api/internal/retention/cleanup` 无 token 404、错 token 401、正确 token 200 返回 deleted 计数；outbox 路由行为不回归。
- E2E：
  - `/privacy`、`/terms`、`/guidelines` 200、含标题/版本/生效日期/运营方/联系邮箱、无 noindex、有 canonical；页脚在首页与公开页可见三个链接；`/sign-in` 有条款与隐私链接；`/sitemap.xml` 含三页；`robots.txt` 含 `Disallow: /account`；未登录访问 `/account` 跳转 `/sign-in?callbackUrl=`；
  - 既有 19 个用例全部通过（若改徽标同步断言）。
- 全量：`prettier --check .`、`eslint . --max-warnings=0`、`tsc --noEmit`、unit、真实 PG integration、`next build`、Chromium E2E（`E2E_PORT=3100 --trace=off --workers=4`）、OpenAPI PyYAML/契约检查、主库残留核对；不 `git push`。

## 5. 风险与缓解

- **匿名化不等于物理删除**：业务内容保留并去标识化以维持引用完整性与审计；隐私政策明确说明，注销前可自行归档/转私有。若正式上线要求更强删除（如工作区/承接记录级联清理），需产品与法务另行裁决（非本次范围）。
- **原邮箱重新注册**：通过清空旧 `auth_users.email` 并将 `app_users.auth_subject` 保留为 tombstone 引用实现；需以集成测试覆盖，避免 Auth.js 或 `ensureAppUserForAuthUser` 将来改动破坏。
- **工作区所有者阻塞**：仅阻止“含其他成员”的工作区所有者注销，避免协作者被遗弃；文档与前端提示需清晰。
- **保留期限为默认建议**：730 天审计/90 天通知等是工程默认值，运营方上线前应按法务与行业要求确认并在 `lib/legal/retention.ts` 与政策文本同步调整（单一来源保证一致）。
- **法律文本非法律意见**：文本据实描述系统行为，但正式上线前仍需法务/律师审核（写入 OPERATIONS §7 剩余阻断项）。
- **导出性能与体积**：同步查询 13 组数据，适用于当前规模；若单账号数据很大需要后续改为异步导出任务（非目标）。
- **共享 worker token**：retention 路由复用 `EMAIL_WORKER_TOKEN`，未新增密钥面；文档补充说明，路由对未配置 token 返回 404。

## 6. 验收口径

- 三页法律文本上线且可从全站页脚、登录页、提交页、账号页到达；运营主体/联系邮箱/生效日期/版本正确；内容与实现行为一致（尤其保留期限、导出范围、注销匿名化、阻塞条件）。
- 用户可在 `/account` 自助导出个人数据（JSON 下载）并注销账号；注销后无法再用旧会话或旧邮箱登录原账号；原邮箱可重新注册全新账号；含其他成员的工作区所有者被明确阻止并得到可操作指引。
- 清理任务可按保留期限删除过期数据，`pending` 邮件与未到期行不受影响。
- 既有 M0–M6 全部测试与检查保持通过；无 PII/令牌/他人内容泄漏到导出、响应、审计或日志。
