# 开发规划：M5 交付、试用反馈与采用闭环

- 日期：2026-12-31
- 授权依据：用户“继续 M5，先出 C-09 和 C-10 的 ADR 草案”，随后对 ADR-0007 D1–D6 回复“按建议全部通过”。
- 上位约束：`docs/PRD.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/ACCEPTANCE_TESTS.md`（AT-016–AT-020）、ADR-0001、ADR-0006、ADR-0007。

## 目标

1. 测试者授权：Wish 经理可查看候选（`trial_opt_in` 证据参与者）并显式授权/撤回测试者；原始需求者（`owner_user_id`）隐式具备测试者资格；`wish_tester_authorizations` 留痕。
2. 进度更新：`in_progress`/`submitted` 项目的 Builder 可提交进度（`build_updates`），Builder 与 Wish 经理可读。
3. 交付提交与审核：Builder 提交交付（demo/release 至少一个 http/https 地址 + 说明 + 已知限制 + 运行说明 + 逐项验收结果）；经理 `accept` 或 `request_changes`（后者必填说明）；`building ↔ shipped` 聚合规则；接受交付不改变 Wish 为 `adopted`。
4. 试用反馈与 `adopted`：owner 或有效授权测试者提交/撤回反馈（服务端固化 `tester_basis`，不接受自报授权）；经理 `POST /transition` → `adopted` 需 `AdoptionPolicy m5-v1` 满足并记录反馈引用；撤回最后一条有效正向反馈时自动 `adopted → shipped`。
5. 公开 Shipped 案例 `/shipped`、`/shipped/[slug]` 与匿名 API（仅授权字段、聚合计数、不含测试者身份/反馈正文）。
6. 站内通知（交付提交、审核结果、收到反馈、进入 `adopted`）与 `/notifications`；页面/导航/文档/契约同步到 M5。

## 非目标（M6 及以后）

- 支付/托管、30 天回访（LOOP-004）、分析集成（LOOP-005）、建造者信誉分、AI、自动超时提醒/`stalled/reopened/cancelled/withdrawn` 项目状态、交付 `reject` 独立终态、反馈编辑/讨论、测试者邮件邀请、Brief 修改、平台审核 M5 内容、邮件 outbox 与真实 Resend 验收、`git push`。

## 数据与迁移

- 迁移 `20261231020000_m5_delivery_feedback`：
  - `wish_tester_authorizations`（`wish_id`, `tester_user_id`, `granted_by`, `granted_at`, `note`, `revoked_at`, `revoked_by`, `revoke_reason`；CHECK 撤回一致性；部分唯一 `(wish_id, tester_user_id) WHERE revoked_at IS NULL`）。
  - `build_updates`（`build_project_id`, `author_user_id`, `status_label`, `body`, `created_at`；body trim 5–5000）。
  - `deliveries`（`build_project_id`, `submitted_by`, `brief_version`, `demo_url`, `release_url`, `source_url`, `documentation_url`, `summary`, `known_limitations`, `run_instructions`, `acceptance_results`, `status ∈ submitted|accepted|changes_requested`, `reviewed_by`, `review_note`, `reviewed_at`, `created_at`；CHECK：demo/release 至少一个；审核字段一致性；`changes_requested` 时 review_note 10–3000）。
  - `adoption_feedback`（`delivery_id`, `wish_id`, `submitted_by`, `tester_basis`, `tester_authorization_id`, `tried_product`, `solved_core_problem`, `continued_use_intent`, `feedback`, `created_at`, `withdrawn_at`, `withdrawal_reason`；CHECK basis/授权一致性、`NOT (solved AND NOT tried)`；部分唯一 `(delivery_id, submitted_by) WHERE withdrawn_at IS NULL`）。
  - `notifications`（`recipient_user_id`, `event_type`, `title`, `body`, `target_type`, `target_id`, `read_at`, `created_at`）。
  - `ALTER TABLE wish_status_history ADD COLUMN metadata JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object')`。
- Prisma 模型：`WishTesterAuthorization`、`BuildUpdate`、`Delivery`、`AdoptionFeedback`、`Notification` 及反向关系；`WishStatusHistory.metadata`；重新生成 `lib/generated/prisma`。

## 模块与文件

- `modules/build/` 扩展：`constants.ts`（新状态/限制/标签）、`errors.ts`（DELIVERY_* / TESTER_* / FEEDBACK_* / ADOPTION_NOT_READY 等）、`validation.ts`（updates/delivery/review/tester/feedback/withdraw schema 与 URL 校验）、`dto.ts`（DeliveryDto、BuildUpdateDto、BuildProjectStatusHistoryItem、AdoptionFeedbackDto、WishTesterDto、TesterPanelView）、`application/delivery-service.ts`、`application/update-service.ts`。
- `modules/feedback/` 新建：`constants.ts`、`errors.ts`、`validation.ts`、`dto.ts`、`application/tester-service.ts`、`application/feedback-service.ts`、`application/adoption-policy.ts`。
- `modules/wish/`：`transition-policy.ts` 升为 M5 图（系统触发 vs 手动）、`wish-transition-service.ts`（adopted 校验/记录反馈引用/Moderator 403）、`state-mapping.ts`（聚合规则，供交付/审核/反馈服务复用）、`constants.ts` 状态指引文案。
- `modules/notification/` 新建：`service.ts`（`createNotification`、列表、未读数、标记已读）。
- API（`/api/v1`）：
  - `GET/POST /wishes/{wishId}/testers`、`POST /wishes/{wishId}/testers/{testerId}/revoke`
  - `POST/GET /build-projects/{projectId}/updates`
  - `POST/GET /build-projects/{projectId}/deliveries`
  - `POST /deliveries/{deliveryId}/review`
  - `POST /deliveries/{deliveryId}/feedback`、`GET /deliveries/{deliveryId}/feedback`
  - `POST /adoption-feedback/{feedbackId}/withdraw`
  - `GET /public/shipped`、`GET /public/shipped/{slug}`
  - `GET /notifications`、`POST /notifications/{notificationId}/read`
  - 扩展 `POST /wishes/{wishId}/transition`（`adopted`、`shipped/archived` 等）。
- 页面/组件：
  - `app/builds/[projectId]/page.tsx`（Builder/经理查看项目、进度、交付、审核、反馈入口）；`app/builds/page.tsx` 项目卡片链接到详情。
  - `app/shipped/page.tsx` 重写为真实案例列表；新增 `app/shipped/[slug]/page.tsx`；`components/build/shipped-case.tsx` 或页面内组件。
  - `app/notifications/page.tsx`；`SiteHeader` 通知入口/未读数与徽标更新到 `M5 · 交付与采用`；`WorkspaceShell` 移除“交付 · M5”占位。
  - 需求管理页：`WishBriefPanel` 扩展或新增 `WishDeliveryPanel`（交付列表/审核、测试者授权、反馈查看）；`/builds/[projectId]` 提供进度提交、交付提交、测试者反馈表单。
  - `components/build/project-workbench.tsx`（builder/manager 操作）、`components/build/feedback-form.tsx` 等。
- 契约/文档：`api/openapi.yaml` 1.4.0、`db/schema.sql`、`docs/IMPLEMENTATION_STATUS.md`、`HANDOFF.md`、`AGENTS.md`、`README.md`、`CHANGES.log`。

## 测试计划

- 单元：新 schema（交付地址/验收清单覆盖/URL 协议与凭据、审核决定、反馈 `tried=false+solved=true` 拒绝、strict 拒绝 `isAuthorizedTester`）；`m5-v1` 策略条件；Wish/项目聚合映射；DTO 键集合与公开 Shipped 白名单；M5 转换图（系统/手动）。
- 集成（真实 PG）：
  - 测试者：候选来自 `trial_opt_in`、owner 隐式、经理授权/撤回/重复/非经理 403、非授权者反馈 403、请求带 `isAuthorizedTester` 400。
  - 交付：必填字段/地址/验收清单缺项/失败项无说明 400；提交后项目 `submitted`、Wish `shipped`（含多项目聚合：其他项目 `in_progress` 时保持 `building`）；`accept` → 项目 `accepted`、Wish 不变；`request_changes` → 项目 `in_progress`、Wish 回 `building`；非 Builder 403、非经理审核 403/404。
  - 反馈与 `adopted`：无反馈/负向/未试用/已撤回/`changes_requested` 交付均 409 `ADOPTION_NOT_READY`；有效正向反馈后经理成功 `adopted`，历史 `metadata.adoptedByFeedbackIds` 与审计含引用；Moderator/Builder 尝试 403；撤回最后正向反馈自动 `adopted → shipped` 并写系统历史/审计；`withdraw` 非提交者 403。
  - Shipped 公开：仅 `adopted` 公开未归档出现，列表/详情字段白名单、不含测试者/反馈正文/邮箱；回退后立即隐藏。
  - 通知：交付/审核/反馈/`adopted` 生成站内通知，已读幂等。
  - 回归：M1–M4 既有断言更新（`shipped`/`adopted` 提示文案），其余继续通过。
- E2E：M4 主链路后延伸 M5：builder 提交进度与交付 → owner 看到 Wish「已交付」与通知 → 经理接受交付、授权测试者 → 测试者（tester）提交正向反馈 → 经理转 `adopted` → `/shipped` 匿名可见案例；负向反馈/无反馈被拒绝；未授权用户不能反馈。
- 全量：`pnpm verify`、`pnpm build`、`E2E_PORT=3100 pnpm test:e2e --trace=off --workers=4`、fresh 库 6 条迁移 + `db:seed`×2、测试后主库残留检查。

## 风险与缓解

- 迁移外键多为 RESTRICT（`submitted_by`/`reviewed_by`/`author_user_id`/`granted_by`/`revoked_by`/`tester_user_id`），测试夹具与 E2E `afterAll` 必须按 `notifications → adoption_feedback → deliveries → build_updates → wish_tester_authorizations → build_project_status_history → build_projects → ...` 顺序清理。
- 聚合状态映射必须由单一函数计算并在同一事务调用，避免多处条件漂移；所有状态变化都写历史与审计。
- `m5-v1` 有效正向反馈的“当前最新交付”判定用 `(created_at DESC, id DESC)`，与交付服务保持一致。
- 不改 M0–M4 规则口径；新增错误码统一 `BUILD_ACTION_FORBIDDEN`/`WISH_ACTION_FORBIDDEN`/特定 404，不泄漏私有资源存在性。
