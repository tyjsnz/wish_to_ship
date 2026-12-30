# ADR-0005：M3 证据、分诊状态机、机会评估与建造准入裁决

- 状态：已接受（用户于 2026-12-31 明确授权开始 M3 并同意按 C-02 修订 AT-008）
- 日期：2026-12-31
- 依据：PRD §3/§4.2–4.4/§5.4/§6.1/§7/§8.1–8.2/§9.3/§12/§13、`docs/IMPLEMENTATION_PLAN.md` C-02/C-03/C-04/C-11/C-12、ADR-0001（#1/#4/#6）、ADR-0003、ADR-0004

## 背景

M2 已落地公开需求市场、结构化录入、显式公开同意（`public_consent_at`）、专用归档（仅 `submitted → archived`）与幂等/限流基础。M3 需要交付证据收集与核验、人工分诊与受控状态机、五维机会评估、版本化建造准入策略与公开证据摘要，同时不提前实现 M4 Brief/建造或 M5 交付/采用。

关键上位边界：ADR-0001 #6 规定“没有完整、已确认且允许公开的 Brief，不得进入 `build_ready`”；Brief 实体属于 M4。C-02 经用户授权把 AT-008 修订为 `submitted → triage → validating` 两步。

## 决策

### 1. 数据模型与延后项

1. `evidence` 表（Prisma `Evidence`）：
   - `actor_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT`：MVP 仅登录用户可新增证据，服务端从 `Actor` 注入，客户端传 `actorUserId` 被 strict schema 以 400 拒绝。
   - `evidence_type` 仅允许 8 类：`problem_frequency`、`sample_offer`、`interview_opt_in`、`trial_opt_in`、`workflow_data`、`payment_intent`、`alternative_dissatisfaction`、`other`。`actual_payment` **不进入 DB CHECK 枚举**，服务层同样拒绝（DB 与 OpenAPI 双重防线）；支付接入前不产生任何真实付款证据。
   - `summary` 去空白 3–4000 字符（DB CHECK `char_length(btrim(summary)) BETWEEN 3 AND 4000`）。
   - `source_label TEXT NOT NULL`（去空白 1–200）：落实 PRD §4.2“每条证据必须记录来源”，为 API 必填字段。
   - `payload JSONB NOT NULL DEFAULT '{}'` 且 CHECK 为 JSON object；形状由服务层按 `evidenceType` 判别联合 strict 校验（见下）。
   - `consent_scope` ∈ `private`/`workspace`/`public`，默认 `private`。个人需求（`workspace_id IS NULL`）不支持 `workspace` 范围（服务层返回 400）。
   - `verification_status` ∈ `unverified`/`verified`/`rejected`，新建恒为 `unverified`（客户端传 `verificationStatus`/`verifiedBy`/`verifiedAt` 均 400）。
   - `verified_by`/`verified_at`：与 `verification_status` 双向一致 CHECK——`unverified` 时两者均 NULL；`verified`/`rejected` 时两者均非 NULL。`verified_by` FK `ON DELETE RESTRICT`。
   - 时间戳：`created_at`、`updated_at` 非空。
   - 参考 `db/schema.sql` 中 `source_label` 可空、`summary` 仅上限 4000、`evidence_type` 含 `actual_payment` 的旧草案已按本 ADR 同步收紧。
2. **参与承诺类去重**：对 `('sample_offer','interview_opt_in','trial_opt_in','payment_intent')` 建部分唯一索引 `(wish_id, actor_user_id, evidence_type)`。同一用户对同一 Wish 的样本意愿、访谈意愿、试用意愿**互不冲突可并存**（满足 AT-007 与 TD §5.2），重复提交同类返回 409 `EVIDENCE_DUPLICATE`；非参与类（如 `workflow_data`、`problem_frequency`）不套此唯一约束。事务内先锁 Wish 行再查重，并捕获唯一冲突兜底转 409。
3. **幂等与限流**：
   - `idempotency_keys` 新增可空列 `resource_id UUID`（多态资源 ID，不设跨表 FK；`wish_id` 保持 NOT NULL 指向目标 Wish 并 `ON DELETE CASCADE`）。`scope='evidence.create'` 时 `wish_id` 存目标需求 ID、`resource_id` 存新建 `evidence.id`，用于幂等重放精确返回原记录。
   - `POST /wishes/{wishId}/evidence` 支持可选 `Idempotency-Key`（1–128 字符，只存 SHA-256 哈希）：同事务先锁 actor 行；同 key 同请求哈希（含 `wishId` 与规范化 body 的 canonical JSON SHA-256）重放返回 **200 `{ evidence }`**，不新增证据、不消耗限流配额、不写第二条审计；同 key 不同哈希返回 409 `IDEMPOTENCY_CONFLICT`。
   - 证据创建限流：同一 `actor_user_id` 滚动 1 小时最多 **60** 条（跨 Wish 汇总计数，防跨需求刷量）。超限返回 429 `RATE_LIMITED` + `Retry-After` 秒数响应头 + `details.retryAfterSeconds`，消息为“提交证据过于频繁，请稍后再试。”。
4. **延后实体（不在 M3 建表/加列）**：
   - `validation_activities`：PRD §4.3 说明“MVP 使用人工主持的验证清单，不做完整问卷分析平台”。M3 的人工验证清单由受控状态（`validating`/`needs_info`）、证据记录（`interview_opt_in`/`sample_offer`/`trial_opt_in`/`workflow_data` 等）、流转原因与五维评估 `rationale` 承载；独立活动表延后，避免在 M3 造一套与证据重复的表单实体。
   - `wishes.assigned_moderator_id`（审核指派）、`wish_relations`（合并/相似，P1）与 `contact_share_*`（联系信息分享授权）：不在 M3 迁移，参考 `db/schema.sql` 加注说明。

### 2. 证据 payload Schema、外链与 DTO

1. 8 类 `payload` 均为 `.strict()` 对象（默认 `{}` 合法，字段可选但键名白名单严格）：
   - `problem_frequency`：`frequency?`（`once/daily/weekly/monthly/unknown`）、`note?`（≤1000）
   - `sample_offer`：`sampleUrl?`（仅 http/https）、`licenseNote?`（许可说明，≤500）、`desensitized?`（布尔）、`note?`（≤1000）
   - `interview_opt_in`：`availabilityNote?`（≤500）、`contactNote?`（≤500，私有联系方式备注）、`note?`（≤1000）
   - `trial_opt_in`：`availabilityNote?`（≤500）、`environmentNote?`（≤500）、`note?`（≤1000）
   - `workflow_data`：`dataUrl?`（仅 http/https）、`metricNote?`（≤1000）、`sampleSizeNote?`（≤500）、`note?`（≤1000）
   - `payment_intent`：`budgetNote?`（文字预算说明，≤200）、`currencyNote?`（≤32）、`triggerNote?`（≤500）、`note?`（≤1000）——**不接收金额交易字段**（`amount` 等被 strict 拒绝），付费意愿只作声明证据
   - `alternative_dissatisfaction`：`alternativeName?`（≤200）、`painPoint?`（≤1000）、`referenceUrl?`（仅 http/https）
   - `other`：`referenceUrl?`（仅 http/https）、`note?`（≤1000）
   - 所有 URL 字段除 `URL` 解析外显式检查 `protocol` 为 `http:` 或 `https:`，拒绝 `javascript:`、`data:`、`vbscript:`、`file:`、`ftp:` 与相对路径（Zod 的 `.url()` 单独不足以限制协议）。
2. 私有 `Evidence` DTO 为 **13 字段**显式白名单（`additionalProperties: false`，无 `allOf`）：`id, wishId, actorUserId, evidenceType, summary, sourceLabel, payload, consentScope, verificationStatus, verifiedBy, verifiedAt, createdAt, updatedAt`；**不含**提交者邮箱或 displayName。
3. 证据可见性（先要求能访问该条证据所属上下文）：
   - 私有读者（`canViewPrivateWish`：个人创建者或工作区当前有效成员）可见该 Wish 下的 `public` 与 `workspace` 证据；`private` 证据仅证据作者本人或 `canManageWish`（个人创建者/工作区 Owner/Admin/仍为成员的创建者）可见。
   - 平台 Moderator 对 `visibility='public'` 的 Wish 可走公开治理读证据：仅能看到 `public` 范围证据（不能借公开治理读取 `workspace` 或 `private` 证据）。
   - 其余一律 404 `WISH_NOT_FOUND`。`GET /wishes/{wishId}/evidence` 只返回调用者按上述规则可见的条目。

### 3. 公开证据摘要（补全 AT-001）

1. `PublicEvidenceSummary` 为 **8 个非负整数**固定键（`additionalProperties: false`）：
   `totalEvidenceCount`、`verifiedEvidenceCount`、`independentParticipantCount`、`sampleOfferCount`、`interviewOptInCount`、`trialOptInCount`、`paymentIntentCount`、`workflowDataCount`。
2. 计入公共摘要的证据必须同时满足：`consent_scope='public'`、`verification_status <> 'rejected'`、所属 Wish 满足公开可见条件（`visibility='public'`、`archived_at IS NULL`、`status IN PUBLIC_WISH_STATUSES`）。`private`/`workspace` 证据不计入；已驳回证据不计入；私有或已归档 Wish 的证据不计入。
3. 指标口径：`independentParticipantCount` 为符合条件的公开证据中 `COUNT(DISTINCT actor_user_id)`（公开去重参与人数，按不同用户去重而非各类型简单相加）；`sampleOfferCount`/`interviewOptInCount`/`trialOptInCount` 分开展示不合并为单一“人数”；`paymentIntentCount` 在 UI 固定标注“付费意愿声明（非实际付款）”。
4. 公共 DTO 只返回上述计数结构，**永不返回**证据正文、`sourceLabel`、`payload`、外链或 `actorUserId`（即使证据为 `public` 范围）。
5. `PublicWishSummary` 由 11 增至 **12 字段**、`PublicWishDetail` 由 17 增至 **18 字段**，均新增 `evidenceSummary`；`WishPrivateDetail` 保持 **26 字段**不变（显式逐字段构造，不继承公共 DTO）。`listPublicWishes` 用单次 `GROUP BY wish_id` SQL 聚合后按 ID 注入，避免 N+1。同步修正 `PublicWishDetail` 旧描述中的字段数笔误。

### 4. 权限与状态机矩阵（C-04、AT-008）

1. 角色 × 动作矩阵（全部服务端判断）：

| 动作 | 个人需求创建者 | 工作区 Owner/Admin | 工作区普通 Member（非创建者） | 仍为成员的工作区创建者 | 平台 Moderator（公开需求） | 平台 Moderator（私有需求/证据） |
|---|---|---|---|---|---|---|
| 私有详情读取 | 允许 | 允许 | 允许 | 允许 | 404（用公开详情/审核列表） | 404 |
| 常规状态推进（M3 图内非恢复） | 允许 | 允许 | 403 `WISH_ACTION_FORBIDDEN` | 允许 | 允许（治理路径，原因必填） | 404 |
| `needs_info` / `not_now` / `/transition` 归档 | 允许，原因必填 | 同左 | 403 | 同左 | 允许，原因必填 | 404 |
| `archived → triage` 恢复 | 允许，原因必填 | 允许，原因必填 | 403（含工作区普通创建者） | 403 | 允许，原因必填 | 404 |
| 调整分类（transition 带 `categoryKey`） | 允许 | 允许 | 403 | 允许 | 允许，原因必填 | 404 |
| 添加公开 Wish 证据 | 允许 | 允许 | 允许（任意登录用户） | 允许 | 允许（作为普通用户身份） | 私有 Wish 404 |
| 添加私有 Wish 证据 | 允许 | 允许 | 允许（可见成员） | 允许 | 404 | 404 |
| 证据核验/驳回（能看到该证据前提下） | 允许 | 允许 | 403（仅创建者/Admin 或本人提交可见也不可核验） | 允许 | 仅限 `public` 范围证据 | 404（不可见） |
| 新建五维评估 | 允许 | 允许 | 403 | 允许 | 允许（公开需求） | 404 |
| `exceptionApproved:true` 例外申请 | 403（非平台治理角色） | 403 | 403 | 403 | 允许提交但 M3 被硬前提阻断（409） | 404 |

2. 错误语义统一：不可见（含非 UUID、私有 Wish 非成员、平台 Moderator 访问私有 Wish、跨工作区不可见资源）一律 404 `WISH_NOT_FOUND`；证据不属于该 Wish 或调用者按范围不可见该证据时，核验接口返回 404 `EVIDENCE_NOT_FOUND`（存在性保护）。已可见但角色不足返回 403 `WISH_ACTION_FORBIDDEN`。未登录一律 401 `AUTHENTICATION_REQUIRED`。
3. M3 状态转换图（严格按 PRD §6.1，不跳级、不隐式回退）：
   - `submitted → triage`
   - `triage → validating | needs_info | not_now | archived`
   - `needs_info → triage | validating | archived`
   - `validating → validated | not_now | needs_info | archived`
   - `validated → archived`（`validated → brief_draft` 返回 409 并提示 Brief 在 M4 开放）
   - `not_now → triage | archived`
   - `archived → triage`（仅上述恢复权限者）
   - 所有不在上图的转换（含 `submitted → validating` 跳级、`validating → triage` 回退、`submitted → not_now` 跳过分诊、目标为 `brief_draft`/`build_ready`/`building`/`shipped`/`adopted` 中未到阶段的转换等）均返回 409 `WISH_STATE_CONFLICT`。
   - `PATCH /wishes/{wishId}` 继续 strict 拒绝 `status`（400 `VALIDATION_ERROR`，`details.fields.status` 有错误信息）；状态只能经专用 `POST /wishes/{wishId}/transition`（以及保持 M2 行为不变的 `POST /wishes/{wishId}/archive`，后者仅 `submitted → archived` 且 reason 仍可选）。
4. 原子性与历史/审计：
   - 每次合法状态转换在**同一事务**内：`SELECT ... FOR UPDATE` 锁 Wish 行 → 锁后重读权限与当前状态 → 更新 `status`（进入 `archived` 写 `archived_at`，离开 `archived` 恢复为 `triage` 时清空 `archived_at`）与可选 `category_key` → 插入 `wish_status_history`（含 `from_status`、`to_status`、`actor_user_id`、`reason`、`exception_approved=false`）→ 写 `audit_logs`（`action='wish.transitioned'`，`entityType='wish'`，`changeSummary` 只记前后状态、是否有原因、分类是否变化与治理路径 `governanceScope`（`private_manager`/`public_moderator`），不记私有正文）→ 返回最新 DTO。
   - 权限/校验/冲突失败时不产生任何历史或审计状态变更（异常回滚整个事务）。
5. 平台 Moderator 与私有数据/PII：
   - 平台治理后台只查询 `visibility='public'` 的 Wish。`GET /moderation/wishes` 仅 `is_platform_moderator=true` 可用（其他登录用户 403、匿名 401），返回 `ModerationWishItem`（20 字段：`id`、`archivedAt` 加 18 个 `PublicWishDetail` 字段），不含 `ownerUserId`、邮箱或工作区私有字段。
   - M3 **不开放**任何平台级私有 Wish/私有证据读取通道（平台 Moderator 读私有需求 404）。因此不存在“平台管理员偷看私有正文”的路径；其所有公开治理动作（流转、证据核验、评估）均写 `audit_logs`（含 `actor_user_id`、`action`、`entity_type`、`entity_id`、`created_at`、`request_id`）与状态历史。
   - `/moderation` 页面非平台 Moderator 访问统一 `notFound()`（404，不暴露后台细节）。

### 5. 五维机会评估（AT-011、C-11）

1. 五维固定键：`problemStrength`、`evidenceQuality`、`solutionGap`、`mvpFeasibility`、`sustainability`。DB 列 `problem_strength` 等 JSONB，内部存 camelCase `{ rating, rationale, evidenceRefs }`。
2. 每维 strict 强制三键：`rating`（`low/medium/high/unknown`）、`rationale`（trim 2–2000）、`evidenceRefs`（UUID 数组，最多 50 个，自动去重）。`evidenceRefs` 为空数组时，`rationale` 必须包含“证据不足”字样（C-11 硬约束，否则 400 `VALIDATION_ERROR`）。
3. 引用校验：所有 `evidenceRefs` 必须存在于**同一 Wish** 且调用者有权查看该条证据（按 §2.3 证据可见性规则）。不存在、跨 Wish 或无权查看的引用统一返回 400 `VALIDATION_ERROR`（在对应维度的 `evidenceRefs` 字段给出错误信息），不区分“不存在”与“无权查看”，防止探测其他需求证据 ID。
4. 输入 strict 字段：`problemStrength`、`evidenceQuality`、`solutionGap`、`mvpFeasibility`、`sustainability`、`recommendation`（`continue_validation/ready_for_brief/not_now`）、`overallRationale`（trim 5–5000）、可选 `paymentIntentNote`（≤2000，空串归一为 null）。拒绝 `assessedBy`、`version`、`id`、`wishId`、`score`/`totalScore`（不输出黑盒总分，PRD §7.1）。
5. 版本化：事务内锁 Wish 行后计算 `COALESCE(MAX(version),0)+1`，`UNIQUE(wish_id, version)` 兜底；`assessed_by` 由服务端写 `actor.id`；评估记录不可变（无原地修改接口），只追加新版本。
6. 权限与可见性：新建评估限 `canManageWish` 或公开需求的平台 Moderator（其余 403，私有不可见 404）。读取 `GET /wishes/{wishId}/assessment` 对私有读者与公开需求平台 Moderator 开放（版本倒序），匿名用户 401，非授权者 404；公共 DTO 不含评估全文。页面展示五维 `rating`、各维 `rationale` 与引用的证据（ID/计数）以及 `overallRationale`，不展示单一总分。
7. `Assessment` DTO 为 **13 字段**显式对象（`additionalProperties: false`、无 `allOf`）：`id, wishId, version, problemStrength, evidenceQuality, solutionGap, mvpFeasibility, sustainability, paymentIntentNote, recommendation, overallRationale, assessedBy, createdAt`。

### 6. `ReadinessPolicy` 与 `build_ready` 例外（AT-009/AT-010、C-03）

1. 策略带版本常量 `READINESS_POLICY_VERSION = 'm3-v1'`。`GET /wishes/{wishId}/readiness`（限 `canManageWish` 或公开需求平台 Moderator）与 `POST /transition` 共用同一评估函数。
2. 证据口径：
   - **独立证据**：`verification_status <> 'rejected'` 且 `actor_user_id <> wish.owner_user_id`（排除需求提出者本人）的证据，按不同 `actor_user_id` 去重计数；≥ 2 人达标。
   - **高质量证据**：`verification_status = 'verified'` 且 `evidence_type = 'workflow_data'` 且非所有者本人。`sample_offer` 是“愿意提供样本”的意愿，**即使核验通过也不算已收到样本**，不计入高质量证据。
3. 条件码与可豁免性：
   - `problem_fields_incomplete`（`waivable: true`）：`problemStatement`/`targetUser`/`usageScenario` 低于最小长度或 `occurrenceFrequency='unknown'`。
   - 证据阈值条件（`waivable: true`）：独立证据 < 2 且高质量证据 = 0 时，同时返回 `independent_evidence_insufficient` 与 `high_quality_evidence_missing`；满足任一条件时两个码都不出现。
   - `mvp_scope_missing`（`waivable: true`）、`acceptance_criteria_missing`（`waivable: true`）：依赖 Brief 字段，M3 恒缺失（M4 接入真实 Brief 后计算）。
   - 硬前提（`waivable: false`，例外不可豁免）：`public_consent_missing`（`visibility='public'` 且 `publicConsentAt != null` 且未归档才算满足）、`brief_not_confirmed_public`（已确认且允许公开的 Brief，M3 恒缺失）、`policy_safety_blocked`（安全/合规封禁，M3 无封禁标记时满足）。
4. `build_ready` 转换处理（`toStatus === 'build_ready'`）：
   - 先做 Wish 可见性（404）与转换尝试权限（`canManageWish` 或公开需求平台 Moderator，否则 403）。
   - `exceptionApproved === true` 仅允许 `actor.isPlatformModerator`（其他角色含工作区 Owner/Admin 一律 403 `WISH_ACTION_FORBIDDEN`）；非 `build_ready` 目标传 `exceptionApproved: true` 返回 400 `VALIDATION_ERROR`。
   - `exceptionApproved === true` 必须提供非空 `reason`（≤500），缺失返回 400 `VALIDATION_ERROR`（`details.fields.reason`）。
   - 计算 `ReadinessPolicy`：M3 因恒缺硬前提 `brief_not_confirmed_public`（且无 `mvp_scope_missing`/`acceptance_criteria_missing` 豁免依据），**一律拒绝**进入 `build_ready`，返回 409 `BUILD_READINESS_BLOCKED`，`details` 含 `policyVersion`、`missingConditions`（字符串码数组）与 `waivableMissingConditions`（可豁免缺失码子集）。
   - 若平台 Moderator 带 `reason` 提交例外申请被硬前提阻断：在同一事务写一条 `audit_logs`（`action='wish.build_ready_exception_blocked'`，`entityType='wish'`，`changeSummary` 记录 `reason`、`missingConditions`、`policyVersion`），**不修改** `wishes.status`、**不写** `wish_status_history`（因为状态未变，绝不伪造转换历史），事务提交该审计后由服务层在事务外（或事务提交后返回错误对象）抛出 409——实现上使用 `$transaction` 返回 `{ blocked: true, ... }` 结果对象而非在事务内 throw，确保该审计行真正落库；普通非例外 `build_ready` 请求不写审计直接抛 409。
5. 验收口径：`AT-009` 判为完整通过（缺场景/频率不明/无独立或高质量证据时拒绝并返回缺失条件列表）；`AT-010` 在 `docs/IMPLEMENTATION_STATUS.md` 如实标为**部分通过**（例外角色限制、理由必填、理由与决策审计、例外不可豁免硬前提已验证；真正转入 `build_ready` 待 M4 Brief 落地后验收）。

### 7. OpenAPI、错误格式与公共参与

1. `api/openapi.yaml` 升至 `version: 1.2.0`：`info.description` 更新为 M3 检查点（标明已实现 M1/M2/M3 路径，剩余 `/briefs`、`/builder/*`、`/briefs/*`、`/build-projects/*`、`/deliveries/*` 与 `POST /wishes/{wishId}/briefs` 仍为 M4/M5 未实现草案）。所有 M3 schema 显式扁平 + `additionalProperties: false`（无 `allOf`）；补齐 M3 路径 400/401/403/404/409/413/429（按实际可能产生的错误码标注），并给 `components.responses` 增加 `PayloadTooLarge`（413 `PAYLOAD_TOO_LARGE`）。
2. `WishStatusHistoryItem` 扩展 `exceptionApproved` 为 **6 字段**（`id, fromStatus, toStatus, reason, exceptionApproved, createdAt`），新增授权只读接口 `GET /wishes/{wishId}/history` 返回 `{ items }`。
3. `PublicWishSummary`/`PublicWishDetail` 携带 `evidenceSummary` 后，Discover 卡片与公开详情页展示分类型计数与公开去重参与人数，并补全 AT-001。`paymentIntentCount` 明示为付费意愿声明。
4. 公开详情页“参与验证”（PUB-006）复用 `POST /wishes/{wishId}/evidence`：提供“提供样本（`sample_offer`）/接受访谈（`interview_opt_in`）/参与试用（`trial_opt_in`）”三个明确分开的选项，默认 `consentScope='private'`（用户可显式改为 `public` 计入公开摘要，样本原件链接即使填了也不会被公共 DTO 输出），必须勾选确认声明（前端校验 + 明确按钮文案），提交成功显示成功反馈；重复提交同类收到 409 `EVIDENCE_DUPLICATE` 并显示“你已提交过该意愿”的友好反馈；未登录点击引导至 `/sign-in?callbackUrl=/wishes/{slug}`。`sourceLabel` 预填可编辑默认值（如“公开详情页参与意愿登记”），满足来源必填。
5. `/validated` 替换占位页，展示真实 `visibility='public'` 且 `status='validated'` 且未归档的需求（复用 `listPublicWishes({ status: 'validated', ... })` 与 `PublicWishSummary`）。`GET /public/wishes` 既有 `status` 枚举已包含 `validated`，无需改接口。
6. `AuditEntityType` 增加 `"evidence"` 与 `"opportunity_assessment"`；对应审计 action：`evidence.created`、`evidence.verification_changed`（`rejected` 必须填 `reason`，重置回 `unverified` 清空 `verified_by/verified_at`）、`opportunity_assessment.created`（`changeSummary` 只记 `version`、`recommendation`、各维 `rating` 与引用数量，不记私有正文）。所有审计均带 `requestId`。

## 后果与边界

- `evidence.actor_user_id`、`evidence.verified_by`、`opportunity_assessments.assessed_by` 均为 `ON DELETE RESTRICT`，测试夹具清理必须先删测试用户涉及的 `evidence`（含作为核验人的记录）与 `opportunity_assessments`，再删 Wish、审计、工作区与用户。E2E 若把测试用户设为平台 Moderator，清理时先复位或删除测试用户。
- 公共证据摘要采用实时 SQL 聚合（单库小数据量、覆盖索引友好），不引入缓存表或 Redis；公共页面继续 `force-dynamic`，API `cache-control: no-store`。
- M3 完成后状态可达 `validated`（验证通过）但不会自动进入 `brief_draft`/`build_ready`；M4 开工前需先确认 C-08（Brief 完整字段与发布/确认契约），并在 Brief 落地后接通 `validated → brief_draft → build_ready` 与 `ReadinessPolicy` 的真实 Brief 计算。
