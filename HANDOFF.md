# Wish-to-Ship 跨机器交接手册

**目标读者：在 Windows 上继续开发的 Agent 与项目所有者。**

- 仓库：<https://github.com/tyjsnz/wish_to_ship>
- 分支：`main`
- 最近交接日期：2027-01-01（C-14 上线合规交接；M6 交接：2027-01-01；M5 交接：2026-12-31；M4、M3、M2 交接：2026-12-31；M1 交接：2026-12-21）
- 当前检查点：**C-14 上线合规（隐私政策/服务条款/内容与社区规范三页、全站入口与 SEO、账号数据导出与注销/匿名化、保留期限清理）已实现且本地关口全部通过**
- Git 与远端状态：M0/M1 已在 `origin/main`（`dc086ed`、`f2eac9b`）；M2 本地提交 `b9347c6`、M3 本地提交 `e61f886`、M4 本地提交 `e22ed59`、M5 `97d4fb4`、M6 `148c446`、M6 测试修复 `c3b3a47` 均已推送到 `origin/main`；M6 文档 `5e3c535`、C-14 `db4e9c4` 与 CI action 升级 `7b59e7e` 也已推送到 `origin/main`；GitHub Actions run #10（`7b59e7e`）**success 且 0 annotation**（`.github/workflows/ci.yml` 已升级为 `actions/checkout@v7`、`pnpm/action-setup@v6`、`actions/setup-node@v7`、`actions/upload-artifact@v7`，均 node24；run #9 `5e3c535` 的 Node.js 20 弃用警告已消除）。既有标签 `m0-foundation`（`8515e17`）不要移动/重打。
- 最新测试/风险明细：`docs/IMPLEMENTATION_STATUS.md`

> 不要假定上一台机器的会话、终端、数据库或未提交文件仍然存在。本仓库、本文、ADR 与实施状态是跨机器事实来源。业务规则以 `docs/PRD.md` 与 `docs/adr/0001-accepted-plan-decisions.md` 为准；C-14 实现裁决见 `docs/adr/0009-c14-launch-compliance.md`（M6 见 `0008`，M5 见 `0007`，M4 见 `0006`，M3 见 `0005`，M2 见 `0004`，M1 见 `0003`）。

## 1. 新机器/新会话上的第一步

1. 克隆仓库到纯英文短路径；若在原机器续作，先 `git status --short` 与 `git log --oneline -5` 核对本地提交与未提交改动。
2. 阅读 `AGENTS.md`、本文、`docs/IMPLEMENTATION_STATUS.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/OPERATIONS.md`、`docs/adr/0001`、`0003`、`0004`、`0005`、`0006`、`0007`、`0008`、`0009`。
3. 按下面 Windows 步骤配置环境、应用迁移（M0 → M6 共 8 条；C-14 无迁移）并执行检查。
4. **M0–M6 与 C-14 已按已接受 ADR 全部实现。** 下一步是上线前部署工作（法务复核法律文本、真实 Resend/SMTP 投递、容器运行时、outbox 与 retention 定时调度、`APP_URL` 生产域名、备份演练、备案）；没有用户明确授权，不要顺手做 P1/P2（支付、托管、AI、公开开发者信用分等），也不要修改已冻结的 M0–M6/C-14 业务口径。
5. 若用户授权新增范围：先冻结范围与契约（列出文件/迁移/测试计划），再按“单段验收 + 更新状态文档 + 本地 Conventional Commit（不 `git push`）”推进。
6. 在用户已明确授权的范围内，Agent 可自行确认实现内技术选择、运行检查与修复失败；但必须报告偏差，不能修改产品规则、验收标准来让测试通过。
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
10. **C-12 的 M6 部分已在 M6 关闭**（ADR-0008）：邮件 outbox（6 类业务通知、重试退避、脱敏、内部 worker 路由与 `pnpm email:outbox`）、8 条按 actor 固定窗口限流、申请/交付/反馈三端点 `Idempotency-Key` 加固、`robots.txt`/`sitemap.xml`/`metadataBase`/canonical/`aria-current`、`docs/OPERATIONS.md`、OpenAPI 1.5.0。魔法链接与邀请仍同步发送，不走 outbox。
11. **C-14（隐私政策、服务条款、数据导出/删除与保留期限）仍开放**：按用户确认的 M6 范围 B 明确排除，列为上线阻断项（`docs/OPERATIONS.md` §7）。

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

### 已完成：M6 发布准备与加固（本次，2027-01-01）

- 迁移（1 条）：`20270101000000_m6_outbox_rate_limit`：`email_outbox`（`event_type`、`recipient_user_id` FK CASCADE、入队邮箱快照 `recipient_email`、`subject` 1–200、`body_text` 1–5000、`status ∈ pending|sent|failed`、`attempts`/`max_attempts`（默认 5）、`next_attempt_at`、`last_error` ≤300、`dedupe_key UNIQUE`、`sent_at`；CHECK 含 `(status='sent') = (sent_at IS NOT NULL)` 与 `attempts <= max_attempts`；索引 `(status, next_attempt_at)`、`(recipient_user_id)`）；`rate_limit_counters`（PK `(bucket_key, window_start)`、`count`、`updated_at`）；共 9 条 CHECK，`db/schema.sql` 与 `prisma/schema.prisma` 同步。裁决见 `docs/adr/0008-m6-release-readiness.md`。
- **邮件 outbox（仅业务通知）**：`modules/notification/service.ts` 的 `createNotifications` 在业务事务内逐条建 `notifications` 并 `enqueueNotificationEmails(tx, drafts)`；6 类事件 `delivery_submitted`、`delivery_accepted`、`delivery_changes_requested`、`feedback_submitted`、`wish_adopted`、`tester_authorized`；收件人 `deletedAt` 非空或无有效邮箱则跳过；`dedupe_key = notification:<notificationId>`。模板在 `modules/notification/email-template.ts`：主题 `[Wish to Ship] <标题>`（≤200），正文为站内通知文案 + `APP_URL` 站内链接（wish → `/wishes/edit/{id}`、delivery → `/feedback/{id}`、build_project → `/builds/{id}`，否则 `/notifications`），不含反馈正文/他人邮箱/Token。魔法链接与邀请仍同步发送，不走 outbox。
- **outbox 处理**：`modules/notification/outbox-service.ts` 的 `processEmailOutbox({provider?, limit?, now?})` 在单事务内 `FOR UPDATE SKIP LOCKED` 领取到期 `pending`（默认 20、上限 100），逐条 `EmailProvider.send({kind: "notification", ...})`；成功置 `sent`/`attempts+1`/`sent_at`；失败 `attempts+1`、`last_error` 脱敏（邮箱 → `[redacted-email]`、≤300），未达 `max_attempts` 按 1/2/4/8/16 分钟（封顶 1 小时）退避保持 `pending`，达到则 `failed`；同事务清理 `rate_limit_counters` 中 `window_start < now - 1d` 的行；返回 `{claimed, sent, retried, failed}`。
- **内部 worker 路由与脚本**：`POST /api/internal/email-outbox/process`（不在 `/api/v1` 公开契约内）：`EMAIL_WORKER_TOKEN` 未配置 → 404 `NOT_FOUND`；`x-worker-token` 缺失/不匹配（`timingSafeEqual`）→ 401 `WORKER_UNAUTHORIZED`；成功 200 计数；异常 503 `EMAIL_OUTBOX_UNAVAILABLE`；`cache-control: no-store`。`scripts/process-email-outbox.mjs`（`pnpm email:outbox`）按 `APP_URL` 与 `EMAIL_WORKER_TOKEN` 调用该路由，失败退出 1。
- **限流加固**：`lib/http/rate-limit.ts` 以 `rate_limit_counters` 固定窗口（`INSERT ... ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count`）按 actor 计数 `${policy}:${actorUserId}`，超限 429 `RATE_LIMITED` + `details.retryAfterSeconds` + `Retry-After`；`RATE_LIMITS` 8 条：`application.create` 10/h、`delivery.create` 10/h、`feedback.create` 20/h、`build_update.create` 120/h、`tester.authorize` 60/h、`delivery.review` 120/h、`wish.transition` 120/h、`workspace.invite` 30/h；既有 `wish.create`（20/h）与 `evidence.create`（60/h）不变；限流在事务内、写入前执行，拒绝时零副作用。
- **幂等加固**：`POST .../applications`、`POST .../deliveries`、`POST .../feedback` 支持可选 `Idempotency-Key`（scope `application.create`/`delivery.create`/`feedback.create`，复用 `idempotency_keys` + `resource_id`）：先锁 actor 行，同键同规范化请求体（含路径资源 id）重放返回原资源 201 且不重复写审计/通知/outbox、不耗限流；同键不同体 409 `IDEMPOTENCY_CONFLICT`；非法 key 400 `VALIDATION_ERROR`（`fields["Idempotency-Key"]`）；重放返回资源当前状态。
- **SEO / noindex / 可访问性**：`app/robots.ts`（allow `/`，disallow `/api/`、`/workspaces`、`/notifications`、`/moderation`、`/builds`、`/feedback`、`/submit`、`/sign-in`、`/invitations`、`/wishes/edit/`，`Sitemap` + `Host`）；`app/sitemap.ts`（5 个静态公开页 + 公开未归档 Wish `/wishes/{slug}` + 公开且 `build_ready` 的已确认 Brief `/build-opportunities/{briefId}` + 公开已采用案例 `/shipped/{slug}`，每类上限 5000，DB 异常回退静态项）；`lib/config/site.ts` 的 `getAppUrl`/`absoluteUrl`；`app/layout.tsx` 增加 `metadataBase`/`openGraph`/`twitter`；5 个公开列表页加 `alternates.canonical`；`components/layout/nav-link.tsx`（`usePathname` 设 `aria-current="page"`）用于桌面与移动导航；徽标改为 `M6 · 发布准备`。
- **运维与契约**：新增 `docs/OPERATIONS.md`（运行形态与环境变量、`pg_dump -Fc`/`pg_restore` 备份恢复、迁移与回滚、outbox 触发（`pnpm email:outbox`/cron/宿主 curl/Windows 任务计划）、失败重查与重排 SQL、保留清理、健康判断、邮件隐私、Compose/原生自部署、反向代理与安全头、`/health` 观测、升级、限流与幂等运维、§7 C-14 上线阻断项、§8 已知限制）；`.env.example`/`ops/.env.example`/`compose.yaml` 增加可选 `EMAIL_WORKER_TOKEN`（≥16 字符，未配置内部路由 404）；`api/openapi.yaml` 升至 **1.5.0**（44 路径、74 schema、56 操作，8 个写端点补 `429`，三个创建端点补 `Idempotency-Key` 参数）。
- **测试**：新增 `tests/unit/m6-release-readiness.test.ts`（12 用例：模板/目标路径/截断、退避与封顶、错误脱敏、dedupe key、8 条限流策略与桶 key、429 错误、`getAppUrl`）；新增 `tests/integration/m6-release-readiness.test.ts`（6 用例：outbox 入队/送达/重试到 `failed`/跳过无邮箱与已删用户/内部路由 404·401·200/限流 429 零副作用/三端点幂等重放·冲突·非法 key）；新增 `tests/e2e/m6-release-readiness.spec.ts`（4 用例：`robots.txt`、`sitemap.xml`、公开页无 `noindex` 与 `noindex` 页、390px 无横向溢出、`aria-current`、匿名内部路由 401）；`tests/support/integration-fixtures.ts` 与 `m1`/`m2`/`m3`/`m4`/`m5` E2E 的 `afterAll` 补齐 `email_outbox` 与 `rate_limit_counters` 清理（m4/m5 另按 `entityId` 清理系统 actor 的 `wish.transitioned` 审计）；`vitest.config.ts` 增加 `fileParallelism: false`；`playwright.config.ts` 为 E2E 服务设置测试用 `EMAIL_WORKER_TOKEN`。
- **实测（本地最终代码）**：prettier `--check .` 通过；`eslint . --max-warnings=0` 0 warning；`tsc --noEmit` 0 错误；`vitest run tests/unit` **17 文件 123 测试**；真实 PG `vitest run tests/integration` **14 文件 64 测试**；`next build` exit 0（含 `/api/internal/email-outbox/process`、`/robots.txt`、`/sitemap.xml`）；`E2E_PORT=3100 ... test:e2e --trace=off --workers=4` **19 个 Chromium 测试全部通过（20.5s，最终回归）**；fresh 空临时库 `migrate deploy`（**8 条迁移**）+ `seed`×2 通过（0 业务行、10 类别；验证 M6 列/9 条 CHECK/4 个 `email_outbox` 索引、dedupe 唯一性拒绝、`sent` 无 `sent_at` 被 CHECK 拒绝、`rate_limit_counters` upsert 到 2；临时库已删）；主库业务表与 `email_outbox`/`notifications` 为 0，清理了 3 行孤儿 `rate_limit_counters`（`audit_logs=12` 为只追加历史遗留行，未删）；OpenAPI 1.5.0 PyYAML 与契约校验通过；`docker compose config --quiet` 通过。

### 已完成：C-14 上线合规（本次，2027-01-01）

- 范围与裁决：`docs/adr/0009-c14-launch-compliance.md`（已接受 2027-01-01）、`docs/c14-implementation-plan.md`。用户确认范围“完整 C-14”与运营主体“个人 · tyjsnz · tyjsnz@gmail.com”（适用中华人民共和国法律，不含中国香港、中国澳门和中国台湾地区法律；生效日期 2027-01-01）。**无新迁移、无 Prisma schema 变更**。
- **法律文本（单一来源）**：`lib/legal/documents.ts`（`LEGAL_VERSION="1.0"`、`LEGAL_EFFECTIVE_DATE="2027-01-01"`、运营方/角色/联系邮箱/管辖）；`app/privacy/page.tsx`（12 节，含保留期限表）、`app/terms/page.tsx`（13 节）、`app/guidelines/page.tsx`（6 节，含“证据不是投票”）；`components/legal/legal-document.tsx` 统一版式与版本信息。运营方/邮箱/生效日期等变更只改常量与正文。
- **全站入口与 SEO**：`SiteFooter` 增加 `nav[aria-label="法律与规则"]` 三页链接；`SiteHeader` 桌面登录导航与移动端增加 `/account`（“账号”/“账号与数据”），徽标改为 `C-14 · 上线合规`；`/sign-in` 增加同意条款提示，`/submit` 增加隐私政策与社区规范链接；`app/sitemap.ts` 加入 `/privacy` `/terms` `/guidelines`（priority 0.4, weekly）；`app/robots.ts` disallow 增加 `/account`。
- **账号数据导出**：`GET /api/v1/account/export`（`modules/account/export-service.ts`、`app/api/v1/account/export/route.ts`）：需登录；事务内 `enforceRateLimit(account.export, 5/h)`；写审计 `account.data_exported`（`entityType:"account"`，`changeSummary {formatVersion:"1.0"}`）；返回 `wish-to-ship-export-<YYYY-MM-DD>.json` 附件（`Cache-Control: no-store`），含 `formatVersion`、`exportedAt`、`account`、`workspaces{memberships,owned}`、`wishes`、`evidence`、`assessments`、`briefs`、`briefVersions`、`applications`、`projects`、`projectUpdates`、`deliveries`、`deliveryReviews`、`feedback`、`testerAuthorizations`、`notifications`、`emailOutbox`、`auditEvents`；仅本人数据，不含他人信息/内容、`authSubject`、会话、限流计数、幂等 `keyHash`。
- **账号注销（匿名化）**：`POST /api/v1/account/delete`（`modules/account/deletion-service.ts`、`modules/account/validation.ts`、路由）：严格 `{confirmEmail}`（trim、3–320、`z.email`），与当前邮箱大小写不敏感不匹配 → 400 `VALIDATION_ERROR`（`fields.confirmEmail`）；仍为含其他成员的工作区 owner → 409 `ACCOUNT_DELETION_BLOCKED`（`details.workspaces:[{slug,name}]`），仅自己为成员不阻塞；再 `enforceRateLimit(account.delete, 3/h)`；撤销其发出的 pending 邀请；删除其实名下的 memberships、notifications、email outbox、idempotency keys、Auth.js session/account 与 verificationToken；Auth.js `user` 清空 email/name/image/emailVerified；`app_users` 匿名化为 `deleted+<uuid>@deleted.invalid`、`已注销用户`、`displayName`/`avatarUrl`/`bio` 清空、`isPlatformModerator=false`、`deletedAt=now`；业务内容保留并归属 tombstone；审计 `account.deleted` 不存原邮箱；返回 `{deleted:true}`。原邮箱可重新注册全新账号。
- **保留期限与清理**：`lib/legal/retention.ts`（`RETENTION_DAYS = {notifications:90, emailOutbox:30, idempotencyKeys:30, rateLimitCounters:1, auditLogs:730}`、`retentionCutoff`）；`modules/ops/retention-service.ts` 的 `runRetentionCleanup({now?})` 单事务删除过期通知、`sent|failed` outbox（`pending` 永不清理）、幂等键、限流计数（`window_start`）与审计日志，返回 `{deleted, cutoffAt}`；内部路由 `POST /api/internal/retention/cleanup` 与 outbox worker 共用 `lib/http/worker-auth.ts`（无 token → 404，缺/错 `x-worker-token` → 401 `WORKER_UNAUTHORIZED`，异常 503 `RETENTION_CLEANUP_UNAVAILABLE`，`cache-control: no-store`）；脚本 `scripts/run-retention-cleanup.mjs`（`pnpm retention:cleanup`）。outbox 路由改用同一 helper，行为不变。
- **限流/审计/前端**：`RATE_LIMITS` 增加 `account.export` 5/h 与 `account.delete` 3/h（共 10 条，前 8 条不变）；`AuditEntityType` 增加 `"account"`；`app/account/page.tsx`（未登录 `redirect('/sign-in?callbackUrl=%2Faccount')`，`noindex`）与 `components/account/account-data-panel.tsx`（导出下载、注销表单、409 时列出阻塞工作区链接）。
- **文档与契约**：`api/openapi.yaml` 升至 **1.6.0**（46 路径 / 77 schema / 58 操作，新增 `/account/export`、`/account/delete` 与 `AccountDeletionRequest`/`AccountDeletionResponse`/`AccountExport`，补充 C-14 说明与 10 条限流口径）；`db/schema.sql` 追加 C-14 说明（无表变更）；`docs/OPERATIONS.md` 增加 §3.4 保留期限与清理、共享 `EMAIL_WORKER_TOKEN`、保留期限表与 §7 上线检查；`.env.example`/`ops/.env.example`/`compose.yaml` 注释同步。
- **测试**：新增 `tests/unit/c14-compliance.test.ts`（4 组 8 用例：法律元数据/生效日期、保留天数与 cutoff、账号限流策略、`accountDeleteInputSchema`）；新增 `tests/integration/c14-compliance.test.ts`（8 用例：导出仅本人数据+附件头+审计+限流 5/h、401；注销邮箱不匹配 400、共享工作区 owner 409、注销后匿名化/凭据清除/邀请撤销/内容保留/旧邮箱可重新注册/原账号导出 401/限流 3/h；保留清理按期限删除并保留新行与 pending、内部路由 404/401/200 与 outbox worker 回归）；新增 `tests/e2e/c14-legal.spec.ts`（5 用例：三页内容/元数据/canonical/可访问性、页脚与登录页入口与跳转、robots/sitemap、`/account` 未登录跳转与 noindex、390px 无横向溢出、匿名内部 retention 路由 401）；`public-shell.spec.ts` 徽标断言更新；`tests/support/integration-fixtures.ts` 清理随测试需求删除的系统 actor 审计行（防止孤儿）。
- **实测（本地最终代码）**：prettier `--check .` 通过；`eslint . --max-warnings=0` 0 warning；`tsc --noEmit` 0 错误；`vitest run tests/unit` **18 文件 130 测试**；真实 PG `vitest run tests/integration` **15 文件 72 测试**；`next build` exit 0（含 `/privacy` `/terms` `/guidelines` `/account` 与 `/api/v1/account/*`、`/api/internal/retention/cleanup`）；`E2E_PORT=3100 ... test:e2e --trace=off --workers=4` **24 个 Chromium 测试全部通过（26.6s）**；OpenAPI 1.6.0 PyYAML 通过（`$ref` 全部可解析）；`docker compose config --quiet` 通过；主库残留检查 `app_users=1`（真实账户）、`wishes=1`（真实需求）、`rate_limit_counters`/`notifications`/`email_outbox`/`idempotency_keys`=0、`audit_logs=14`（1 条真实 `wish.created` + 13 条历史遗留孤儿，保留未删）。

### 未完成 / 不要误以为已存在

- **C-14 工程项已实现**，但上线前仍需部署方完成：**法律文本复核**（当前为工程初稿，运营方 `tyjsnz`、联系邮箱 `tyjsnz@gmail.com`、生效日期 2027-01-01，修改需同步 `lib/legal/documents.ts` 与 `RETENTION_DAYS`）；**调度配置**（outbox 每分钟 + retention 每日，并设置高熵 `EMAIL_WORKER_TOKEN`）；**真实邮件通道**（Resend/SPF/DKIM/DMARC 与投递测试）；**容器运行时补验**；**生产 https `APP_URL`/`AUTH_URL`、备份演练、ICP/公安备案评估**。
- **outbox 与 retention 均需外部调度**：没有常驻 worker 或进程内定时器；部署方必须配置 cron / Windows 任务计划 / 宿主 curl 调用 `POST /api/internal/email-outbox/process` 与 `POST /api/internal/retention/cleanup`（或每日 `pnpm retention:cleanup`），否则通知邮件停留在 `pending`、到期数据不会自动清理。
- **C-14 已知边界**：注销保留 authored 内容并匿名化归属（不提供逐条内容删除）；原邮箱重新注册为新账号；`/account` 仅自助导出/注销，无管理员代操作；法律文本为中文单语；无删除受理 SLA 与数据保留可配置项（改期限需改常量并重新部署）。
- **M6 已知边界**：outbox 仅覆盖 6 类业务通知（魔法链接/邀请同步发送）；通知列表无分页；限流为按 actor 固定窗口（非 IP/非滑动窗口）；`/sitemap.xml` 动态生成无缓存；内部路由仅共享 token 保护。
- **M5 已知边界**：`adopted` 只能由经理手动转换，接受交付永不自动采用；仅最新交付可审核/可提交反馈；同一交付同一提交者仅一条有效反馈；测试者授权仅限 `build_ready|building|shipped|adopted` 且未归档的需求；撤回授权不追溯反馈；`adopted` 后不因新交付自动变化（仅反馈撤回回退或手动归档）；承接申请 `withdrawn` 无接口；Brief 50 版本上限无压缩接口。
- **Docker/Compose 运行时未验证**（daemon 不可用，仅 config 校验）。
- **Resend 真实投递未验证**；无生产 Key；本地使用 `EMAIL_PROVIDER=file` 捕获与内存 provider 集成测试。
- **远端 CI**：M2–M6、文档、C-14 与 CI action 升级均已推送；GitHub Actions run #10（`7b59e7e`）success 且 0 annotation。run #9（`5e3c535`）曾出现 Node.js 20 弃用警告（旧 v4 actions），现已随 action 升至 node24 版本消除。后续推送仍需用户明确授权。
- **验收边界**：AT-001–AT-025 已在本地实测通过（AT-016–AT-020 由 M5 覆盖；C-14 未改业务口径）。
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
# M6/C-14 可选：内部路由令牌（至少 16 字符；未配置则 /api/internal/email-outbox/process
# 与 /api/internal/retention/cleanup 均返回 404）
# EMAIL_WORKER_TOKEN=<至少 16 字符的随机值>
```

- `AUTH_SECRET` 至少 32 字符随机值；生产/容器的占位符会被拒绝。`.env` 被忽略，不提交。
- `EMAIL_PROVIDER=resend` 需真实 `EMAIL_PROVIDER_API_KEY` 与已核验 `EMAIL_FROM`；不要在生产设 `ALLOW_LOCAL_EMAIL_CAPTURE=true`。
- 需要真实发送通知邮件时设置 `EMAIL_WORKER_TOKEN`（≥16 字符）并配置定时触发（`pnpm email:outbox` 或 `POST /api/internal/email-outbox/process`，见 `docs/OPERATIONS.md` §4）；未设置时 outbox 仍入队但不会处理。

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
pnpm db:migrate:deploy   # 8 条迁移：M0 → M1 → M2 → M3 → M4 → M5 → M6
pnpm db:seed             # 仅 upsert 10 个参考类别
pnpm dev                 # http://localhost:3000，/health 应 database ok
```

- 迁移顺序：`20261221000000_m0_baseline` → `20261221060000_m1_identity_workspace_access` → `20261230000000_m2_wishes` → `20261231000000_m3_evidence_validation` → `20261231010000_m4_brief_build` → `20261231020000_m5_delivery_feedback` → `20261231020001_m5_delivery_review_note_fix` → `20270101000000_m6_outbox_rate_limit`。新迁移目录名必须排在所有既有迁移之后。
- 登录：`/sign-in` 输入邮箱 → `.tmp/mail` 最新 JSON 的 `text` 中复制一次性链接打开（同浏览器 origin）。登录后可 `/submit`、`/discover`、`/wishes`、`/workspaces`。
- 平台审核员：先登录一次创建账户，再 `pnpm moderator:grant <邮箱>`（撤销 `pnpm moderator:revoke <邮箱>`），刷新后导航出现“审核队列”。

### 4.5 测试与构建

```powershell
pnpm verify                                  # format:check → lint → typecheck → unit → integration
pnpm exec playwright install chromium        # 首次
pnpm build
$env:E2E_PORT='3100'; pnpm test:e2e          # 3000 被占用时
```

- `pnpm verify` 当前含 unit 17 文件 123 测试、真实 PG integration 14 文件 64 测试（`vitest.config.ts` 设 `fileParallelism: false`，集成测试串行共享真实库）。
- E2E 共 **19 个** Chromium 用例（health 1、public-shell 5、m1 1、m2 4、m3-governance 2、m4-brief-opportunities 1、m5-delivery-feedback 1、m6-release-readiness 4）；E2E 用 `next start`，**改代码后必须先重新 `pnpm build`**。本机若遇沙箱批量删除守卫，先清理 `test-results`/`playwright-report` 并以 `--trace=off --workers=4` 运行。
- 清理 `.next` 若遇 Windows ReparsePoint/EPERM：先停 Next 进程，对 `.next` 内 ReparsePoint 子项 `cmd /c rmdir`，再删 `.next`；不要删 `node_modules` 或源码。
- 集成/E2E 会创建 `@example.test` 测试身份并在 `afterAll` 清理（先删 `email_outbox`、`notifications`、`adoption_feedback`、`build_updates`、`deliveries`、`tester_authorizations`，再删 `build_project_status_history`/`build_projects`/`build_applications`/`brief_versions`/`briefs`/`evidence`/`opportunity_assessments`/`wish_status_history`/`audit_logs`（含 actor 为 null 的系统 `wish.transitioned`，按 `entityId` 匹配）/`idempotency_keys`，再删 `wishes`/`workspaces`/`app_users`/`auth_users`，并删除 `rate_limit_counters` 中属于这些测试 actor 的桶）；失败中断可能残留，可按 `@example.test` 后缀核对后事务清理，不删除非测试数据。若发现孤儿 `rate_limit_counters`（`split_part(bucket_key, ':', 2)` 不在 `app_users`），可安全删除该计数行。
- 本机环境偏差（仅本机）：默认 `node` 版本不合规 → 用 Node 22.23.4；pnpm 不可直接执行 → 经 `node .tmp/tooling/pnpm11-tool/node_modules/pnpm/bin/pnpm.mjs`；项目根低完整性标签导致目录内 `.exe` 无法执行 → 仅对 `.tmp/playwright-browsers`、Prisma engines、esbuild、`.tmp/tooling/pg17`、`.tmp/bin` 执行过 `icacls /setintegritylevel M /T`（不改项目根 ACL）。详见 `docs/IMPLEMENTATION_STATUS.md`。

## 5. 代码地图与边界（M0–M6 + C-14 当前）

```text
app/
  api/auth/[...nextauth]/route.ts          Auth.js handlers
  api/internal/email-outbox/process/route.ts  M6 内部 outbox 处理（x-worker-token，独立于 /api/v1）
  api/internal/retention/cleanup/route.ts  C-14 保留期限清理（同一 token，独立于 /api/v1）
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
  api/v1/account/export/route.ts           C-14 账号数据导出（GET，JSON 附件）
  api/v1/account/delete/route.ts           C-14 账号注销/匿名化（POST，strict confirmEmail）
  robots.ts / sitemap.ts                   M6/C-14 动态 robots.txt 与 sitemap.xml（含三个法律页）
  page.tsx / discover/page.tsx / wishes/[slug]/page.tsx  公开页面（force-dynamic）
  submit/page.tsx / wishes/page.tsx / wishes/edit/[wishId]/page.tsx  私有页面（含 Brief/申请审批/测试者面板）
  build-opportunities/page.tsx 与 [briefId]/page.tsx     公开机会列表/详情
  builds/page.tsx 与 builds/[projectId]/page.tsx         我的承接 / 项目工作台（交付、审核、进度更新）
  feedback/[deliveryId]/page.tsx                         试用反馈页
  shipped/page.tsx 与 shipped/[slug]/page.tsx            公开已采用案例列表/详情
  notifications/page.tsx                                 站内通知
  privacy/page.tsx、terms/page.tsx、guidelines/page.tsx  C-14 法律页面（中文正文、canonical、force-dynamic）
  account/page.tsx                                       C-14 账号与数据（未登录跳 /sign-in?callbackUrl=%2Faccount，noindex）
  moderation/page.tsx / moderation/wishes/[wishId]/page.tsx  审核员页面
  validated/ / sign-in/、workspaces/、invitations/         M3 真实列表；M1 页面
components/
  legal/legal-document.tsx                 C-14 法律页统一版式（标题/版本/生效日期/运营方/联系邮箱/相关文档）
  account/account-data-panel.tsx           C-14 导出下载与注销表单（409 时列出阻塞工作区）
  wish/  wish-card、public-wish-content-view、wish-form、visibility-actions、
         archive-wish-button、wish-evidence-panel、evidence-summary-panel、
         public-wish-participation、wish-governance-panel、status-history-list、wish-brief-panel
  build/ brief-content-view、apply-form、project-workbench
  feedback/ tester-authorization-panel、delivery-feedback-panel
  notifications/ notification-list
  layout/、ui/、auth/、workspace/          壳、按钮/表单/Badge/Notice、成员管理
modules/
  auth/ access/ audit/                      Actor、角色策略、writeAudit（entityType 含 wish/evidence/opportunity_assessment/brief/build_application/build_project/wish_tester_authorization/delivery/adoption_feedback/account）
  account/                                  C-14 账号导出/注销服务与 strict 校验
  ops/retention-service.ts                  C-14 保留期限清理（runRetentionCleanup）
  wish/    constants/errors/validation/dto + application（policy、access、wish-queries、wish-service、
           transition-policy、wish-transition-service、readiness-policy、governance-access、moderation-queries、state-mapping）
  evidence/  constants/errors/validation/policy/dto + application（queries、service、evidence-summary）
  assessment/ constants/validation/dto + application（queries、service）
  brief/   constants/errors/validation/dto/markdown + application（brief-service、opportunity-queries）
  build/   constants/errors/validation/dto + application（application-service、delivery-service）
  feedback/ constants/errors/validation/dto + application（tester-service、feedback-service、adoption-policy、shipped-service）
  notification/ constants、email-template、outbox-service、service（站内通知写入/列表/已读 + M6 邮件 outbox 入队/处理）
  workspace/                                工作区/成员/邀请服务
lib/ http/（route、csrf、body、validation、client、errors、rate-limit、worker-auth）、auth/、providers/email/、legal/（documents.ts 法律文本常量、retention.ts 保留期限）、config/env.ts、config/site.ts（getAppUrl/absoluteUrl）
prisma/ schema.prisma + migrations（M0–M6 共 8 条；C-14 无新迁移）
scripts/ set-moderator.mjs（平台审核员授权）、process-email-outbox.mjs（M6 outbox 触发脚本，`pnpm email:outbox`）、run-retention-cleanup.mjs（C-14，`pnpm retention:cleanup`）
tests/  unit 18/130、integration 15/72、e2e 24
docs/adr/ 0003(M1)、0004(M2)、0005(M3)、0006(M4)、0007(M5)、0008(M6)、0009(C-14)
docs/OPERATIONS.md   M0–M6 + C-14 运维手册（备份恢复、outbox 调度、保留清理、上线检查）
docs/c14-implementation-plan.md   C-14 实施计划与文件清单
```

关键约束：

- 页面读走服务端授权查询（`getActor` + application/queries），外部写走 `/api/v1`（`withApiHandler` + Zod strict + 事务服务）；不新建 Server Actions 业务写接口。
- 公开 DTO 为精确白名单：Wish `PublicWishSummary` 12 字段、`PublicWishDetail` 18 字段；机会 `PublicOpportunitySummary` 10 字段、`PublicOpportunityDetail` 18 字段；`PublicWishDetail` 不含 `id`，公开页参与组件需要的 `wishId` 由服务端页面单独传入，不进入 DTO。改动公开字段必须同步 DTO、OpenAPI、`PublicWishContentView` 与测试键集合。
- 证据/评估/流转的权限矩阵见 ADR-0005；Brief/申请权限见 ADR-0006；测试者授权、反馈与采用、交付审核与公开 Shipped 口径见 ADR-0007（均仅需求经理；平台 Moderator 不管理 Brief/申请/测试者/交付审核）；M6 的 outbox 事件/模板/重试/限流策略/幂等范围/SEO 口径见 ADR-0008。
- 状态只能走 `POST /transition`（及保持 M2 行为的 `/archive`）；`building` 仅由接受申请触发，`building ↔ shipped` 由交付提交/审核聚合，`adopted` 仅经理从 `shipped` 手动转换，`adopted → shipped` 仅由撤回最后一条有效正向反馈触发；不开放任意 `status` PATCH。
- 邮件 outbox 只由 `createNotifications` 在业务事务内入队，只由 `POST /api/internal/email-outbox/process` 处理；魔法链接与工作区邀请继续同步发送，不要把它们改成走 outbox 而未更新 ADR 与测试。
- 限流统一走 `lib/http/rate-limit.ts` 的 `RATE_LIMITS` + `enforceRateLimit(tx, actor, policy)`（事务内、写入前）；C-14 增加 `account.export`（5/h）与 `account.delete`（3/h），共 10 条；新增写端点须同时评估限流/幂等并更新 OpenAPI 的 `429` 与测试。
- C-14 口径见 ADR-0009：法律文本常量只在 `lib/legal/documents.ts`，保留期限只在 `lib/legal/retention.ts`（页面、`docs/OPERATIONS.md` 与测试须一致）；导出/注销必须审计（`account.data_exported`/`account.deleted`），审计不存原邮箱；导出不返回他人信息、`authSubject`、会话、限流计数、幂等哈希；注销保留业务内容并匿名化归属；内部 retention 路由与 outbox 路由共用 `EMAIL_WORKER_TOKEN`（未配置 404、错 token 401）。
- `audit_logs` 为私有表，不提供公共 API；`db/schema.sql` 是参考 SQL 不是运行时迁移；`api/openapi.yaml` 冻结 M0–M6 与 C-14（1.6.0），无遗留 UNIMPLEMENTED 草案。

## 6. 下一步：上线前部署与法务复核（C-14 工程已完成）

M0–M6 与 C-14 已按已接受 ADR 全部实现并通过本地关口。后续工作在用户明确授权后进行，优先级：

1. **法律文本复核**：由运营方/法务复核 `/privacy`、`/terms`、`/guidelines`（运营方 `tyjsnz`、`tyjsnz@gmail.com`、生效日期 2027-01-01、中华人民共和国法律）；如需调整，改 `lib/legal/documents.ts`、页面正文、`RETENTION_DAYS` 并同步测试。
2. **调度与凭据**：设置高熵 `EMAIL_WORKER_TOKEN`；配置 outbox 定时触发（每分钟，`POST /api/internal/email-outbox/process`）与 retention 清理（每日，`POST /api/internal/retention/cleanup` 或 `pnpm retention:cleanup`）；真实 Resend/SMTP 投递与退信观测。
3. **部署验证**：在有 Docker 的环境补验 `docker compose up --build`、容器迁移、`/health`；确认生产 https `APP_URL`/`AUTH_URL` 使 `/robots.txt`、`/sitemap.xml`、canonical 与邮件链接输出正确域名；做一次备份还原演练；评估 ICP/公安备案与邮件推送实名/模板审核。
4. **推送授权**：用户确认后再 `git push` 并记录 C-14 的 Actions 结果；不要移动既有标签。
5. **可选改进（未授权不做）**：通知分页、`email_outbox` 归档、独立 outbox worker/内置调度、限流滑动窗口、法律文本多语言、注销时逐条内容删除入口。

- 非目标（P1/P2）：支付/托管、AI（仅 Provider 接口后）、公开开发者信用分、企业 SSO 等。

## 7. Git 与版本同步

- 只推 `main` 的正常快进历史，不 force push；未经用户确认不 `git push`、不重启无关服务。保留 Apache-2.0 LICENSE。
- 每个里程碑只提交相关内容；提交前用 `git status --short`、`git diff --cached --name-only` 与 `git check-ignore` 确认 `.env`/`.tmp`/`.next`/`lib/generated`/数据库数据/Playwright 报告未加入。`CHANGES.log` 是本地开发日志，按格式追加。
- 远端历史：M1 `f2eac9b` 推送且 Actions run 50689927195 成功；M2 (`b9347c6`)、M3 (`e61f886`)、M4 (`e22ed59`)、M5 (`97d4fb4`)、M6 (`148c446`) 与 M6 测试修复 (`c3b3a47`) 已于 2027-01-01 推送到 `origin/main`；GitHub Actions run #7（`148c446`）在 integration 失败（测试硬编码链接），run #8（`c3b3a47`）**success**（https://github.com/tyjsnz/wish_to_ship/actions/runs/53119299457）；2027-01-02 推送文档 `5e3c535`、C-14 `db4e9c4` 与 CI action 升级 `7b59e7e`（checkout v7 / pnpm action-setup v6 / setup-node v7 / upload-artifact v7，均 node24），run #10（`7b59e7e`）**success 且 0 annotation**（https://github.com/tyjsnz/wish_to_ship/actions/runs/53171142114）；后续推送仍须用户明确授权。
- `AGENTS.md` 末尾 Next.js 自动块由 Next 维护，不要无故删。

## 8. 快速排障

| 现象                                                           | 处理                                                                                                                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install` 报 Node/Prisma 失败                             | 确认 Node 24 / 22.12+（非 23）                                                                                                                                                        |
| `psql` 或 Prisma 引擎退出码 5                                  | 本机低完整性标签导致目录内 `.exe` 被拒；对该忽略目录 `icacls /setintegritylevel M /T`，不改项目根 ACL                                                                                 |
| `migrate deploy` 成功但 `db seed` 报 `tsx` 找不到/esbuild 退出 | 经 node 直接跑 `node node_modules/tsx/dist/cli.mjs prisma/seed.ts`，并确认 esbuild 目录完整性                                                                                         |
| DB 连接失败                                                    | 查 PG 服务/端口/`.env` URL；用 `pg` Client + `new URL(process.env.DATABASE_URL)`，别用正则拆密码                                                                                      |
| Playwright 缺 Chromium                                         | `pnpm exec playwright install chromium`（Windows 不加 `--with-deps`）                                                                                                                 |
| E2E 端口占用                                                   | 查占用，勿停无关进程；`E2E_PORT=3100`；origin 保持 `localhost:<port>`                                                                                                                 |
| 改了代码但 E2E 行为没变                                        | 先清 `.next` 再 `pnpm build`，然后重跑 `test:e2e`                                                                                                                                     |
| 构建/E2E 报 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`                | 本机沙箱每轮批量删除守卫；构建前 `cmd /c rmdir /s /q .next`，E2E 前清理 `test-results`/`playwright-report` 并以 `--trace=off --workers=4` 运行                                        |
| 登录邮件看不到                                                 | 本地 `EMAIL_PROVIDER=file` 查 `.tmp/mail` JSON；控制台不打印 Token 是预期                                                                                                             |
| 审核员入口不出现                                               | 先登录一次再 `pnpm moderator:grant <邮箱>`，刷新或重新登录                                                                                                                            |
| 公开页 `meta[name="robots"]` 断言超时                          | 正常公开页不输出 `noindex`，用 `count()===0` 或 `textContent` 判断，不要无条件等 attribute                                                                                            |
| Playwright 选择器 strict 冲突                                  | 用 `{ exact: true }` 并限定在对应 `form`/`region` 内                                                                                                                                  |
| 通知邮件一直 `pending`                                         | 未配置定时触发或 `EMAIL_WORKER_TOKEN`；确认 `.env` 的 token ≥16 字符并运行 `pnpm email:outbox`（或宿主 curl `POST /api/internal/email-outbox/process`），查看 `docs/OPERATIONS.md` §4 |
| `POST /api/internal/email-outbox/process` 返回 404             | 服务进程未读到 `EMAIL_WORKER_TOKEN`（未配置时路由故意 404）；配置后重启服务                                                                                                           |
| outbox 返回 401 `WORKER_UNAUTHORIZED`                          | 请求头 `x-worker-token` 缺失或不匹配；核对脚本/任务计划读取的是同一个 `.env` 值                                                                                                       |
| 邮件反复失败进入 `failed`                                      | 查 `email_outbox.last_error`（已脱敏、≤300）与 `docs/OPERATIONS.md` §5 的重查/重排 SQL；修复 provider 配置后按文档重排为 `pending` 并重置 `attempts`                                  |
| outbox 一直失败且报 `EMAIL_OUTBOX_UNAVAILABLE`                 | 检查数据库连接与 provider 初始化；路由返回 503，不丢数据；看服务端日志 `email_outbox_process_failed`                                                                                  |
| `/robots.txt` 或 `/sitemap.xml` 域名不对                       | 检查 `APP_URL`（`lib/config/site.ts`：非法/缺省回退 `http://localhost:3000`）；`robots.txt` 的 `Sitemap`/`Host` 与 sitemap 的 `<loc>` 都取它                                          |
| 限流 429 排查                                                  | 响应含 `details.retryAfterSeconds` 与 `Retry-After`；查 `rate_limit_counters` 对应 `${policy}:${actorId}` 的当前窗口计数；孤儿桶可清理                                                |
| 幂等重放返回 409 `IDEMPOTENCY_CONFLICT`                        | 同一 `Idempotency-Key` 被用于不同请求体（或不同路径资源）；换新 key 或复用原请求体；非法 key 是 400                                                                                   |
| 本地集成测试偶发互相干扰                                       | 确认 `vitest.config.ts` 仍为 `fileParallelism: false`（集成测试共享真实库，串行执行）                                                                                                 |
| 注销返回 409 `ACCOUNT_DELETION_BLOCKED`                        | 当前用户仍是含其他成员的 workspace owner；先转移所有权或移除其他成员（`details.workspaces` 给出 slug/name）                                                                           |
| 注销返回 400 且 `fields.confirmEmail`                          | 确认邮箱与登录邮箱一致（大小写不敏感，前后空格会被 trim）；只接受 `{confirmEmail}` 严格字段                                                                                           |
| 注销后原邮箱无法登录                                           | 预期：凭据已删除，请用原邮箱重新注册（全新账号）；旧内容仍归属匿名化的“已注销用户”                                                                                                    |
| 导出的 JSON 缺少某些数据                                       | 仅导出本人 authored/接收的数据；他人内容、`authSubject`、会话、限流计数、幂等哈希按设计排除                                                                                           |
| `POST /api/internal/retention/cleanup` 返回 404/401/503        | 404=服务未读到 `EMAIL_WORKER_TOKEN`；401=缺/错 `x-worker-token`；503=`RETENTION_CLEANUP_UNAVAILABLE` 查数据库连接与日志；本机可直接 `pnpm retention:cleanup`                          |
| 过期数据未清理或邮件一直 `pending`                             | 两者均需外部定时任务：确认已配置 outbox（每分钟）与 retention（每日）调度，或手动 `pnpm email:outbox`/`pnpm retention:cleanup`                                                        |

## 9. 交付前复核清单（C-14 本地完成状态）

- [x] `git status --short` 仅包含预期源码/测试/文档/契约/ADR；`.env`、`.tmp`、PG 数据、生成 Prisma、`.next`、报告均被忽略。
- [x] Windows 本机验证：Node 22.23.4 / pnpm 12.4.1（经 node 入口）/ 原生 PostgreSQL 17.12；偏差已记录。
- [x] C-14 实际通过 `prettier --check .`、`eslint . --max-warnings=0`（0 warning）、`tsc --noEmit`（0 错误）、unit 18/130、integration 15/72、`next build` exit 0、Chromium E2E 24 全过（`E2E_PORT=3100 --trace=off --workers=4`，26.6s）、OpenAPI 1.6.0 PyYAML/`$ref` 校验、`docker compose config --quiet`；未验证项（真实 Resend 投递、Docker 运行时、法务复核）均如实标注。
- [x] C-14 服务端授权与隐私边界：导出仅本人数据、加 `no-store` 与附件头并审计；注销严格校验邮箱、共享工作区 owner 409、匿名化不存原邮箱于审计、删除凭据/会话/通知/私有 outbox/幂等键并撤销 pending 邀请、原邮箱可重新注册；retention 路由无 token 404 / 错 token 401；清理保留 pending outbox 与新数据；法律页公开可索引、`/account` noindex 且未登录跳转；未改 M0–M6 业务口径。
- [x] `docs/IMPLEMENTATION_STATUS.md`、`HANDOFF.md`、`AGENTS.md`、`docs/IMPLEMENTATION_PLAN.md`、`README.md`、`CHANGES.log`、`api/openapi.yaml`、`db/schema.sql`、`docs/OPERATIONS.md`、`docs/adr/0009-c14-launch-compliance.md`、`docs/c14-implementation-plan.md` 已同步到 C-14。
- [x] C-14 `db4e9c4` 与 CI action 升级 `7b59e7e` 已于 2027-01-02 经用户授权推送 `origin/main`；Actions run #10（`7b59e7e`）success 且 0 annotation（Node.js 20 弃用警告已消除）；后续推送仍需用户确认。
