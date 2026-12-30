# ADR-0006：M4 Brief、公开建造机会与承接申请裁决

- 状态：已接受（用户于 2026-12-31 授权按建议推进 M4）
- 日期：2026-12-31
- 依据：PRD §4.5/§4.6/§5.2/§5.3/§6.1/§6.2/§7.3/§8.3、`docs/IMPLEMENTATION_PLAN.md` C-03/C-04/C-06/C-08/C-12、ADR-0001（#6/#8）、ADR-0005

## 背景

M3 已实现证据、受控状态机、五维评估与平台审核，但 `build_ready` 因缺少 Brief 恒被硬阻断（`brief_not_confirmed_public` 恒缺失）。M4 需要交付 Brief 编辑/版本/确认/发布/Markdown 导出、公开建造机会、Builder 承接申请与负责人接受/拒绝、BuildProject 与状态历史，并让 `ReadinessPolicy` 由真实 Brief 计算。

C-06 与 C-08 在 M3 保持开放，必须在实现前裁决；C-03（`build_ready` 的 Brief 条件）、C-04（Brief/申请审批归属）、C-12（M4 端点契约）随本 ADR 关闭或推进。

## 决策

### 1. Brief 模型（C-08）

1. 每个 Wish 有且只有一个 `briefs` 行（`wish_id UNIQUE`），Brief 内容按版本存于 `brief_versions`（`UNIQUE(brief_id, version)`），版本不可原地修改。
2. `briefs` 字段：`status ∈ draft | published | archived`（`archived` 预留给 M6，M4 不产生）、`visibility ∈ private | public`、`current_version`、`confirmed_version/confirmed_by/confirmed_at`、`created_by`。CHECK：`status='published'` 必须 `visibility='public'`、`confirmed_version = current_version` 且确认人与时间为非空；非 published 时 `visibility='private'`。
3. 版本内容字段（全部服务端校验）：
   - `problemContext`（问题与背景，trim 20–4000）
   - `targetUsers`（目标用户，trim 5–2000）
   - `goals`（目标与成功定义，trim 5–2000）
   - `mvpScope`（MVP 范围，1–20 条，每条 2–300）
   - `nonGoals`（非目标，1–20 条，每条 2–300）
   - `userScenarios`（用户场景，1–20 条，每条 5–500）
   - `functionalRequirements`（功能需求，1–30 条，每条 2–500）
   - `acceptanceCriteria`（Given/When/Then 验收标准，1–20 条，每条 `{ given, when, then }` 均 2–500）
   - `risks`（风险与开放问题，1–20 条，每条 2–500）
   - `referenceLinks`（参考资料，0–20 条 `{ label(1–120), url?(仅 http/https) }`，允许显式留空，不虚构资料）
   - `openQuestions`（开放问题，0–20 条，每条 2–500）
   - `evidenceSummary`：创建该版本时的公开证据摘要快照（`PublicEvidenceSummary` 8 个计数），供 Markdown 导出使用；公共机会详情实时使用当前公开摘要。
4. 草稿保存：`PUT /wishes/{wishId}/brief`（经理角色）创建或更新 Brief。首次创建时若 Wish 为 `validated`，同事务写 `validated → brief_draft` 状态历史与审计（不要求用户额外点一次流转）；也允许通过 `POST /transition` 主动 `validated → brief_draft`。若内容有变化且当前版本已确认/已发布，则生成 `current_version + 1` 的新草稿版本，并将 Brief 重置为 `draft` + `private`，清空 `confirmed_*`（已发布版本不被原地修改；重新发布必须重新确认）。若 Wish 处于 `build_ready`/`building`/`shipped`/`adopted`，拒绝修改 Brief（409），避免公开机会与已准入内容不一致。
5. 确认：`POST /wishes/{wishId}/brief/confirm` 校验当前版本完整（上述必填字段齐全），写入 `confirmed_version = current_version`、`confirmed_by`、`confirmed_at`；不完整返回 400 `VALIDATION_ERROR` 并在 `details.fields` 列出缺失字段。确认不改变 Wish 状态。
6. 发布：`POST /wishes/{wishId}/brief/publish` 要求当前版本已确认、Wish 为 `public` 且 `public_consent_at` 有效、未归档、状态为 `brief_draft`；否则 409 `BRIEF_STATE_CONFLICT`。发布后 `status='published'`、`visibility='public'`。撤回 `POST /wishes/{wishId}/brief/unpublish` 置回 `draft` + `private`（保留当前版本确认，重新发布无需重复确认同一版本；任何内容修改会清空确认）。`brief_draft → validated` 回退时保留 Brief 数据，但公开机会条件要求 Wish 为 `build_ready`，因此不会泄漏。
7. Markdown 导出：`GET /wishes/{wishId}/brief/export`（经理角色）返回 `text/markdown; charset=utf-8` + `Content-Disposition: attachment`。内容含标题、版本号、状态、问题与背景、目标用户、目标与成功定义、MVP 范围、非目标、用户场景、功能需求、Given/When/Then 验收标准、风险、参考资料、开放问题、证据摘要计数与生成时间；**不含**邮箱、owner/workspace ID、私有证据正文或内部 ID（仅 `publicRef`）。
8. 权限：Brief 读取/编辑/确认/发布/导出仅限 Wish 经理（`canManageWish`：个人创建者；工作区 Owner/Admin 或仍为成员的创建者）；其他私有读者（普通成员）不读取 Brief 接口（403/404 同 M3 规则）；平台 Moderator 不获得 Brief 管理权（公开机会走公开接口）。

### 2. 状态机与 `ReadinessPolicy` 升级（C-03、AT-009/AT-010 补全）

1. M4 转换图（其余目标仍 409 `WISH_STATE_CONFLICT`）：

   | 从 | 允许到 |
   |---|---|
   | `submitted` | `triage`, `archived` |
   | `triage` | `validating`, `needs_info`, `not_now`, `archived` |
   | `needs_info` | `triage`, `validating`, `archived` |
   | `validating` | `validated`, `not_now`, `needs_info`, `archived` |
   | `validated` | `brief_draft`, `archived` |
   | `brief_draft` | `validated`, `build_ready`, `archived` |
   | `build_ready` | `archived`（→ `building` 仅由接受申请原子触发，不经 `/transition`） |
   | `building` | `archived`（`shipped` 等属 M5） |
   | `not_now` | `triage`, `archived` |
   | `archived` | `triage`（恢复权限同 M3） |

   `draft` 仍不可从 API 到达；`shipped`/`adopted` 为 M5 目标，继续返回 409 并提示后续里程碑。
2. `ReadinessPolicy` 升为 `m4-v1`。条件码保持 8 个、可豁免集合不变，事实来源改为真实 Brief：
   - `mvp_scope_missing`：当前版本 `mvpScope` 非空即满足；
   - `acceptance_criteria_missing`：当前版本 `acceptanceCriteria` 非空且每条 Given/When/Then 完整即满足；
   - `brief_not_confirmed_public`（硬前提，不可豁免）：Brief 存在、`status='published'`、`visibility='public'`、`confirmed_version = current_version`、`confirmed_at` 非空，且 Wish 为 `public`、未归档。
   - 其余 5 项口径同 M3。
3. `POST /transition` 目标为 `build_ready` 时：
   - 非平台 Moderator 传 `exceptionApproved:true` 仍 403；例外必须填 `reason`；
   - 计算 `m4-v1`：若无非可豁免缺失（`public_consent_missing`/`brief_not_confirmed_public`/`policy_safety_blocked`），且（无缺失或经平台 Moderator 例外豁免全部可豁免缺失）→ 允许转换，写 `wish_status_history.exception_approved`（true 仅当实际使用例外）、`wish.transitioned` 审计（含 `exceptionApproved`、`policyVersion`），状态置 `build_ready`；
   - 若仍有非可豁免缺失→ 409 `BUILD_READINESS_BLOCKED`（Moderator 带理由例外时按 M3 写 `wish.build_ready_exception_blocked` 审计、不改状态）；无可豁免问题但缺失可豁免项且未用例外 → 同样 409 `BUILD_READINESS_BLOCKED`。
4. 本次升级使 AT-010 完整可验收（平台 Moderator 携带理由对可豁免缺失例外放行并留痕；硬前提仍不可豁免），AT-009 维持（缺条件拒绝并返回缺失列表）。

### 3. 公开建造机会（AT-014）

1. 统一条件（SQL 与 DTO 共用）：
   - Wish：`visibility='public'`、`archived_at IS NULL`、`status='build_ready'`、`public_consent_at IS NOT NULL`；
   - Brief：`status='published'`、`visibility='public'`、`confirmed_version = current_version`、`confirmed_at IS NOT NULL`。
2. 公开接口：`GET /api/v1/public/build-opportunities`（匿名；`q`、`category`、`page`、`limit`，`q` 对 Brief 标题/问题与 Wish 标题/摘要做转义 ILIKE）与 `GET /api/v1/public/build-opportunities/{briefId}`（匿名；不满足条件或非法 ID 一律 404 `OPPORTUNITY_NOT_FOUND`，不泄漏存在性）。
3. `PublicOpportunitySummary`（10 字段）：`briefId, wishPublicRef, wishSlug, title, summary, categoryKey, categoryLabel, tags, version, publishedAt`。`PublicOpportunityDetail`（18 字段）：`briefId, wishPublicRef, wishSlug, title, problemContext, targetUsers, goals, mvpScope, nonGoals, userScenarios, functionalRequirements, acceptanceCriteria, risks, referenceLinks, openQuestions, version, evidenceSummary, publishedAt`。均 `additionalProperties: false`，严禁出现 owner/workspace/email/内部用户 ID 或证据正文。
4. 页面：`/build-opportunities` 匿名列表（真实数据、空态说明、分页）；`/build-opportunities/[briefId]` 匿名详情 + 登录用户申请入口；公开 Wish 详情页在 Brief 已发布公开时展示入口链接。

### 4. 承接申请与 BuildProject（C-06、AT-015）

1. 以申请为中心：申请保存于 `build_applications(pending)`；`open/application_pending` 不作为持久化项目状态。
2. `POST /api/v1/briefs/{briefId}/applications`（登录）：
   - 输入 strict：`proposal`（trim 30–5000）、`estimatedDuration`（可选，trim ≤120）、`portfolioUrls`（可选 0–5 个仅 http/https URL）；拒绝 `status`/`applicantUserId`/`decision*` 等字段（400）。
   - 机会必须可申请：Brief 公开已发布已确认，Wish 为 `public`、未归档、状态 ∈ `build_ready|building`；否则 409 `OPPORTUNITY_NOT_OPEN`（不存在/非公开/非法 ID 一律 404 `OPPORTUNITY_NOT_FOUND`）。
   - Wish 所有者（`ownerUserId`）不能申请自己的需求 → 403 `BUILD_ACTION_FORBIDDEN`。
   - `UNIQUE(brief_id, applicant_user_id)`：重复申请 409 `APPLICATION_DUPLICATE`。
   - 成功 201 `{ application }`，状态恒为 `pending`——**申请不代表已认领**，不创建项目、不改变 Wish 状态。
3. 负责人审批：`POST /api/v1/briefs/{briefId}/applications/{applicationId}/decision`（仅 Wish 经理，平台 Moderator/普通成员 403；Brief 不存在或不可见 404）：
   - 输入 `{ decision: 'accept' | 'reject', reason? }`（strict）：`reject` 必须填 `reason`（trim 2–2000）；`accept` 可选。
   - 仅 `pending` 可被决定，否则 409 `APPLICATION_NOT_PENDING`。
   - `reject`：更新申请为 `rejected`，写 `decision_by/reason/decided_at` 与 `build_application.decided` 审计。
   - `accept`：在同一事务（锁申请行/相关行）更新申请为 `accepted`，创建 `build_projects`（`status='in_progress'`、`builder_user_id = applicant`、`application_id` 唯一、`brief_id`），写首条 `build_project_status_history`（`NULL → in_progress`），若 Wish 为 `build_ready` 则原子改为 `building` 并写 `wish_status_history` 与 `wish.transitioned` 审计，写 `build_project.created`、`build_application.decided` 审计；返回 200 `{ application, project }`。
   - 同一 Brief 允许多个不同申请被接受（多个独立实现），第二次接受不再改变已为 `building` 的 Wish，只创建新项目并写项目历史/审计。
4. 读取：`GET /api/v1/briefs/{briefId}/applications`（经理）返回 `{ items: BuildApplication[] }`（含 `applicantDisplayName`，不含邮箱）；`GET /api/v1/build-projects`（登录：本人作为 builder 的项目）、`GET /api/v1/build-projects/{projectId}`（builder 或 Wish 经理；其他 404）。`BuildApplication` DTO 12 字段：`id, briefId, applicantUserId, applicantDisplayName?`… 实际拆分为：经理视图含 `applicantDisplayName`，申请人本人视图不含他人信息；统一 12 字段：`id, briefId, proposal, estimatedDuration, portfolioUrls, status, decisionReason, decidedAt, createdAt, updatedAt, applicantDisplayName, projectId`（`projectId` 仅接受后有）。
5. `BuildProject` DTO 11 字段：`id, briefId, applicationId, title, status, builderUserId, builderDisplayName, wishPublicRef, wishSlug, createdAt, updatedAt`（其中 `wishPublicRef`/`wishSlug` 供 `/builds` 页面链接回公开需求页，不暴露内部 Wish id）；`build_projects` 新增 `build_project_status_history`（`from_status` 可为空、`to_status`、`actor_user_id`、`reason`、`created_at`）。Wish 状态与项目状态映射：Wish `building` 表示至少一个项目 `in_progress`；Wish 离开 `build_ready` 后公开机会列表/详情不再出现（404），已进入 `building` 时直接 API 仍接受新申请（`OPPORTUNITY_OPEN_WISH_STATUSES = build_ready | building`）；后续 `submitted/accepted/stalled...` 与 Delivery/反馈的映射留 M5（C-10）。
6. 页面：`/builds`（登录；“我的申请”与“我参与的建造项目”）；`/wishes/edit/[wishId]` 的 Brief 面板显示申请列表，提供接受/拒绝（拒绝需填原因）；机会详情页提供申请表单。

### 5. 本轮不做（边界）

- 不做 M5：BuildUpdate 进度更新（AT-016）、Delivery 提交/审核（AT-017）、试用反馈与 `adopted`（AT-018–AT-020）、Shipped 公开案例页、通知中心/邮件 outbox 真实投递（M4 仅写审计，不发通知，`/shipped` 保持诚实占位）。
- 不做 Brief 的 AI 生成/辅助（P1，`generated_by` 不写入 `llm_assisted`）、不做 Brief 附件上传（参考资料仅链接）、不做自动匹配/推荐建造者（P1/P2）、不做平台 Moderator 管理 Brief（治理只针对公开内容）。
- 不做平台级别审核 Brief 的后台；不做多 Brief 并行版本分支（仅线性版本追加）。

### 6. 验收与测试口径

- AT-012：Brief 必填字段不完整时确认/发布被拒绝（400 `VALIDATION_ERROR` + 字段清单）；完整后确认并发布成功。
- AT-013：Markdown 导出包含标题、版本、范围、非目标、Given/When/Then 验收条件、证据摘要，且不含邮箱、owner/workspace ID、私有证据内容。
- AT-014：Brief 为 draft/private 或 Wish 非 `build_ready` 时不出现在 `/api/v1/public/build-opportunities` 列表、详情 404、页面列表无条目；只有上述条件全部满足才出现。
- AT-015：Frank 申请成功返回 `pending` 且不创建项目、不改变 Wish 状态；负责人接受后才创建 `in_progress` `BuildProject`、写项目状态历史，Wish 转为 `building`。
- AT-009/AT-010 复验：`validated → brief_draft → build_ready` 在证据/字段/公开同意/Brief 全部满足时成功；缺条件返回 `BUILD_READINESS_BLOCKED` + 缺失列表；平台 Moderator 带理由例外可豁免可豁免项并写 `exception_approved=true` 历史与审计，但不能豁免 `brief_not_confirmed_public`/`public_consent_missing`。
- 回归：AT-001–AT-008、AT-011、AT-021–AT-025 必须继续通过；M3 集成测试中关于 `m3-v1`/「M3 不可达 brief_draft/build_ready」的断言按本 ADR 更新为 `m4-v1` 与新图。
