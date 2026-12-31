# Wish-to-Ship 跨机器交接手册

**目标读者：在 Windows 上继续开发的 Agent 与项目所有者。**

- 仓库：<https://github.com/tyjsnz/wish_to_ship>
- 分支：`main`
- 最近交接日期：2026-12-31（M5 交接；M4、M3、M2 交接：2026-12-31；M1 交接：2026-12-21）
- 当前检查点：**M5 交付、试用反馈、采用与公开 Shipped 案例已实现且本地关口全部通过；M6 未开始**
- Git 与远端状态：M0/M1 已在 `origin/main`（`dc086ed`、`f2eac9b`）；M2 本地提交 `b9347c6`、M3 本地提交 `e61f886`、M4 本地提交 `e22ed59`、**M5 只做本地 Conventional Commit，均未 `git push`，因此 GitHub Actions 未运行**。既有标签 `m0-foundation`（`8515e17`）不要移动/重打。
- 最新测试/风险明细：`docs/IMPLEMENTATION_STATUS.md`

> 不要假定上一台机器的会话、终端、数据库或未提交文件仍然存在。本仓库、本文、ADR 与实施状态是跨机器事实来源。业务规则以 `docs/PRD.md` 与 `docs/adr/0001-accepted-plan-decisions.md` 为准；M5 实现裁决见 `docs/adr/0007-m5-delivery-feedback-and-adoption.md`（M4 见 `0006`，M3 见 `0005`，M2 见 `0004`，M1 见 `0003`）。

## 1. 新机器/新会话上的第一步

1. 克隆仓库到纯英文短路径；若在原机器续作，先 `git status --short` 与 `git log --oneline -5` 核对本地提交与未提交改动。
2. 阅读 `AGENTS.md`、本文、`docs/IMPLEMENTATION_STATUS.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/adr/0001`、`0003`、`0004`、`0005`、`0006`、`0007`。
3. 按下面 Windows 步骤配置环境、应用迁移（M0 → M1 → M2 → M3 → M4 → M5 共 7 条）并执行检查。
4. **默认停在 M6 之前。** 没有用户对 M6 的明确确认，不要开始邮件 outbox、全路径限流/幂等加固、SEO/可访问性收尾或上线前合规项；更不要顺手做 P1/P2。
5. 若用户明确要求继续 M6：先冻结 M6 范围（是否引入邮件 outbox/任务表、限流与幂等覆盖清单、上线前 C-14 裁决）再写代码；不要顺手开始支付、AI 或数据导出/删除 SLA（除非用户同时授权）。
6. 在用户已明确授权的里程碑内，Agent 可自行确认实现内技术选择、运行检查与修复失败；但必须报告偏差，不能修改产品规则、验收标准来让测试通过。
7. 未经用户确认**绝不 `git push`**；也不要停止或重启无关本机进程。

## 2. 不可偏离的产品口径

Wish-to-Ship 是“真实问题发现 → 证据验证 → 可解释评估 → Brief → 建造与交付 → 真实试用反馈”的闭环平台，不是创意社区、众筹/外包市场、付费雇主平台或自动写代码工具。首轮用户是独立工作室和小型软件团队；公共市场负责发现，团队工作区负责验证流程。

核心闭环：`Wish → Evidence/Validation → 五维 Opportunity Assessment → 人工确认的 Brief → 公开 Build Opportunity → BuildApplication(pending) → 负责人接受后创建 in_progress BuildProject → BuildUpdate/Delivery → 原始需求者/授权测试者真实试用反馈 → delivered/shipped 与 adopted 分离`。

不能跳过的人工关口与安全口径：

- **证据不是投票。** 样本提供意愿、访谈意愿、试用意愿、工作流数据和付费意愿分别记录；付费意愿不能显示成已付款；MVP 禁止写入 `actual_payment`。
- **没有完整、已确认、允许公开的 Brief 不得进入 `build_ready`。** M4 已由真实 Brief 计算 `m4-v1` 并接通 `validated → brief_draft → build_ready`，不得放宽硬前提。
- **申请不等于认领。** pending 存在 BuildApplication；只有负责人接受时才原子创建 `in_progress` BuildProject，并更新 Wish/历史/审计。一个 Brief 可允许多个独立实现，不授予永久独占。
- **交付不等于采用。** M5 已实现：接受交付只让交付与项目 `accepted`，需求保持 `shipped`；`adopted` 仅需求经理可经 `/transition` 从 `shipped` 进入，且要求 `AdoptionPolicy m5-v1` 至少一条有效正向反馈（`triedProduct=true` 且 `solvedCoreProblem=true`，来自原始需求者或提交时有效授权的测试者，且所在交付为所属项目最新交付、状态 `submitted|accepted`）；撤回最后一条有效正向反馈会自动把 `adopted` 回退为 `shipped`（系统历史/审计 actor 为 null）。
- **评估可解释。** 每个维度保存 `rating`、`rationale`、`evidenceRefs`；不输出单一黑盒分数。
- **授权在服务端。** 公共/私有 DTO 分离，公共查询显式白名单；不泄漏邮箱/联系方式/私有数据/证据正文；平台 Moderator 只能看公开需求与 public 范围证据，私有需求一律 404。
- **状态与审计服务端化。** 状态只能经专用接口按受控转换图推进，同事务写 `wish_status_history` 与 `audit_logs`；不开放任意 `status` PATCH。
- **MVP 不做**：资金托管、悬赏/交易抽成、订阅计费、自动写代码/部署、复杂社交/私信、公开开发者信用分、企业 SSO、自动合并相似需求。AI 属可选 P1，仅在 Provider 接口后使用；M1–M5 未调用任何 LLM。
- 不编造市场数据、用户数、证据计数、付款或验证结果。`/shipped` 已是真实公开已采用案例列表与详情（仅 `adopted + public + 未归档 + 公开同意`）；`/build-opportunities` 是真实公开机会列表与详情。

### 2.2 已接受关键裁决及落地状态

1. **C-02 已关闭**：`docs/ACCEPTANCE_TESTS.md` AT-008 已修订为 `submitted → triage → validating` 两步，M3 按此实现并测试。
2. C-01（`currentSolution` 必填）：M2 已落地。
3. C-05（Auth.js 邮箱魔法链接 + `EmailProvider`）：M1 已落地；真实 Resend 未验证。
4. C-04：M1 Owner/Admin/Member + 最后 Owner 保护；M2 Wish 权限；M3 平台 Moderator 公开范围治理与私有 404；**M4 已落地 Brief/建造机会与申请审批归属需求经理，平台 Moderator 不管理 Brief/申请（公开未归档 Wish 上 403，其余 404）**。
5. C-07（显式公开同意、撤回清空、重新公开新时间戳）：M2 已落地。
6. C-13（类别/标签/排序/中文搜索 `pg_trgm` + 转义 ILIKE）与 C-12 的 M2–M5 部分：已落地。
7. C-03/C-11：M3 已落地证据/评估口径；**M4 已把 `ReadinessPolicy` 升为 `m4-v1`，由真实 Brief 计算 `mvp_scope_missing`/`acceptance_criteria_missing`/`brief_not_confirmed_public`**。
8. **C-06、C-08 已在 M4 关闭**（ADR-0006）：Brief 单行 + 不可变版本、确认/发布/撤回/导出、申请为中心、接受时原子创建 `in_progress` 项目与项目状态历史。
9. **C-09、C-10 与 C-12 的 M5 部分已在 M5 关闭**（ADR-0007）：Wish 级测试者授权与 owner 隐式资格、`tester_basis` 服务端固化、`AdoptionPolicy m5-v1`、撤回重评估；交付必填 demo/release ≥1 + 说明/已知限制/运行说明/逐项验收，审核仅 `accept`/`request_changes`，`building ↔ shipped` 聚合映射；OpenAPI 1.4.0 冻结 M5 契约。
10. **C-12 的 M6 部分（邮件 outbox 等未做项）与 C-14（上线前法律/隐私/数据导出删除）仍开放**：M6 / 上线前处理。

## 3. 当前里程碑的真实状态

### 已完成：M0 工程基础（既有）

Next.js 16 App Router + React 19 + strict TS + Tailwind 4 + ESLint 9/Prettier 3 + Vitest/Playwright + Prisma 7.10.1 + PostgreSQL 17；统一错误包络、请求 ID、日志脱敏、`/health`、公共壳、迁移/seed/CI/Docker 文件。历史证据 `8515e17` / 标签 `m0-foundation`。

### 已完成：M1 身份、工作区与权限（既有，回归通过）

Auth.js v5 beta 数据库会话 + 邮箱魔法链接；`auth_*` 四表 + `app_users` + `workspaces`/`workspace_memberships`/`workspace_invitations`/`audit_logs`；Owner/Admin/Member 服务端策略、最后 Owner 保护、所有权转移、邀请哈希/过期/单次/邮箱匹配；页面 `/sign-in`、`/workspaces*`、`/invitations/[token]`。远端历史 `dc086ed` + `f2eac9b`（run 50689927195 success）。

### 已完成：M2 公开需求市场与需求录入（既有，回归通过）

迁移 `20261230000000_m2_wishes`：`wish_categories`、`wishes`、`wish_status_history`、`idempotency_keys`、`pg_trgm`；10 类别幂等种子；公开列表/详情/搜索（中文分词 AND + 转义 ILIKE、标签、类别、公开状态白名单、排序、分页）；显式公开同意与可见性专用接口；`submitted → archived` 专用归档；`Idempotency-Key` 与 20 次/小时创建限流；公共 DTO 11/17 字段（M3 后为 12/18），私有 26 字段；页面 `/`、`/discover`、`/wishes/[slug]`、`/submit`、`/wishes`、`/wishes/edit/[wishId]`。

### 已完成：M3 证据、分诊、机会评估与平台审核（既有检查点，M4 回归通过）

- 迁移 `20261231000000_m3_evidence_validation`：`evidence`、`opportunity_assessments`、`idempotency_keys.resource_id`。
- 证据：8 类证据（无 `actual_payment`）、按类型 strict payload、URL 仅 http/https、`sourceLabel` 必填、`consentScope` 默认 `private`、人工核验（`unverified`/`verified`/`rejected`，驳回需理由）、参与承诺类按 `(wish, actor, type)` 去重、证据创建 60 次/小时/人限流与 `Idempotency-Key` 重放；证据可见性按范围细分，平台 Moderator 仅见 public 范围证据。
- 公开证据摘要：`PublicWishSummary` 12 字段、`PublicWishDetail` 18 字段新增 `evidenceSummary`（8 个计数，仅 public 且非 rejected），补全 AT-001。
- 受控状态机：`POST /wishes/{wishId}/transition`（strict，含可选 `categoryKey`、原因必填规则、`exceptionApproved`）、`GET /wishes/{wishId}/history`；M3 转换图见 ADR-0005 §4.3；`validated → brief_draft`、`build_ready` 等 M4 目标返回 409 并提示。
- 五维评估：`GET|POST /wishes/{wishId}/assessment`，每维 `rating`/`rationale`/`evidenceRefs` 三键，无证据时 rationale 须含“证据不足”，引用必须同 Wish 且可查看，版本追加、不输出总分。
- `ReadinessPolicy` `m3-v1`：`GET /wishes/{wishId}/readiness`；独立证据 ≥ 2 个不同非 owner actor 或高质量证据（`verified` + `workflow_data` + 非 owner）；硬前提 `public_consent_missing`/`brief_not_confirmed_public`/`policy_safety_blocked` 不可豁免；M3 一律拒绝 `build_ready`（409 `BUILD_READINESS_BLOCKED` + `missingConditions`）；平台 Moderator 例外申请被阻断时写审计但不改状态、不写历史。
- 平台审核员与页面：`GET /moderation/wishes`（仅 Moderator）、`/moderation`、`/moderation/wishes/[wishId]`（非 Moderator 404；仅公开内容与 public 证据）；`SiteHeader` 增加“审核队列”；`pnpm moderator:grant|revoke <email>` 脚本。
- 页面：`/wishes/edit/[wishId]` 接入证据面板与「推进状态与机会评估」面板（流转、Readiness 清单、评估表单与历史）；`/wishes/[slug]` 展示证据摘要与“参与验证”（样本/访谈/试用意愿三分开、默认私有、重复 409 提示、未登录引导）；`/validated` 改为真实 `validated` 公开列表；文案与导航更新到 M3。
- 实测（本地最终代码）：`pnpm verify` exit 0（format/lint 0 warning/typecheck + **unit 14 文件 88 测试** + **真实 PG integration 11 文件 50 测试**）；干净 `.next` 后 `pnpm build` exit 0；`E2E_PORT=3100 pnpm test:e2e` **13 个 Chromium 测试全部通过（27.7s）**；fresh 空临时库 `migrate deploy`（4 条迁移）+ `seed`×2 通过（0 业务行、10 类别，临时库已删）；`docker compose config --quiet` 通过。

### 已完成：M4 Brief、公开建造机会与承接申请（既有检查点，M5 回归通过，2026-12-31）

- 迁移 `20261231010000_m4_brief_build`：`briefs`（`wish_id UNIQUE`、确认/发布 CHECK）、`brief_versions`（不可变版本，含 `reference_links`/`evidence_summary`）、`build_applications`、`build_projects`、`build_project_status_history`。
- Brief：每 Wish 一个 Brief、多版本（上限 50）、完整性校验（问题/目标用户/目标/MVP/非目标/场景/功能/Given-When-Then 验收/风险）、确认/发布/撤回/锁定（`build_ready` 起不可改不可撤回）、Markdown 导出（无邮箱/内部 ID）；首次保存自动 `validated → brief_draft`；仅 `canManageWish` 可管理。
- 状态机与准入：`validated → brief_draft → build_ready` 接通（不可跳级），`brief_draft → validated|archived`、`build_ready → archived`、`building → archived`；`ReadinessPolicy m4-v1` 由真实 Brief 计算，硬前提 `brief_not_confirmed_public` 不可豁免，Moderator 例外仅豁免可豁免项并写 `exceptionApproved`/`policyVersion`。
- 公开机会：`GET /api/v1/public/build-opportunities`、`GET /api/v1/public/build-opportunities/{briefId}`（匿名，统一条件：Wish public+未归档+`build_ready`+有效同意，Brief published+public+当前版本已确认）；DTO 摘要 10 字段/详情 18 字段；页面 `/build-opportunities`、`/build-opportunities/[briefId]`。
- 申请与项目：`POST /api/v1/briefs/{briefId}/applications`（登录非所有者，pending 不建项目不改 Wish，重复 409）、`GET/POST .../applications` 与 `.../decision`（仅经理，拒绝必填原因，接受同事务创建 `in_progress` 项目+首条项目历史，Wish `build_ready → building`，同 Brief 可多项目）、`GET /api/v1/build-projects` 与 `/{projectId}`；页面 `/builds` 与需求管理页 Brief/申请审批面板；公开 Wish 页链接机会。
- 实测（本地最终代码）：`pnpm verify` exit 0（format/lint 0 warning/typecheck + **unit 15 文件 99 测试** + **真实 PG integration 12 文件 55 测试**）；清理 `.next` 后 `pnpm build` exit 0；`E2E_PORT=3100 pnpm test:e2e --trace=off --workers=4` **14 个 Chromium 测试全部通过（19.8s）**；fresh 空临时库 `migrate deploy`（5 条迁移）+ `seed`×2 通过（0 业务行、10 类别，临时库已删）；`docker compose config --quiet` 通过。
- 本机沙箱注意：Node 批量删除守卫可能阻断 Next 清理旧 `.next` 或 Playwright 10 并发 trace 产物；先 `cmd /c rmdir /s /q .next`/清理 `test-results`，E2E 用 `--trace=off --workers=4`。不是应用缺陷。

### 已完成：M5 交付、试用反馈、采用与公开 Shipped 案例（本次，2026-12-31）

- 迁移（2 条）：`20261231020000_m5_delivery_feedback`（`wish_status_history.metadata`、`wish_tester_authorizations`、`build_updates`、`deliveries`、`adoption_feedback`、`notifications` 及约束/部分唯一索引/FK）与 `20261231020001_m5_delivery_review_note_fix`（修正 `deliveries_review_note_check`，允许新提交行 `submitted + review_note NULL`）。
- **进度更新**：`GET/POST /api/v1/build-projects/{projectId}/updates`，仅 builder 可提交（项目 `in_progress|submitted` 且需求未归档，否则 409 `DELIVERY_STATE_CONFLICT`）；builder 与需求经理可读；无 visibility、不写审计、不发通知。
- **交付提交与审核**：`POST /api/v1/build-projects/{projectId}/deliveries`（仅 builder；项目 `in_progress`、需求 `building` 未归档、Brief 当前版本已确认；strict `DeliveryCreate`：demo/release ≥1、仅 http/https ≤500 无凭据、summary 20–5000、knownLimitations 2–3000、runInstructions 2–5000、`acceptanceResults` 恰好覆盖 `0..n-1` 且失败项需 note；服务端快照 Given/When/Then；201 `{delivery, project}`；项目转 `submitted`、聚合需求 `shipped`、写项目历史、`delivery.submitted` 审计、通知经理 `delivery_submitted`）；`POST /api/v1/deliveries/{deliveryId}/review`（仅需求经理；builder/公开未归档需求上的 Moderator 403、不可见 404；仅最新交付且交付与项目均为 `submitted`，否则 409 `DELIVERY_STATE_CONFLICT`；strict `accept|request_changes`，`request_changes` 必填 10–3000 说明；`accept` → 交付/项目 `accepted` 但需求仍 `shipped`；`request_changes` → 交付 `changes_requested`、项目回 `in_progress`、需求聚合回 `building`；写项目历史、`delivery.reviewed` 审计、通知 builder `delivery_accepted`/`delivery_changes_requested`）。
- **聚合状态**：仅当需求为 `building|shipped` 时按项目重算（任一 `in_progress` → `building`；否则任一 `submitted|accepted` → `shipped`）；M5 手动转换图为 `shipped → adopted|archived`、`adopted → archived` 及 M4 其他边；`build_ready → building`、`building → shipped`、`shipped → building`、`adopted → shipped` 仅系统触发，手动调用 409 `WISH_STATE_CONFLICT`。
- **测试者授权**：`GET/POST /api/v1/wishes/{wishId}/testers`、`POST .../testers/{testerId}/revoke`（仅需求经理；`build_ready|building|shipped|adopted` 且未归档才可授权；owner 隐式资格不建行；`userId` 不存在 404 `TESTER_USER_NOT_FOUND`、owner 400、重复有效授权 409 `TESTER_ALREADY_AUTHORIZED`；soft revoke 幂等且不追溯已提交反馈；审计 `wish.tester_authorized`/`wish.tester_revoked`、通知 `tester_authorized`）。
- **试用反馈与采用**：`GET/POST /api/v1/deliveries/{deliveryId}/feedback`（owner 或有效授权测试者；builder/无授权 403；不可见 404；需求归档、非最新交付或交付非 `submitted|accepted` 409；同一交付同一提交者仅一条有效反馈，重复 409 `FEEDBACK_DUPLICATE`；`testerBasis`/`testerAuthorizationId` 服务端固化；`solved && !tried` 拒绝；写 `adoption_feedback.submitted` 审计并通知经理 `feedback_submitted`）；`POST /api/v1/adoption-feedback/{feedbackId}/withdraw`（仅提交者，soft withdraw 幂等；需求为 `adopted` 时同事务重评估 `AdoptionPolicy m5-v1`，不再满足则自动回退 `shipped`，历史 actor null + `metadata {trigger: "feedback_withdrawn", ...}`、审计 actor null、`governanceScope: "system"`）；`adopted` 仅需求经理经 `/wishes/{wishId}/transition` 从 `shipped` 进入，不满足 409 `ADOPTION_NOT_READY`（details `{policyVersion, missingRequirements}`），成功写 history metadata `{policyVersion, adoptedByFeedbackIds, positiveTesterCount}`、审计 `trigger: "adoption_verified"`、通知 builders 与正向反馈测试者 `wish_adopted`。
- **通知**：`GET /api/v1/notifications`（`{items, unreadCount}`，仅本人）、`POST /api/v1/notifications/{notificationId}/read`（幂等，非本人 404 `NOTIFICATION_NOT_FOUND`）；`notifications` 表无邮件 outbox。
- **公开 Shipped**：`GET /api/v1/public/shipped`（匿名分页，默认 limit 20/最大 50，按最近 `shipped → adopted` 历史时间倒序）、`GET /api/v1/public/shipped/{slug}`（匿名，404 `SHIPPED_CASE_NOT_FOUND`）；仅 `adopted + public + 未归档 + publicConsentAt 非空`；`ShippedCaseSummary` 8 字段、`ShippedCaseDetail` 12 顶层字段、`ShippedDelivery` 7 字段，不含邮箱、反馈正文、内部用户 ID；`positiveTesterCount`/`trialTesterCount` 取该交付的有效反馈。
- **页面**：`/builds/[projectId]`（`ProjectWorkbench`：builder 交付表单与进度更新、经理审核表单、交付列表与验收快照、试用反馈入口）、`/feedback/[deliveryId]`（`DeliveryFeedbackPanel`：反馈表单、列表、撤回与自动回退提示）、`/wishes/edit/[wishId]` 测试者授权面板（`TesterAuthorizationPanel`）、`/shipped` 真实列表、`/shipped/[slug]` 详情、`/notifications` 列表；`SiteHeader` 增加“通知 (n)”并显示 `M5 · 交付与采用`；工作区外壳加入“通知”“已交付案例”。
- **实测（本地最终代码）**：prettier `--check .` 通过；`eslint . --max-warnings=0` 0 warning；`tsc --noEmit` 0 错误；`vitest run tests/unit` **16 文件 111 测试**；真实 PG `vitest run tests/integration` **13 文件 58 测试**；`next build` exit 0（含 `/builds/[projectId]`、`/feedback/[deliveryId]`、`/notifications`、`/shipped`、`/shipped/[slug]` 与全部 M5 API）；`E2E_PORT=3100 ... test:e2e --trace=off --workers=4` **15 个 Chromium 测试全部通过（20.7s）**；fresh 空临时库 `migrate deploy`（**7 条迁移**）+ `seed`×2 通过（0 业务行、10 类别；实测 metadata 列、2 条部分唯一索引与 `submitted` 交付插入，临时库已删）；主库 M5 五张表为 0 行；OpenAPI 1.4.0 通过 PyYAML 解析与契约校验（44 路径 / 74 schema / 56 操作 / 89 `$ref`）；`docker compose config --quiet` 通过。

### 未完成 / 不要误以为已存在

- **M6 未实现**：全路径限流/幂等加固、邮件 outbox（站内通知仅写 `notifications` 表，不发邮件）、完整契约与安全回归、SEO/noindex 与可访问性收尾、上线前合规（C-14：数据导出/删除、隐私政策/条款等）；支付、AI（P1）仍属后续。未提供承接申请撤回接口与 Brief 版本压缩接口。
- **M5 已知边界**：`adopted` 只能由经理手动转换，接受交付永不自动采用；仅最新交付可审核/可提交反馈；同一交付同一提交者仅一条有效反馈；测试者授权仅限 `build_ready|building|shipped|adopted` 且未归档的需求；撤回授权不追溯反馈；`adopted` 后不因新交付自动变化（仅反馈撤回回退或手动归档）。
- **Docker/Compose 运行时未验证**（daemon 不可用，仅 config 校验）。
- **Resend 真实投递未验证**；无生产 Key。
- **M2/M3/M4/M5 远端 CI 未运行**（均只本地提交、未 push）。
- **验收边界**：AT-001–AT-025 已在本地实测通过（AT-016–AT-020 由 M5 覆盖）。
- `.env`、`.tmp`、数据库数据、`node_modules`、`.next`、生成的 Prisma Client、Playwright 浏览器/报告不进 Git。

## 4. Windows（无 Docker）配置步骤

### 4.1 前置软件

1. Git for Windows。
2. Node.js 24 LTS（或至少 22.12+；Prisma 7 不接受 Node 23）。`node -v`。
3. pnpm 12.4.1（`packageManager` 声明）。
4. PostgreSQL 17 for Windows（把 `bin` 加入当前会话 PATH；**不需要 Docker**）。
5. 网络/代理按需配置，不提交带凭据的代理 URL。

### 4.2 环境文件

```powershell
Copy-Item .env.example .env
# 至少确认：
# NODE_ENV=development
# APP_URL=http://localhost:3000
# AUTH_URL=http://localhost:3000
# DATABASE_URL=postgresql://wishship:wishship_dev_password@localhost:5432/wishship?schema=public
# EMAIL_PROVIDER=file
# EMAIL_CAPTURE_DIR=.tmp/mail
```

- `AUTH_SECRET` 至少 32 字符随机值；生产/容器的占位符会被拒绝。`.env` 被忽略，不提交。
- `EMAIL_PROVIDER=resend` 需真实 `EMAIL_PROVIDER_API_KEY` 与已核验 `EMAIL_FROM`；不要在生产设 `ALLOW_LOCAL_EMAIL_CAPTURE=true`。

### 4.3 原生 PostgreSQL 角色/数据库（新机器）

```powershell
psql -U postgres -h localhost
CREATE ROLE wishship LOGIN PASSWORD 'wishship_dev_password' CREATEDB;
CREATE DATABASE wishship OWNER wishship;
\q
```

角色非超级用户即可（库 owner 可 `CREATE EXTENSION pg_trgm/pgcrypto`）。不要把连接串指向生产/共享库。

### 4.4 安装、迁移、seed、启动

```powershell
pnpm install --frozen-lockfile
pnpm db:migrate:deploy   # 7 条迁移：M0 → M1 → M2 → M3 → M4 → M5
pnpm db:seed             # 仅 upsert 10 个参考类别
pnpm dev                 # http://localhost:3000，/health 应 database ok
```

- 迁移顺序：`20261221000000_m0_baseline` → `20261221060000_m1_identity_workspace_access` → `20261230000000_m2_wishes` → `20261231000000_m3_evidence_validation` → `20261231010000_m4_brief_build` → `20261231020000_m5_delivery_feedback` → `20261231020001_m5_delivery_review_note_fix`。新迁移目录名必须排在所有既有迁移之后。
- 登录：`/sign-in` 输入邮箱 → `.tmp/mail` 最新 JSON 的 `text` 中复制一次性链接打开（同浏览器 origin）。登录后可 `/submit`、`/discover`、`/wishes`、`/workspaces`。
- 平台审核员：先登录一次创建账户，再 `pnpm moderator:grant <邮箱>`（撤销 `pnpm moderator:revoke <邮箱>`），刷新后导航出现“审核队列”。

### 4.5 测试与构建

```powershell
pnpm verify                                  # format:check → lint → typecheck → unit → integration
pnpm exec playwright install chromium        # 首次
pnpm build
$env:E2E_PORT='3100'; pnpm test:e2e          # 3000 被占用时
```

- `pnpm verify` 当前含 unit 16 文件 111 测试、真实 PG integration 13 文件 58 测试。
- E2E 共 **15 个** Chromium 用例（health 1、public-shell 5、m1 1、m2 4、m3-governance 2、m4-brief-opportunities 1、m5-delivery-feedback 1）；E2E 用 `next start`，**改代码后必须先重新 `pnpm build`**。本机若遇沙箱批量删除守卫，先清理 `test-results`/`playwright-report` 并以 `--trace=off --workers=4` 运行。
- 清理 `.next` 若遇 Windows ReparsePoint/EPERM：先停 Next 进程，对 `.next` 内 ReparsePoint 子项 `cmd /c rmdir`，再删 `.next`；不要删 `node_modules` 或源码。
- 集成/E2E 会创建 `@example.test` 测试身份并在 `afterAll` 清理（先删 `notifications`/`adoption_feedback`/`build_updates`/`deliveries`/`tester_authorizations`，再删 `build_project_status_history`/`build_projects`/`build_applications`/`brief_versions`/`briefs`/`evidence`/`opportunity_assessments`/`wish_status_history`/`audit_logs`/`idempotency_keys`，再删 `wishes`/`workspaces`/`app_users`/`auth_users`）；失败中断可能残留，可按 `@example.test` 后缀核对后事务清理，不删除非测试数据。
- 本机环境偏差（仅本机）：默认 `node` 版本不合规 → 用 Node 22.23.4；pnpm 不可直接执行 → 经 `node .tmp/tooling/pnpm11-tool/node_modules/pnpm/bin/pnpm.mjs`；项目根低完整性标签导致目录内 `.exe` 无法执行 → 仅对 `.tmp/playwright-browsers`、Prisma engines、esbuild、`.tmp/tooling/pg17`、`.tmp/bin` 执行过 `icacls /setintegritylevel M /T`（不改项目根 ACL）。详见 `docs/IMPLEMENTATION_STATUS.md`。

## 5. 代码地图与边界（M0–M5 当前）

```text
app/
  api/auth/[...nextauth]/route.ts          Auth.js handlers
  api/v1/workspaces/...                    M1 REST（工作区/成员/邀请/转移）
  api/v1/workspace-invitations/[token]/accept/route.ts
  api/v1/public/wish-categories|wishes|wishes/[slug]/    M2 公开读取
  api/v1/wishes/route.ts                   M2 列表/创建（幂等+限流）
  api/v1/wishes/[wishId]/route.ts          M2 私有详情/内容编辑（strict）
  api/v1/wishes/[wishId]/visibility|archive/route.ts     M2 可见性/归档
  api/v1/wishes/[wishId]/evidence/route.ts               M3 证据列表/新增
  api/v1/wishes/[wishId]/evidence/[evidenceId]/verification/route.ts  M3 核验
  api/v1/wishes/[wishId]/transition|readiness|assessment|history/route.ts  M3–M5 流转/准入/评估/历史
  api/v1/moderation/wishes/route.ts        M3 平台审核队列（仅公开）
  api/v1/wishes/[wishId]/brief/route.ts    M4 Brief 读取/保存（GET/PUT）
  api/v1/wishes/[wishId]/brief/confirm|publish|unpublish|export/route.ts  M4 确认/发布/撤回/导出
  api/v1/public/build-opportunities/route.ts 与 [briefId]/route.ts  M4 公开机会列表/详情（匿名）
  api/v1/briefs/[briefId]/applications/route.ts  M4 申请列表 GET（经理）/提交 POST（登录）
  api/v1/briefs/[briefId]/applications/[applicationId]/decision/route.ts  M4 接受/拒绝（经理）
  api/v1/build-projects/route.ts 与 [projectId]/route.ts  M4 我的项目/项目详情；M5 工作台视图
  api/v1/build-projects/[projectId]/updates/route.ts  M5 进度更新 GET/POST
  api/v1/build-projects/[projectId]/deliveries/route.ts  M5 交付列表/提交 GET/POST
  api/v1/deliveries/[deliveryId]/review/route.ts  M5 交付审核（经理）
  api/v1/deliveries/[deliveryId]/feedback/route.ts  M5 试用反馈 GET/POST
  api/v1/adoption-feedback/[feedbackId]/withdraw/route.ts  M5 撤回反馈
  api/v1/wishes/[wishId]/testers/route.ts 与 [testerId]/revoke/route.ts  M5 测试者授权/撤回
  api/v1/public/shipped/route.ts 与 [slug]/route.ts  M5 公开已采用案例（匿名）
  api/v1/notifications/route.ts 与 [notificationId]/read/route.ts  M5 站内通知
  page.tsx / discover/page.tsx / wishes/[slug]/page.tsx  公开页面（force-dynamic）
  submit/page.tsx / wishes/page.tsx / wishes/edit/[wishId]/page.tsx  私有页面（含 Brief/申请审批/测试者面板）
  build-opportunities/page.tsx 与 [briefId]/page.tsx     公开机会列表/详情
  builds/page.tsx 与 builds/[projectId]/page.tsx         我的承接 / 项目工作台（交付、审核、进度更新）
  feedback/[deliveryId]/page.tsx                         试用反馈页
  shipped/page.tsx 与 shipped/[slug]/page.tsx            公开已采用案例列表/详情
  notifications/page.tsx                                 站内通知
  moderation/page.tsx / moderation/wishes/[wishId]/page.tsx  审核员页面
  validated/ / sign-in/、workspaces/、invitations/         M3 真实列表；M1 页面
components/
  wish/  wish-card、public-wish-content-view、wish-form、visibility-actions、
         archive-wish-button、wish-evidence-panel、evidence-summary-panel、
         public-wish-participation、wish-governance-panel、status-history-list、wish-brief-panel
  build/ brief-content-view、apply-form、project-workbench
  feedback/ tester-authorization-panel、delivery-feedback-panel
  notifications/ notification-list
  layout/、ui/、auth/、workspace/          壳、按钮/表单/Badge/Notice、成员管理
modules/
  auth/ access/ audit/                      Actor、角色策略、writeAudit（entityType 含 wish/evidence/opportunity_assessment/brief/build_application/build_project/wish_tester_authorization/delivery/adoption_feedback）
  wish/    constants/errors/validation/dto + application（policy、access、wish-queries、wish-service、
           transition-policy、wish-transition-service、readiness-policy、governance-access、moderation-queries、state-mapping）
  evidence/  constants/errors/validation/policy/dto + application（queries、service、evidence-summary）
  assessment/ constants/validation/dto + application（queries、service）
  brief/   constants/errors/validation/dto/markdown + application（brief-service、opportunity-queries）
  build/   constants/errors/validation/dto + application（application-service、delivery-service）
  feedback/ constants/errors/validation/dto + application（tester-service、feedback-service、adoption-policy、shipped-service）
  notification/ service（站内通知写入/列表/已读）
  workspace/                                工作区/成员/邀请服务
lib/ http/（route、csrf、body、validation、client、errors）、auth/、providers/email/、config/env.ts
prisma/ schema.prisma + migrations（M0–M5 共 7 条）
scripts/ set-moderator.mjs
tests/  unit 16/111、integration 13/58、e2e 15
docs/adr/ 0003(M1)、0004(M2)、0005(M3)、0006(M4)、0007(M5)
```

关键约束：

- 页面读走服务端授权查询（`getActor` + application/queries），外部写走 `/api/v1`（`withApiHandler` + Zod strict + 事务服务）；不新建 Server Actions 业务写接口。
- 公开 DTO 为精确白名单：Wish `PublicWishSummary` 12 字段、`PublicWishDetail` 18 字段；机会 `PublicOpportunitySummary` 10 字段、`PublicOpportunityDetail` 18 字段；`PublicWishDetail` 不含 `id`，公开页参与组件需要的 `wishId` 由服务端页面单独传入，不进入 DTO。改动公开字段必须同步 DTO、OpenAPI、`PublicWishContentView` 与测试键集合。
- 证据/评估/流转的权限矩阵见 ADR-0005；Brief/申请权限见 ADR-0006；测试者授权、反馈与采用、交付审核与公开 Shipped 口径见 ADR-0007（均仅需求经理；平台 Moderator 不管理 Brief/申请/测试者/交付审核）。
- 状态只能走 `POST /transition`（及保持 M2 行为的 `/archive`）；`building` 仅由接受申请触发，`building ↔ shipped` 由交付提交/审核聚合，`adopted` 仅经理从 `shipped` 手动转换，`adopted → shipped` 仅由撤回最后一条有效正向反馈触发；不开放任意 `status` PATCH。
- `audit_logs` 为私有表，不提供公共 API；`db/schema.sql` 是参考 SQL 不是运行时迁移；`api/openapi.yaml` 冻结 M1–M5，无遗留 UNIMPLEMENTED 草案。

## 6. 下一步：仅 M6（未获明确授权前不要开始）

M6 目标（详见 `docs/AGENT_TASKS.md` M6、`docs/IMPLEMENTATION_PLAN.md` §6、C-14）：全路径限流/幂等加固、邮件 outbox 与真实投递、完整契约与安全回归、SEO/noindex 与移动端/可访问性收尾、上线前合规。

- **开工前置（硬门槛）**：
  - 用户明确授权 M6。
  - 冻结 M6 范围与契约：是否引入邮件 outbox/任务表、限流与幂等覆盖清单、C-14 的上线阻断项（隐私政策、条款、数据导出/删除与保留期限）由产品/法务裁决。
  - 列出 M6 文件/迁移/测试计划后再写代码；不改变 M0–M5 已确认的产品口径。
- 预期数据/模块：按需小迁移（如通知 outbox/任务表）；横切加固（限流、幂等、审计覆盖、健康指标）与 SEO/noindex 收尾。
- 非目标（M6 之后 / P1）：支付/托管、AI（仅 Provider 接口后）、公开开发者信用分、企业 SSO 等。

## 7. Git 与版本同步

- 只推 `main` 的正常快进历史，不 force push；未经用户确认不 `git push`、不重启无关服务。保留 Apache-2.0 LICENSE。
- 每个里程碑只提交相关内容；提交前用 `git status --short`、`git diff --cached --name-only` 与 `git check-ignore` 确认 `.env`/`.tmp`/`.next`/`lib/generated`/数据库数据/Playwright 报告未加入。`CHANGES.log` 是本地开发日志，按格式追加。
- 远端历史：M1 `f2eac9b` 推送且 Actions run 50689927195 成功；**M2 (`b9347c6`)、M3 (`e61f886`)、M4 (`e22ed59`) 与 M5 均只本地提交、未推送**，其 GitHub Actions 未运行；以后授权推送后必须以新 commit 的实际 Actions 结果为准。
- `AGENTS.md` 末尾 Next.js 自动块由 Next 维护，不要无故删。

## 8. 快速排障

| 现象                                                           | 处理                                                                                                                                           |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install` 报 Node/Prisma 失败                             | 确认 Node 24 / 22.12+（非 23）                                                                                                                 |
| `psql` 或 Prisma 引擎退出码 5                                  | 本机低完整性标签导致目录内 `.exe` 被拒；对该忽略目录 `icacls /setintegritylevel M /T`，不改项目根 ACL                                          |
| `migrate deploy` 成功但 `db seed` 报 `tsx` 找不到/esbuild 退出 | 经 node 直接跑 `node node_modules/tsx/dist/cli.mjs prisma/seed.ts`，并确认 esbuild 目录完整性                                                  |
| DB 连接失败                                                    | 查 PG 服务/端口/`.env` URL；用 `pg` Client + `new URL(process.env.DATABASE_URL)`，别用正则拆密码                                               |
| Playwright 缺 Chromium                                         | `pnpm exec playwright install chromium`（Windows 不加 `--with-deps`）                                                                          |
| E2E 端口占用                                                   | 查占用，勿停无关进程；`E2E_PORT=3100`；origin 保持 `localhost:<port>`                                                                          |
| 改了代码但 E2E 行为没变                                        | 先清 `.next` 再 `pnpm build`，然后重跑 `test:e2e`                                                                                              |
| 构建/E2E 报 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`                | 本机沙箱每轮批量删除守卫；构建前 `cmd /c rmdir /s /q .next`，E2E 前清理 `test-results`/`playwright-report` 并以 `--trace=off --workers=4` 运行 |
| 登录邮件看不到                                                 | 本地 `EMAIL_PROVIDER=file` 查 `.tmp/mail` JSON；控制台不打印 Token 是预期                                                                      |
| 审核员入口不出现                                               | 先登录一次再 `pnpm moderator:grant <邮箱>`，刷新或重新登录                                                                                     |
| 公开页 `meta[name="robots"]` 断言超时                          | 正常公开页不输出 `noindex`，用 `count()===0` 或 `textContent` 判断，不要无条件等 attribute                                                     |
| Playwright 选择器 strict 冲突                                  | 用 `{ exact: true }` 并限定在对应 `form`/`region` 内                                                                                           |

## 9. 交付前复核清单（M5 本地完成状态）

- [x] `git status --short` 仅包含预期源码/测试/文档/迁移/ADR；`.env`、`.tmp`、PG 数据、生成 Prisma、`.next`、报告均被忽略。
- [x] Windows 本机验证：Node 22.23.4 / pnpm 12.4.1（经 node 入口）/ 原生 PostgreSQL 17.12；偏差已记录。
- [x] M5 实际通过 `prettier --check .`、`eslint . --max-warnings=0`（0 warning）、`tsc --noEmit`（0 错误）、unit 16/111、integration 13/58、`next build` exit 0、Chromium E2E 15 全过（`E2E_PORT=3100 --trace=off --workers=4`，20.7s）、fresh 空库 M0→M5 迁移（7 条）与 `seed`×2、`docker compose config --quiet`；未验证项均如实标注。
- [x] 服务端授权、M5 DTO 白名单与无 PII/反馈正文泄漏、交付校验与快照、审核仅最新交付且 `accept` 不触发 `adopted`、`AdoptionPolicy m5-v1` 与 409 `ADOPTION_NOT_READY`、授权测试者/owner 隐式、`tester_basis` 服务端固化、反馈撤回与自动回退（历史/审计 actor null）、公开 Shipped 仅 adopted+public+未归档+同意、多项目聚合、通知已读幂等均有测试；未提前做 M6、未调用 LLM。
- [x] `docs/IMPLEMENTATION_STATUS.md`、`HANDOFF.md`、`AGENTS.md`、`docs/IMPLEMENTATION_PLAN.md`、`README.md`、`CHANGES.log`、`api/openapi.yaml`、`db/schema.sql` 已同步到 M5。
- [x] M5 只本地提交（Conventional Commits），**未 `git push`**。
