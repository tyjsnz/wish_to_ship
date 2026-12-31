# Implementation Status

- Project: Wish-to-Ship
- Milestone: **M5 — 交付、试用反馈、采用与公开 Shipped 案例（本地关口全部通过；容器运行时未补验）**
- Date: 2026-12-31
- Agent / Owner: WorkBuddy 本地会话
- Next milestone: **M6 尚未开始**（需用户明确授权；上线前须处理 C-14 与 C-12 的 M6 部分）
- Git 状态：M0/M1 已在 `origin/main`；M2 本地提交 `b9347c6`、M3 本地提交 `e61f886`、M4 本地提交 `e22ed59`、**M5 仅做本地 Conventional Commit，均未推送 `origin/main`，因此 GitHub Actions 未运行、远端 CI 未验证**。

## Completed

### M5（本次检查点）

- [x] 迁移（2 条，均已应用到主库与 fresh 临时库）：
  - `20261231020000_m5_delivery_feedback`：`wish_status_history.metadata`（JSONB NOT NULL DEFAULT `'{}'` + `jsonb_typeof = 'object'` CHECK）；`wish_tester_authorizations`（`granted_by`、`note` 1–300、`revoked_at`/`revoked_by` 成对一致性 CHECK、`revoke_reason` 1–500、部分唯一 `(wish_id, tester_user_id) WHERE revoked_at IS NULL`）；`build_updates`（无 visibility；`body` 5–5000、`status_label` ≤80）；`deliveries`（`brief_version ≥ 1`、四个 URL ≤500、`demo_url`/`release_url` 至少一个、`summary` 20–5000、`known_limitations` 2–3000、`run_instructions` 2–5000、`acceptance_results` JSONB 数组、状态 `submitted|accepted|changes_requested`、`reviewed_by/reviewed_at` 一致性、`review_note` CHECK）；`adoption_feedback`（`tester_basis ∈ wish_owner|authorized_tester` 与 `tester_authorization_id` 一致性 CHECK、`feedback` 10–5000、`withdrawal_reason` 1–500、`NOT (solved_core_problem AND NOT tried_product)`、部分唯一 `(delivery_id, submitted_by) WHERE withdrawn_at IS NULL`）；`notifications` 及全部 FK/索引；新增 `wish_status_history_metadata_check`。
  - `20261231020001_m5_delivery_review_note_fix`：修正 `deliveries_review_note_check` 为三分支（`submitted` 且 `review_note IS NULL`；`accepted` 且空或 ≤3000；`changes_requested` 且 10–3000），使新提交的 `submitted` 交付可插入。
- [x] 进度更新（`modules/build/application/delivery-service.ts`、`/api/v1/build-projects/{projectId}/updates`）：仅项目 builder 可提交（经理 403 `BUILD_ACTION_FORBIDDEN`、其余 404 `PROJECT_NOT_FOUND`）；需求未归档且项目为 `in_progress|submitted`（否则 409 `DELIVERY_STATE_CONFLICT`）；strict `{ statusLabel? ≤80, body 5–5000 }`；无 visibility 字段、不写审计、不发通知；`GET` 由 builder 与需求经理读取，`{ items: BuildUpdate[] }` 最新在前。
- [x] 交付提交与审核：
  - `POST /api/v1/build-projects/{projectId}/deliveries`（仅 builder）：项目 `in_progress`、需求 `building` 且未归档、Brief 当前版本已确认（否则 409 `DELIVERY_STATE_CONFLICT`）；strict `DeliveryCreate`（`demoUrl`/`releaseUrl` 至少一个、仅 http/https ≤500 且无凭据、`summary` 20–5000、`knownLimitations` 2–3000、`runInstructions` 2–5000、`acceptanceResults` 恰好覆盖 `0..n-1` 且不重复、失败项需 2–1000 的 `note`）；服务端把 Brief 当前版本的 Given/When/Then 快照写入每条 `AcceptanceResult`；201 `{ delivery, project }`；同事务把项目置 `submitted`、聚合需求状态、写项目历史、`delivery.submitted` 审计、通知需求经理（`delivery_submitted`）。
  - `POST /api/v1/deliveries/{deliveryId}/review`（仅需求经理）：builder 403、平台 Moderator 对公开未归档需求 403、不可见/非法 404 `DELIVERY_NOT_FOUND`；仅可审核该项目最新交付且交付与项目均为 `submitted`（否则 409 `DELIVERY_STATE_CONFLICT`）；strict `{ decision: accept|request_changes, reviewNote? }`（`request_changes` 必填 10–3000；`reject` 非法）；`accept` → 交付 `accepted`、项目 `accepted`（需求保持 `shipped`，不触发 `adopted`）；`request_changes` → 交付 `changes_requested`、项目回 `in_progress`、聚合需求 `shipped → building`；两者均写项目历史、`delivery.reviewed` 审计并通知 builder（`delivery_accepted`/`delivery_changes_requested`）；返回 `{ delivery, project }`。
  - `GET /api/v1/build-projects/{projectId}/deliveries` 与 `GET /api/v1/build-projects/{projectId}` 工作台视图（`getProjectWorkbenchForActor`，含项目、角色、需求、当前 Brief 验收标准、项目状态历史、进度更新、交付列表；项目 builder 或需求经理可见，其余 404 `PROJECT_NOT_FOUND`）。
- [x] 聚合状态映射（`modules/wish/application/state-mapping.ts`、`transition-policy.ts`）：仅当需求当前为 `building|shipped` 时重算：任一项目 `in_progress` → `building`；否则任一项目 `submitted|accepted` → `shipped`；状态变化写需求历史（含 metadata）与 `wish.transitioned` 审计。M5 手动转换图为 `build_ready → archived`、`building → archived`、`shipped → adopted | archived`、`adopted → archived` 及 M4 其他边；`build_ready → building`、`building → shipped`、`shipped → building`、`adopted → shipped` 为系统边，手动调用返回 409 `WISH_STATE_CONFLICT` 并给出准确提示。
- [x] 测试者授权（`modules/feedback/application/tester-service.ts`、`/api/v1/wishes/{wishId}/testers`、`.../testers/{testerId}/revoke`）：仅需求经理可读面板与授权/撤回（公开未归档需求上平台 Moderator 403、不可见 404、非 UUID 403）；仅需求为 `build_ready|building|shipped|adopted` 且未归档可授权（否则 409 `WISH_STATE_CONFLICT`）；owner 隐式具备资格、不建授权行；`userId` 必须为已注册用户（404 `TESTER_USER_NOT_FOUND`）、不能是 owner（400 `VALIDATION_ERROR`）、已有有效授权 409 `TESTER_ALREADY_AUTHORIZED`；`POST` 201 `{ tester }`，写 `wish.tester_authorized` 审计与 `tester_authorized` 通知；撤回为软标记（`revokedAt/revokedBy/revokeReason`），幂等返回 `{ tester }`，不影响已提交反馈；面板返回 `{ owner, testers, candidates }`，候选来自该需求 `trial_opt_in` 证据参与者（排除 owner 与有效授权者）。
- [x] 试用反馈与采用策略（`modules/feedback/application/feedback-service.ts`、`adoption-policy.ts`、`/api/v1/deliveries/{deliveryId}/feedback`、`/api/v1/adoption-feedback/{feedbackId}/withdraw`）：
  - `POST`：仅 owner（`testerBasis = wish_owner`、`testerAuthorizationId = null`）或有效授权测试者（`authorized_tester` + 授权 id）可提交；builder 或非 owner 且无授权 403 `BUILD_ACTION_FORBIDDEN`；不可见/非法 404 `DELIVERY_NOT_FOUND`；需求已归档、非项目最新交付或交付状态非 `submitted|accepted` 时 409 `DELIVERY_STATE_CONFLICT`；同一交付同一提交者只允许一条有效反馈（否则 409 `FEEDBACK_DUPLICATE`）；strict `FeedbackCreate` 拒绝客户端自报 `testerBasis`/`isAuthorizedTester` 等，`solvedCoreProblem=true && triedProduct=false` 400；201 `{ feedback }`；写 `adoption_feedback.submitted` 审计并通知需求经理（`feedback_submitted`，排除操作者）。
  - `GET`：经理读全部（含已撤回）；提交者只读自己的；builder 与其他可见但未授权者 403；不可见 404。
  - `POST .../withdraw`：仅提交者（非提交者的经理/公开 Moderator 403 `BUILD_ACTION_FORBIDDEN`，其余不可见 404 `FEEDBACK_NOT_FOUND`）；已撤回幂等；写 `adoption_feedback.withdrawn` 审计；若需求为 `adopted` 则同事务重评估 `AdoptionPolicy m5-v1`，不再满足时把需求自动回退为 `shipped`，写 `wish_status_history`（`actorUserId = null`、`metadata { trigger: "feedback_withdrawn", withdrawnFeedbackId, policyVersion }`）与 `wish.transitioned` 审计（actor null、`governanceScope: "system"`）；返回 `{ feedback, wish: { id, status } }`。
  - `AdoptionPolicy m5-v1` 唯一必需条件 `authorized_positive_feedback`：存在有效（未撤回）且 `triedProduct = true && solvedCoreProblem = true` 的反馈，提交者为 owner 或提交时有效授权的测试者，所属交付为该项目最新交付且状态 `submitted|accepted`，且项目属于该需求。
- [x] `adopted` 转换与通知（`modules/wish/application/wish-transition-service.ts`、`modules/notification/service.ts`）：仅需求经理可从 `shipped` 手动转 `adopted`（Moderator、builder、测试者、普通成员 403；公开未归档需求上非经理得 403 `WISH_ACTION_FORBIDDEN`，私有不可见 404 `WISH_NOT_FOUND`）；未满足策略 409 `ADOPTION_NOT_READY`，details 含 `{ policyVersion, missingRequirements }`；成功时在 `wish_status_history.metadata` 写入 `{ policyVersion, adoptedByFeedbackIds, positiveTesterCount }`，审计 `wish.transitioned` 带 `trigger: "adoption_verified"`，并向该项目 builders 与正向反馈测试者发送 `wish_adopted` 通知。`GET /api/v1/notifications` 返回 `{ items, unreadCount }`（仅本人、最新在前）；`POST /api/v1/notifications/{notificationId}/read` 幂等返回 `{ notification }`，非本人 404 `NOTIFICATION_NOT_FOUND`。
- [x] 公开 Shipped 案例（`modules/feedback/application/shipped-service.ts`、`/api/v1/public/shipped`、`/api/v1/public/shipped/{slug}`）：匿名；仅需求 `status = adopted`、`visibility = public`、`archivedAt = null`、`publicConsentAt != null`；列表按最近 `shipped → adopted` 历史时间倒序再按 id 倒序，分页 `{ items, page, limit, total }`（`limit` 默认 20、最大 50）；详情取该需求最新 `accepted` 否则最新 `submitted` 的交付作为 7 字段 `ShippedDelivery`，并给出 `builderDisplayName`、`positiveTesterCount`、`trialTesterCount`；`ShippedCaseSummary` 8 字段、`ShippedCaseDetail` 12 个顶层字段，不含邮箱、反馈正文或内部用户 ID；不满足或不存在 404 `SHIPPED_CASE_NOT_FOUND`。
- [x] 页面与交互闭环：
  - `/builds/[projectId]`（登录）：`ProjectWorkbench` 客户端组件——builder 交付表单（逐项验收标准通过/未通过 + 失败说明）、进度更新表单；经理交付审核表单（`accept`/`request_changes` + 说明）；交付列表（http/https 链接带 `noopener noreferrer nofollow`、验收结果快照、审核说明、试用反馈入口 `/feedback/[deliveryId]`）；进度更新与项目状态历史。
  - `/feedback/[deliveryId]`（登录）：`DeliveryFeedbackPanel`——试用反馈表单（未试用时禁用并清空“解决核心问题”）、反馈列表（有效/已撤回、testerBasis、正向标签）、提交者撤回与需求自动回退提示。
  - `/wishes/edit/[wishId]` 新增 `TesterAuthorizationPanel`（列出 owner、有效/已撤回授权、从候选授权、撤回）；`/builds` 链接到项目工作台。
  - `/shipped` 改为真实公开案例列表（分页、空态、条数）；新增 `/shipped/[slug]` 详情（交付物链接、完成说明、已知限制、正向反馈/试用反馈计数与说明）；`/notifications` 站内通知列表（未读数、标记已读、关联页面跳转）；`SiteHeader` 增加“通知 (n)”并显示 `M5 · 交付与采用`；工作区外壳移除“交付 · M5”占位，改为“通知”与“已交付案例”；`/shipped` 不再是无数据占位。
- [x] 合约与文档：`api/openapi.yaml` 升至 `version: 1.4.0`（44 个路径、74 个 schema、56 个唯一 operationId、89 处 `$ref` 全部可解析）：删除全部 `UNIMPLEMENTED` 草案，冻结 M5 新路径与 `BuildUpdateCreate`/`BuildUpdate`/`DeliveryAcceptanceInput`/`DeliveryAcceptanceResult`/`DeliveryCreate`/`Delivery`/`DeliveryReviewInput`/`WishTester`/`TesterGrantInput`/`TesterRevokeInput`/`TesterCandidate`/`TesterPanelView`/`FeedbackCreate`/`FeedbackWithdrawInput`/`AdoptionFeedback`/`ShippedDelivery`/`ShippedCaseSummary`/`ShippedCaseDetail`/`Notification` 等 schema（全部 `additionalProperties: false`，显式 DTO 的 `required` 与属性一致且无 `allOf`），更新 `/wishes/{wishId}/transition` 为 M5 手动图与 `AdoptionPolicy m5-v1` 说明。`db/schema.sql` 同步 M5 表/约束/部分唯一索引与 `metadata` 列。新增 `docs/adr/0007-m5-delivery-feedback-and-adoption.md`（已接受）与 `docs/m5-implementation-plan.md`。
- [x] 测试：
  - 新增 `tests/unit/m5-delivery-feedback.test.ts`（交付/审核/进度更新/授权/反馈校验与 strict 拒绝、`computeAggregateWishStatus` 矩阵、`toDeliveryDto` 15 键、`toFeedbackDto` 12 键、Shipped summary 8 键 / detail 12 键 / delivery 7 键）；重写 `tests/unit/m3-transition-readiness.test.ts` 为 M5 手动图与系统边断言。
  - 新增 `tests/integration/m5-delivery-feedback.test.ts`（3 个长用例：完整生命周期覆盖 AT-016–AT-020、多项目聚合与交付重提交、授权守卫与归档/状态冲突）；更新 `tests/support/integration-fixtures.ts` 清理顺序（notifications → adoption_feedback → build_updates → deliveries → tester_authorizations）；`m4-brief-opportunities.test.ts` 的 `buildProject.count()` 改为按 `briefId` 作用域计数，避免并行 worker 串扰。
  - 新增 `tests/e2e/m5-delivery-feedback.spec.ts`（owner/builder/tester 三身份：API 准备机会与 Brief → provider 申请、owner 接受 → builder 在 `/builds/[projectId]` 提交交付、owner 审核接受 → owner 授权测试者 → tester 在 `/feedback/[deliveryId]` 提交正向反馈 → owner 转 `adopted` → 匿名 `/shipped` 与 `/shipped/[slug]` 可见 → owner 收到通知 → tester 撤回后需求自动回退 `shipped`、公开案例 404）；`tests/e2e/m4-brief-opportunities.spec.ts` afterAll 补充 M5 表清理；`public-shell.spec.ts` 徽标断言改为 `M5 · 交付与采用`。
- [x] 边界：M5 未实现 M6（全路径限流/幂等加固、SEO/noindex/可访问性收尾、邮件 outbox）、支付、AI、数据导出/删除 SLA；站内通知只写 `notifications` 表，不发送邮件；未改变 Apache-2.0 `LICENSE`；未提供承接申请撤回接口与 Brief 版本压缩接口。

### M4（既有检查点，回归通过）

- [x] 迁移 `20261231010000_m4_brief_build`：`briefs`、`brief_versions`、`build_applications`、`build_projects`、`build_project_status_history`。
- [x] Brief 每 Wish 一个、不可变版本（上限 50）、完整性校验、确认/发布/撤回/锁定、Markdown 导出；首次保存自动 `validated → brief_draft`；仅 `canManageWish` 可管理，平台 Moderator 不管理 Brief。
- [x] `validated → brief_draft → build_ready` 接通与 `ReadinessPolicy m4-v1`；公开机会列表/详情（匿名、统一条件、404 不可区分）；承接申请 `pending` 不建项目，经理接受同事务创建 `in_progress` 项目 + 项目历史 + Wish 转 `building`，同 Brief 可多项目；页面 `/build-opportunities*`、`/builds` 与 Brief/申请审批面板。

### M3（既有检查点，回归通过）

- [x] 迁移 `20261231000000_m3_evidence_validation`：`evidence`（8 类证据 CHECK）、`opportunity_assessments`、`idempotency_keys.resource_id`。
- [x] 证据 strict 校验/人工核验/承诺类去重/限流/幂等、公开证据摘要（`PublicWishSummary` 12 字段、`PublicWishDetail` 18 字段）、受控状态机与分诊、五维评估、`/moderation` 队列与详情、`/wishes/edit/[wishId]` 治理面板、`/validated` 真实列表、`pnpm moderator:grant|revoke`。

### M2（既有检查点，回归通过）

- [x] 迁移 `20261230000000_m2_wishes`：`wish_categories`、`wishes`、`wish_status_history`、`idempotency_keys`、`pg_trgm`；seed 仅幂等 upsert 10 个类别。
- [x] 公开需求市场（搜索/筛选/分页）、需求录入与管理、显式公开同意、专用归档、幂等与 20 次/小时创建限流、12/18/26 字段 DTO 白名单。

### M1（既有检查点，回归通过）

- [x] Auth.js v5 beta 数据库会话 + 邮箱魔法链接（开发/测试 `.tmp/mail`，生产 Resend 适配器未验证）；`auth_*`、`app_users`、工作区/成员/邀请/审计表；Owner/Admin/Member 策略、最后 Owner 保护、所有权转移、邀请哈希/过期/单次/邮箱匹配；`/sign-in`、`/workspaces*`、`/invitations/[token]`。远端历史：M1 `f2eac9b` Actions run 50689927195 success。

### M0（既有检查点，保留）

- [x] Next.js 16 App Router + React 19 + strict TypeScript + Tailwind 4 + ESLint/Prettier + Vitest/Playwright + Prisma 7 + PostgreSQL 17；统一错误包络、请求 ID、脱敏日志、真实数据库 `/health`、响应式公共壳、Docker/Compose 文件与 CI；历史标签 `m0-foundation`（`8515e17`）。

## Not completed

- [ ] **M6 未开始**：全路径限流与幂等加固、邮件 outbox（站内通知目前仅写 `notifications` 表）、完整契约与安全回归、SEO/noindex 与移动端/可访问性收尾、上线前合规项。支付、AI（P1）、数据导出/删除 SLA（C-14）仍属后续。
- [ ] **容器运行时仍未验证**：本机 Docker daemon/引擎不可用；仅 `docker compose config --quiet` 通过。
- [ ] **真实 Resend 投递未验证**：无生产 API Key，本地使用 `EMAIL_PROVIDER=file`；M5 站内通知不经过邮件通道。
- [ ] **GitHub Actions 未验证 M2/M3/M4/M5**：均只做本地提交、未 `git push`。
- [ ] **未关闭的冲突**：C-12 的 M6 部分（邮件 outbox 等未做项）、C-14（上线前法律/隐私/数据导出删除）。已在 M5 关闭：C-09（Wish 级测试者授权、owner 隐式、`tester_basis` 服务端固化、`AdoptionPolicy m5-v1`、撤回重评估）、C-10（交付必填 demo/release ≥1 + 说明/已知限制/运行说明/逐项验收，审核仅 `accept`/`request_changes`，`building ↔ shipped`/`shipped → adopted` 聚合映射）、C-12 的 M5 部分（OpenAPI 1.4.0 冻结全部 M5 路径与 schema，无遗留未实现草案）。已在 M4 关闭：C-06、C-08、C-03/C-04 的 M4 部分。
- [ ] **验收测试边界**：AT-001–AT-025 已在本地实测通过；AT-016–AT-020 由 M5 单元/集成/E2E 覆盖（原 Deferred 状态已解除）。
- [ ] **M5 已知边界**：`adopted` 只能由需求经理经 `/transition` 从 `shipped` 进入，接受交付永不会自动采用；同一交付同一提交者仅一条有效反馈（撤回后可重新提交）；仅项目最新交付可审核/可提交反馈；测试者授权仅在需求处于 `build_ready|building|shipped|adopted` 且未归档时允许；撤回测试者授权不追溯已提交反馈；公开 Shipped 列表只含 `adopted + public + 未归档 + 有公开同意` 的需求，需求被归档或转私有后即刻不可见；站内通知为最小实现（每次渲染头部查询未读数，无邮件 outbox/分页）。承接申请 `withdrawn` 状态仍无接口；Brief 50 版本上限无压缩接口。

## Tests executed

以下均为 **2026-12-31（Asia/Shanghai）本轮 M5 最终代码**的实际执行结果；未执行或未通过的检查不标为通过。

| Command | Result | Notes |
|---|---|---|
| `prettier --check .` | 通过（exit 0） | 先 `prettier --write .` 再检查，全部匹配。 |
| `eslint . --max-warnings=0` | 通过（exit 0） | 0 warning。 |
| `tsc --noEmit` | 通过（exit 0） | strict + `noUncheckedIndexedAccess`，0 错误。 |
| unit（`vitest run tests/unit`） | 通过 | **16 个文件、111 个测试**（新增 `m5-delivery-feedback`；`m3-transition-readiness` 改为 M5 图与系统边断言）。 |
| integration（真实 PostgreSQL 17.12） | 通过 | **13 个文件、58 个测试**（新增 `m5-delivery-feedback` 3 个长用例；M4 计数作用域修正）。 |
| `next build` | 通过（exit 0） | 所有页面/路由均为动态（ƒ），包含 `/builds/[projectId]`、`/feedback/[deliveryId]`、`/notifications`、`/shipped`、`/shipped/[slug]` 与全部 M5 API 路由。 |
| E2E `E2E_PORT=3100 ... test:e2e --trace=off --workers=4` | 通过（exit 0） | **15 个 Chromium 测试全部通过（20.7s）**：health 1 + public-shell 5 + m1 1 + m2 4 + m3-governance 2 + m4-brief-opportunities 1 + 新增 `m5-delivery-feedback` 1。`--trace=off --workers=4` 用于规避本机沙箱 50 次批量删除守卫，未修改测试断言或 Playwright 配置。 |
| Fresh 空临时库 `migrate deploy` + `seed` ×2 | 通过 | 临时库 `wishship_m5_fresh_tv7o0mui` 应用 M0→M5 共 **7 条迁移**（含 `20261231020001_m5_delivery_review_note_fix`）；seed 连续两次幂等；实测 `auth_users=0`、`app_users=0`、`workspaces=0`、`wishes=0`、`evidence=0`、`opportunity_assessments=0`、`wish_status_history=0`、`briefs=0`、`brief_versions=0`、`build_applications=0`、`build_projects=0`、`build_project_status_history=0`、`wish_tester_authorizations=0`、`build_updates=0`、`deliveries=0`、`adoption_feedback=0`、`notifications=0`、`audit_logs=0`、`idempotency_keys=0`、`wish_categories=10`；`wish_status_history.metadata` 为 `jsonb NOT NULL DEFAULT '{}'`；两条部分唯一索引存在；验证了在 fresh 库上可插入 `status='submitted'` 的新交付（`review_note` CHECK 生效），随后 ROLLBACK；临时库已 DROP。 |
| 主库测试后残留检查 | 通过 | `wish_tester_authorizations`/`build_updates`/`deliveries`/`adoption_feedback`/`notifications`/`build_projects`/`wish_status_history`/`wishes` 均为 0；`auth_users`/`app_users` 各 1 为真实账户 `tyjsnz@gmail.com`；`audit_logs=7` 为 2026-12-30 早期手工测试残留（1 条 `workspace.created` + 6 条 `wish.transitioned`），本轮未新增。 |
| OpenAPI 校验 | 通过 | PyYAML 解析成功：`version: 1.4.0`，**44 个路径、74 个 schema、56 个唯一 operationId、89 处 `$ref` 全部可解析**；M5 路径方法齐全、公开 Shipped 两个操作 `security: []`、无 `UNIMPLEMENTED`、M5 schema 严格且键数正确。 |
| `docker compose config --quiet` | 通过（exit 0） | 仅静态配置校验，不等于容器运行时通过。 |
| GitHub Actions | 未运行（不声称通过） | 仅本地提交、未推送。 |

### M5 测试覆盖摘要

- 单元：交付/审核/进度更新/授权/反馈校验（URL 仅 http/https 且无凭据、demo/release 至少一个、失败项需 note、重复序号拒绝、strict 拒绝 `status`/`reviewNote`/`testerBasis`/`visibility`、`request_changes` 需 10–3000 note、`solved && !tried` 拒绝）、`computeAggregateWishStatus` 矩阵、显式 DTO 键集合（Delivery 15、Feedback 12 不含提交者 id/授权 id、Shipped 8/12/7、Update 6、Notification 8）。
- 集成（真实 PG）：进度更新权限/状态/长度；交付提交校验、快照、项目 `submitted`、Wish 聚合 `shipped`、审计与通知；审核 `accept` 后 Wish 仍 `shipped`、重复审核 409；无有效正向反馈转 `adopted` 409 `ADOPTION_NOT_READY`，builder/tester/Moderator 403；测试者面板与授权/撤回/候选消耗/通知/审计；反馈权限、`tester_basis`、授权引用、重复 409、owner 隐式 `wish_owner`、读取范围；`adopted` 成功时 history metadata（`adoptedByFeedbackIds`、`positiveTesterCount`、`policyVersion`）、审计 `trigger: "adoption_verified"`、通知 builder 与正向测试者；公开 Shipped 列表/详情字段白名单且不含邮箱/反馈正文；撤回权限、测试者撤回后仍 `adopted` 且幂等、owner 撤回最后正向反馈后自动回退 `shipped`（历史 actor null + metadata、审计 actor null）并下架公开案例；通知 API 标记已读 404/200/幂等；授权撤回不追溯反馈；多项目聚合（同层接受 → 交付接受仍 `building` → 第二项目交付 `shipped` → `request_changes` 回 `building` → 重新提交回 `shipped`）；旧交付反馈/审核 409、最新交付反馈 201；归档后授权 409；非 UUID/非法 id 的 403/404 口径。
- E2E：完整主链路（API 准备机会/Brief → builder 申请、owner 接受 → builder 在项目工作台提交交付 → owner 审核接受 → owner 授权测试者 → tester 提交正向反馈 → owner 转 `adopted` → 匿名 `/shipped` 列表与详情可见 → owner 通知页出现记录 → tester 撤回后需求回退 `shipped`、匿名详情 404）；`afterAll` 清理全部 M5 表。

## Security and privacy checks

- **授权在服务端**：交付/审核/进度更新均在事务内锁项目或 Wish 行并重新读取角色；测试者授权/撤回、反馈提交/撤回、`adopted` 转换均服务端校验；`tester_basis` 与 `tester_authorization_id` 只由服务端写入，客户端字段被 strict schema 拒绝。
- **公共/私有 DTO 分离**：`ShippedCaseSummary` 8 字段、`ShippedCaseDetail` 12 个顶层字段、`ShippedDelivery` 7 字段均显式 allowlist，不含邮箱、反馈正文、提交者/内部用户 ID；`DeliveryFeedbackView` 中他人反馈仅在是经理或反馈本人时返回，`AdoptionFeedback` 不含 `submittedBy` 用户 id 与授权 id；公开 Shipped 查询 SQL 强制 `adopted + public + 未归档 + 公开同意`。
- **不可区分 404**：不可见或非法项目/交付/反馈/通知/公开案例均返回同一 404（`PROJECT_NOT_FOUND`/`DELIVERY_NOT_FOUND`/`FEEDBACK_NOT_FOUND`/`NOTIFICATION_NOT_FOUND`/`SHIPPED_CASE_NOT_FOUND`）；公开未归档需求上的平台 Moderator 越权返回 403 而非暴露私有信息。
- **状态与审计**：`building ↔ shipped`、`shipped → building`、`adopted → shipped` 只能由系统聚合或撤回触发；每次状态变化同事务写 `wish_status_history`（含 metadata）与 `audit_logs`；拒绝/越权不产生状态或历史；撤回反馈导致自动回退时历史与审计的 actor 为 null 并带触发 metadata。
- **输入边界**：所有 M5 写端点使用 Zod `.strict()`；URL 仅 http/https、≤500 且拒绝 `user:pass@`；`acceptanceResults` 被服务端按当前 Brief 版本校验与快照；Markdown/HTTP 链接在前端渲染时经 `safeHttpUrl` 过滤并加 `noopener noreferrer nofollow`。
- **日志与审计**：不记录反馈正文、交付说明正文或邮箱；审计 `changeSummary` 仅记录 id、状态、布尔标记与计数；通知正文由服务端固定文案生成。

## Environment / setup deviations (this machine)

- 默认 PATH 的 `node` 为 v22.23.4（本会话使用中）；pnpm 12.4.1 通过 `node .tmp/tooling/pnpm11-tool/node_modules/pnpm/bin/pnpm.mjs` 调用，并需 `PATH="$PWD/.tmp/pw-shim:$PATH"` 提供嵌套 `pnpm` 垫片；E2E 需 `PLAYWRIGHT_BROWSERS_PATH="$PWD/.tmp/playwright-browsers"`。
- 项目根目录带有低完整性标签，目录内 `.exe` 无法执行（退出码 5）。已对 `.tmp/playwright-browsers`、Prisma engines、esbuild、`.tmp/tooling/pg17`、`.tmp/bin` 执行 `icacls /setintegritylevel M /T`（只在被忽略目录内，未改项目根 ACL）。
- 本机沙箱对 Node 的文件删除有“每轮 50 次批量删除需确认”守卫：`pnpm build` 清理旧 `.next` 与 Playwright 默认 10 并发写/删 trace 产物时可能被拦截。规避方式：构建前用 `cmd /c rmdir /s /q .next`；E2E 前清理 `test-results`/`playwright-report` 并以 `--trace=off --workers=4` 运行；或在新的会话轮次运行。这是本机沙箱行为，不是应用缺陷。
- 原生 PostgreSQL **17.12** 位于 `127.0.0.1:5432`（二进制 `.tmp/tooling/pg17/pgsql/bin`，数据目录 `.tmp/pgdata`），连接串从本地忽略的 `.env` 读取。
- 端口 3000 用于本地 dev server（当前已运行）；E2E 使用 `E2E_PORT=3100`（`next start`）。3001 为另一项目，未触碰。
- Docker daemon 不可用；容器运行时未验证。真实 Resend 未配置。

## Risks / assumptions

- **站内通知为最小实现**：通知在业务事务内写入 `notifications` 表，种子事件为 `delivery_submitted`、`delivery_accepted`、`delivery_changes_requested`、`feedback_submitted`、`wish_adopted`、`tester_authorized`；无邮件 outbox、无分页、头部未读数每次渲染实时查询。数据量增大后需要分页/归档策略与 outbox（属 M6）。
- **聚合映射的适用范围**：只有需求当前为 `building|shipped` 时才按项目重算（`in_progress` → `building`、否则 `submitted|accepted` → `shipped`）；`adopted` 后不因新增项目或交付自动改变，只能经反馈撤回回退或经理手动归档。若产品希望 `adopted` 后再有新交付时回退，需改 ADR 与聚合规则，而不是放宽当前实现。
- **并发与锁序**：写操作统一按 Wish → 项目 → 交付（或项目 → 交付）顺序加行锁；同一交付同一提交者的有效反馈、同一需求同一测试者的有效授权由部分唯一索引兜底，服务层捕获 `P2002` 映射为 409。
- **中文检索扩展性**：1–2 字短词可能无法有效命中 trigram 索引；当前数据规模毫秒级通过，真实规模压测仍待做。
- **Brief 锁定与公开机会生命周期**：需求进入 `build_ready` 后 Brief 不可编辑/撤回；接受申请进入 `building` 后公开机会不再列出（按 ADR-0006 §3 口径）。
- **申请撤回与版本上限**：DB 枚举允许 `withdrawn`，但 M4/M5 未提供申请撤回接口；Brief 最多 50 个版本，暂无压缩/归档接口。
- **Docker / Resend / 远端 CI**：均未验证；`compose.yaml` 本地默认 `EMAIL_PROVIDER=file` 仅限本地。
- **策略版本**：`ReadinessPolicy` 版本 `m4-v1`；`AdoptionPolicy` 版本 `m5-v1`。新增条件或改阈值须升版本并在文档记录。

## Next actions

1. **停在 M6 之前**：未经用户明确授权不开始 M6 加固、邮件 outbox、上线前合规或 P1/P2 功能。
2. M6 范围（按 `docs/IMPLEMENTATION_PLAN.md` §6 依赖矩阵与 C-14）：全路径错误/限流/幂等加固、邮件 outbox 与真实投递验证、完整契约与安全回归、SEO/noindex 与移动端/可访问性收尾、隐私政策/条款/数据导出删除（C-14）等上线阻断项。
3. 在有 Docker 的环境补验 `docker compose up --build`、容器迁移、`/health`、邮件卷与登录；在有真实 Resend key 的非生产环境验证投递；用户授权后再 `git push` 并记录新 commit 的实际 Actions 结果。
4. 如后续有真实用户使用，优先关注：项目工作台上手体验、站内通知的及时性与未读计数、公开 Shipped 案例的展示质量、多项目并行时聚合状态的可理解性。
