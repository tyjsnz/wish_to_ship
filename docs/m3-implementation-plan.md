# 开发规划：M3 证据收集、分诊与机会评估

- 日期：2026-12-31
- 授权依据：用户明确授权“授权开始 M3，并同意先按 C-02 修订 AT-008 为 submitted→triage→validating（两步均校验权限）”。
- 上位约束：PRD（业务事实源）、`docs/IMPLEMENTATION_PLAN.md`、ADR-0001（#1/#4/#6）、ADR-0003、ADR-0004；新增决策记录于 ADR-0005。

## 目标

1. 关闭 C-02：AT-008 修订为 `submitted → triage → validating` 两步，每步断言状态、`wish_status_history` 更新与无权限用户被拒绝。
2. 证据（Evidence）：新增 `evidence` 表与 8 类 MVP 证据（禁写 `actual_payment`），按类型 strict `payload` Schema、来源 `sourceLabel` 必填、许可范围 `consentScope`（默认 `private`）、人工核验状态（`unverified`/`verified`/`rejected`）、参与承诺类同人同类去重、`Idempotency-Key` 幂等与每小时限流。
3. 受控状态机与分诊：专用 `POST /wishes/{wishId}/transition`（strict schema 拒绝 PATCH `status`），按 PRD §6.1 表校验，原因规则与分类调整（WISH-004）落地，同事务写 `wish_status_history` 与 `audit_logs`；平台 Moderator 公开内容治理后台（`/moderation` + `GET /moderation/wishes`）与私有/工作区管理端分离；`archived → triage` 恢复受控。
4. 五维机会评估（Opportunity Assessment）：`problemStrength`/`evidenceQuality`/`solutionGap`/`mvpFeasibility`/`sustainability` 每维强制 `rating`/`rationale`/`evidenceRefs`，版本化（`max(version)+1`）与评估人 `assessedBy` 记录，不输出黑盒总分。
5. 版本化 `ReadinessPolicy`（`m3-v1`）与建造准入/例外规则：返回 `missingConditions`；`build_ready` 例外仅平台 Moderator 可提交且理由必填；按 ADR-0001 #6，`build_ready` 在具备已确认且公开 Brief 前硬阻断（Brief 属于 M4）。
6. 公开证据摘要与参与入口：`PublicWishSummary`（11→12 字段）与 `PublicWishDetail`（17→18 字段）新增纯计数 `evidenceSummary`（补全 AT-001），公开详情页提供登录用户“参与验证”（样本/访谈/试用意愿分开、勾选确认、成功与重复反馈，PUB-006）；`/validated` 改为真实 `status='validated'` 公开列表。

## 非目标

- Brief 编辑/确认/发布/Markdown、Build Opportunity/申请/BuildProject（M4）。
- Delivery/交付审核/试用反馈/`adopted`（M5）；支付接入与 `actual_payment` 写入（写入一律拒绝）。
- AI/LLM 评分或摘要、`wish_relations` 合并与相似建议（P1）、`validation_activities` 独立表与 `assigned_moderator_id` 指派（延后，ADR-0005 记录理由）。
- 文件附件上传/对象存储（样本只存 `http/https` 外链与许可说明，原件默认不公开）；Redis、邮件通知/outbox。
- 平台 Moderator 对私有 Wish/私有证据的读取（一律 404）；自动给 Moderator 私有工作区成员权限。
- `git push`、重启无关服务、改动 3000（Gitea）/3001 端口进程。

## 方案

### 数据与迁移

- Prisma 新增 `Evidence`、`OpportunityAssessment` 模型；`IdempotencyKey` 增加可空 `resourceId`（`resource_id UUID`）用于证据幂等重放精确找回原记录（多态目标不加 FK，`wish_id` 的 `ON DELETE CASCADE` 保证随需求清理）。`AppUser`、`Wish` 补反向关系。
- 手写迁移 `20261231000000_m3_evidence_validation`：
  - `evidence`：`actor_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT`，`evidence_type` 8 值 CHECK（无 `actual_payment`），`summary` CHECK `char_length(btrim(summary)) BETWEEN 3 AND 4000`，`source_label` NOT NULL CHECK 1–200，`consent_scope`/`verification_status` CHECK，`verification_status` 与 `verified_by`/`verified_at` 双向一致性 CHECK，`payload` 为 object 的 CHECK；参与承诺类部分唯一索引 `(wish_id, actor_user_id, evidence_type) WHERE evidence_type IN ('sample_offer','interview_opt_in','trial_opt_in','payment_intent')`。
  - `opportunity_assessments`：`UNIQUE (wish_id, version)`、`version >= 1`、五维 JSONB `jsonb_typeof = 'object'` 且含 `rating`/`rationale`/`evidenceRefs` 键（JSONB 内键名用 camelCase `evidenceRefs` 与 DTO 一致）、`overall_rationale` 5–5000、`assessed_by` FK `ON DELETE RESTRICT`。
  - `idempotency_keys`：新增 `resource_id UUID NULL`。
  - 同步 `db/schema.sql` 对应定义（注释标明里程碑与延后项）。

### 权限矩阵（C-04，服务端强制执行）

- 私有读（`canViewPrivateWish`）：个人仅创建者；工作区仅当前有效成员；平台 Moderator 不因此获得私有读权（不可见一律 404 `WISH_NOT_FOUND`）。
- 私有管理（`canManageWish`）：个人创建者；工作区当前 `owner`/`admin` 或仍为成员的创建者。普通 Member 对他人需求流转/核验/评估返回 403 `WISH_ACTION_FORBIDDEN`。
- 平台 Moderator 公开治理（`actor.isPlatformModerator` 且 `wish.visibility='public'`）：可查看公开治理列表 `ModerationWishItem`（无 `ownerUserId`、无邮箱、无工作区私有字段），可对公开需求执行 M3 图内流转（含归档与恢复 `archived→triage`，原因必填）与公开范围证据核验、五维评估；返回 DTO 走 `PublicWishDetail`（不含私有字段）。对 `visibility='private'` 的需求一律 404。
- 证据可见性细分（在可见 Wish 的前提下）：`public` 范围对私有读者及公开治理 Moderator 可见；`workspace` 范围对私有读者（个人创建者/工作区成员）可见；`private` 范围仅证据提交者本人（在可见 Wish 内）或 `canManageWish` 可见。证据核验者必须先能查看该条证据。

### 状态转换表与原因规则

- M3 开放图（其余目标为 409）：
  - `submitted → triage, archived`（`submitted → archived` 也可继续走 M2 `/archive` 专用端点，M2 行为不变）
  - `triage → validating, needs_info, not_now, archived`
  - `needs_info → triage, validating, archived`
  - `validating → validated, not_now, needs_info, archived`
  - `validated → archived`（`validated → brief_draft` 属 M4，返回 409）
  - `not_now → triage, archived`
  - `archived → triage`（恢复：个人创建者、工作区 Owner/Admin、公开需求平台 Moderator；工作区普通成员/创建者不可恢复）
  - `draft → submitted` 留在 PRD 图但不从 API 可达（M2 初始即 `submitted`）。
- 409 分类：不在 M3 图内（含跳级 `submitted→validating`、回退 `validating→triage`、依赖 M4/M5 的 `validated→brief_draft`/`brief_draft→*`/`build_ready→building` 等）统一 409 `WISH_STATE_CONFLICT`。
- `reason`（trim 后 1–500，DB 上限 500）必填场景：`toStatus ∈ {needs_info, not_now}`、经 `/transition` 归档（`toStatus='archived'`）、恢复 `archived→triage`、Moderator 公开治理路径的全部流转、`exceptionApproved===true`；其余 `canManageWish` 常规推进可选。
- `toStatus` 只能是 `WISH_STATUSES` 之一；`categoryKey` 可选（须为启用类别，null 清空），流转同事务更新分类并记入审计摘要（WISH-004 分类）。

### `ReadinessPolicy`（版本 `m3-v1`）与 `build_ready`

- 条件码（`missingConditions` 为字符串数组，另在 `checks` 给出 `satisfied`/`waivable`）：
  - `problem_fields_incomplete`（可豁免）：问题/目标用户/场景缺失或过短，或 `occurrenceFrequency='unknown'`。
  - `independent_evidence_insufficient` 与 `high_quality_evidence_missing`（可豁免，满足其一即同时豁免两条）：独立证据 = 非 `rejected` 且 `actor_user_id <> owner_user_id` 的不同 `actor_user_id` 数 ≥ 2；高质量证据 = `verified` 且 `evidence_type='workflow_data'` 且非所有者本人（`sample_offer` 仅为意愿，核验通过也不算已收到样本）。两者都不足时同时返回两条码。
  - `mvp_scope_missing`（可豁免，M3 恒缺失，M4 由 Brief 计算）、`acceptance_criteria_missing`（可豁免，M3 恒缺失，M4 由 Brief 计算）。
  - 硬前提（`waivable: false`，不可被例外豁免）：`public_consent_missing`（`visibility='public' && publicConsentAt != null` 且未归档）、`brief_not_confirmed_public`（已确认且公开 Brief；M3 恒缺失）、`policy_safety_blocked`（安全/合规封禁，M3 无封禁标记恒满足）。
- `POST /transition` 目标为 `build_ready` 时：先做 404/403 权限与 `exceptionApproved` 角色校验（非平台 Moderator 传 `exceptionApproved:true` → 403），再校验例外理由必填（400），计算 `ReadinessPolicy`；因 M3 恒含硬前提缺失，一律 409 `BUILD_READINESS_BLOCKED` + `details.missingConditions` + `details.policyVersion`；平台 Moderator 带理由的例外请求另写审计 `wish.build_ready_exception_blocked`（记录理由与缺失条件，不改状态、不写假转换历史）。
- AT 覆盖口径：AT-009 完整通过（返回缺失条件列表并拒绝进入 `build_ready`）；AT-010 部分通过（例外角色门禁、理由必填、审计与硬前提不可豁免已验证；真正转入 `build_ready` 延后至 M4）。

### API 与契约

全部挂在 `/api/v1`，复用 `withApiHandler`（同源 CSRF、64 KiB 上限 413、`requestId` 统一错误包络）+ `requireActor` + `readValidatedJson`/`parseInput`（Zod `.strict()`）：

| 方法/路径 | 说明 | 成功包络 |
|---|---|---|
| `GET /wishes/{wishId}/evidence` | 可见证据列表（按范围过滤） | `{ items: Evidence[] }` |
| `POST /wishes/{wishId}/evidence` | 新增证据（幂等键、限流、去重）；参与意愿复用此端点 | 201 `{ evidence }`；幂等重放 200 `{ evidence }` |
| `POST /wishes/{wishId}/evidence/{evidenceId}/verification` | 核验/驳回/重置核验（`rejected` 原因必填） | `{ evidence }` |
| `POST /wishes/{wishId}/transition` | 受控状态流转与分诊 | `{ wish }`（私有读者 `WishPrivateDetail`，纯 Moderator 公开治理 `PublicWishDetail`） |
| `GET /wishes/{wishId}/readiness` | 查看 `ReadinessPolicy` 预检结果 | `{ readiness }` |
| `GET /wishes/{wishId}/assessment` | 评估历史（版本倒序） | `{ items: Assessment[] }` |
| `POST /wishes/{wishId}/assessment` | 新建评估版本 | 201 `{ assessment }` |
| `GET /wishes/{wishId}/history` | 状态历史（授权读者） | `{ items: WishStatusHistoryItem[] }`（6 字段含 `exceptionApproved`） |
| `GET /moderation/wishes` | 平台 Moderator 公开分诊队列（只查 `visibility='public'`） | `{ items, page, limit, total }` |

- `Evidence` DTO 13 字段显式白名单、`Assessment` DTO 13 字段显式白名单、`PublicEvidenceSummary` 8 个非负整数字段（`totalEvidenceCount`、`verifiedEvidenceCount`、`independentParticipantCount`、`sampleOfferCount`、`interviewOptInCount`、`trialOptInCount`、`paymentIntentCount`、`workflowDataCount`）。全部 `additionalProperties: false`、无 `allOf`。
- `PublicEvidenceSummary` SQL 聚合过滤：`consent_scope='public' AND verification_status <> 'rejected'`，且父 Wish 满足公开可见条件（`visibility='public'`、未归档、状态在 `PUBLIC_WISH_STATUSES`）；列表批量一次聚合避免 N+1。公共 DTO 永不返回证据正文、`sourceLabel`、外链或 `actorUserId`。
- 错误码：400 `VALIDATION_ERROR` / `PUBLIC_CONSENT_REQUIRED` / `INVALID_JSON`；401 `AUTHENTICATION_REQUIRED`；403 `WISH_ACTION_FORBIDDEN`（含非 Moderator 传 `exceptionApproved:true`、非 Moderator 访问 `/moderation/wishes`）；404 `WISH_NOT_FOUND` / `EVIDENCE_NOT_FOUND`；409 `WISH_STATE_CONFLICT` / `WISH_ALREADY_ARCHIVED` / `EVIDENCE_DUPLICATE` / `IDEMPOTENCY_CONFLICT` / `BUILD_READINESS_BLOCKED`；413 `PAYLOAD_TOO_LARGE`；429 `RATE_LIMITED`（`Retry-After` 头 + `details.retryAfterSeconds`）。
- 证据创建事务锁顺序：锁 `app_users` 行（串行化该 actor 的幂等/限流）→ 幂等查询（同 key 同 hash 重放 200，不写审计不耗配额；同 key 异 hash 409）→ 小时限流（默认 60 次/小时，`evidence.actor_user_id` 滚动窗口）→ 可见性与归档/`workspace` 范围校验 → 锁 `wishes` 行后做参与去重检查 → 插入 `unverified` 证据 → 写 `audit_logs`（`evidence.created`，不含正文/联系方式）→ 写 `idempotency_keys`。并发唯一索引冲突兜底映射 409 `EVIDENCE_DUPLICATE`（捕获 Prisma `P2002` 目标为该部分唯一索引时转为 `evidenceDuplicate()`，避免 500）。

## 任务拆解

1. 契约与规划冻结：写 `docs/m3-implementation-plan.md`、ADR-0005、修订 AT-008（仅 AT-008）、冻结 `api/openapi.yaml`、同步 `db/schema.sql`。
   —— 验证方式：Node 脚本解析 YAML（`yaml` 包，Next 依赖树内已有则复用，或用 Python `yaml.safe_load`），断言 `operationId` 唯一、所有 `$ref` 指向存在节点、M3 路径 `additionalProperties: false`；`git diff docs/ACCEPTANCE_TESTS.md` 仅含 AT-008。
2. Prisma schema 与迁移：`Evidence`、`OpportunityAssessment`、`IdempotencyKey.resourceId`、反向关系、手写 SQL 迁移。
   —— 验证方式：`pnpm db:generate` 成功；`pnpm db:migrate:deploy` 在本机 PG 17 应用成功；`prisma migrate status` 无待执行迁移。
3. 核心域逻辑与失败测试先行：先写 `modules/evidence/*`、`modules/assessment/*`、`modules/wish/application/transition-policy.ts`、`readiness-policy.ts`、`modules/wish/application/wish-transition-service.ts` 的单测骨架/失败用例，再实现通过。
   —— 验证方式：`pnpm test:unit` 新增用例通过。
4. 证据/评估/流转查询与服务 + 公共聚合改造：
   - `modules/evidence`（constants/validation/policy/dto/errors/queries/service）、`modules/assessment`（同精简结构）、`modules/wish` 扩展（`transition-policy.ts`、`readiness-policy.ts`、`wish-transition-service.ts`、moderation 查询）；`modules/wish/dto.ts` 加 `PublicEvidenceSummary` 与 `WishStatusHistoryItem.exceptionApproved`；`wish-queries.ts` 批量聚合注入；`modules/audit/audit.ts` 扩展 `AuditEntityType`；`wish-service.ts` 导出 `sha256Hex`/`lockActorRowForCreate` 供证据服务复用（或提取共享内部工具避免循环依赖）。
   —— 验证方式：`pnpm typecheck`。
5. Route Handlers 与集成测试（真实 PostgreSQL）：
   - 新增 9 组 API route；`tests/support/integration-fixtures.ts` 清理逻辑补 `evidence`/`opportunityAssessment` 删除顺序；修正 M2 既有键白名单测试（`wish-search-api.test.ts`）。
   - 新增 `tests/integration/m3-evidence.test.ts`（AT-007/AT-001 摘要/去重/幂等/限流/核验权限/外链与 strict/413/AT-025）、`tests/integration/m3-transition-assessment.test.ts`（AT-008 两步与跳级拒绝、AT-009/AT-010 边界、AT-011 版本与 evidenceRefs、Moderator 隔离与公开治理、AT-022 审计与私有访问保护）。
   —— 验证方式：`pnpm test:integration` 全绿；主库测试数据 0 残留。
6. 页面与组件：
   - 公共：`PublicEvidenceSummary` 展示组件/区块（`public-wish-content-view.tsx`、`wish-card.tsx`）、`public-wish-participation.tsx`（参与验证三选一 + 确认勾选 + 成功/重复反馈）挂载 `app/wishes/[slug]/page.tsx`；`wish-form.tsx` 预览补 `evidenceSummary`；`app/discover/page.tsx` 与 `app/page.tsx` 文案更新（保留 `public-shell.spec.ts` 断言的标题与可见文案或同步更新断言）。
   - `/validated` 真实 `status='validated'` 列表（含空态说明）。
   - 私有详情 `/wishes/edit/[wishId]`：证据面板（新增/核验）、流转面板（含 Readiness 缺失码与 Moderator 例外勾选）、五维评估表单与版本历史。
   - `/moderation` 平台审核后台页 + `components/moderation/*`（非 Moderator 访问显示 404 `notFound()`，页面不泄露私有数据）；`SiteHeader` 给 `isPlatformModerator` 显示“内容审核”入口；`workspace-shell.tsx` 与工作区 Overview 接入真实验证入口与计数（Brief/建造仍标 M4–M5）。
   —— 验证方式：`pnpm typecheck`、`pnpm lint`（0 warning）。
7. E2E（Playwright）：
   - 新增 `tests/e2e/m3-evidence-triage.spec.ts`（注册/登录多角色：公开需求→参与意愿三分开与重复反馈→公开摘要计数无 PII→两步分诊与越权拒绝→五维评估理由展示→validated 出现在 `/validated`→`/moderation` 非 Moderator 拒绝→390px 无横向溢出；`afterAll` 彻底清理测试用户、Moderator 标记、证据、评估、审计与工作区）。
   - 同步 `tests/e2e/m2-wishes.spec.ts` 公共键数组（12/18）与 `afterAll` 清理。
   —— 验证方式：干净 `.next` + 带 `.env` 与无 `.env` `pnpm build` 后，`E2E_PORT=3100 pnpm test:e2e` 全绿；3100 无残留监听。
8. 全量关口与收尾文档：
   - `format:check`、`lint`（0 warning）、`typecheck`、unit、真实 PG integration、安全清理 `.next`（ReparsePoint 先 `cmd /c rmdir`）后带/无 `.env` `build`（`try/finally` 恢复 `.env`）、E2E、fresh 临时库 `migrate deploy` + `seed`×2（确认 0 业务行、10 类别后 DROP）、`docker compose config --quiet`。
   - 更新 `docs/IMPLEMENTATION_STATUS.md`、`docs/IMPLEMENTATION_PLAN.md`（C-02 关闭、C-03/C-04/C-11/C-12 按 M3 范围更新、其余保持开放）、`HANDOFF.md`、`README.md`、`AGENTS.md` `## State`（保留 Next.js 自动块）、`CHANGES.log` 追加 `[2026-12-31]`。
   —— 验证方式：全部命令实际输出记录；`git status --short` 与 `git check-ignore` 核对无敏感/产物文件；本地 Conventional Commit（不 push）。

## 风险与回滚

- 风险 1：公共 DTO 字段增加波及 M2 测试/预览字面量。
  缓解：一次性全局搜索 `toPublicWishSummary`/`toPublicWishDetail`/`SUMMARY_KEYS`/`EXPECTED_PUBLIC_DETAIL_KEYS`/`previewWish` 同步改；`toPublicWishSummary`/`toPublicWishDetail` 第二参数给默认空摘要工厂，纯函数调用不破。
- 风险 2：参与去重部分唯一索引并发冲突变 500。
  缓解：事务内先锁 Wish 行再查重，且捕获 Prisma `P2002` 映射为 409 `EVIDENCE_DUPLICATE`；测试并发双请求只成功 1 条。
- 风险 3：测试用户给非本人 Wish 添加证据/评估，因 `ON DELETE RESTRICT` 阻塞清理。
  缓解：`IntegrationFixture.cleanup()` 与 E2E `afterAll` 显式先删测试 actor 相关的 `evidence`、`opportunity_assessments`、`wishStatusHistory`、`auditLog`、`idempotencyKey`，再删 Wish/工作区/用户；跑完核查 `@example.test` 残留为 0。
- 风险 4：构建切换 `.env` 或清理 `.next` 损坏环境。
  缓解：PowerShell `try/finally` 备份恢复 `.env`；`.next` 先清 ReparsePoint 再删除；不触碰 `.env` 内容以外的配置。
- 回滚：M3 为独立迁移与新增模块/路由，回滚代码后数据库新增表不影响 M1/M2 运行；如需回退库结构，在临时分支用 `prisma migrate reset` 重建本地库（生产未部署 M3，无线上数据风险）。

## 测试计划

- 单元（`tests/unit/m3-*.test.ts` 与既有 DTO/policy 测试更新）：
  - 转换图白名单、跳级与 M4/M5 目标 409 分类、原因必填规则、恢复权限矩阵。
  - `ReadinessPolicy` `m3-v1` 各缺失码、独立证据去重（排除 owner 与 rejected）、高质量证据仅认 `verified` 的 `workflow_data`（`sample_offer` 不算）、硬前提 `waivable=false`。
  - 8 类 `payload` strict 拒绝多余键、URL 仅 `http/https`（拒绝 `javascript:`、`data:`、`ftp:`、相对路径）、`actual_payment` 拒绝、伪造 `actorUserId`/`verificationStatus`/`verifiedBy` 400、`sourceLabel` 必填、`workspace` scope 个人需求拒绝。
  - 五维三键必填、`evidenceRefs` 空时 rationale 必含“证据不足”、拒绝 `totalScore`/`assessedBy`/`version` 注入、公开摘要纯函数聚合与白名单。
- 真实 PG 集成（`tests/integration/m3-*.test.ts`，覆盖 AT-007/008/009/010/011/001/022/025 与安全清单）：
  - 走 HTTP Route Handler（`withApiHandler` 导出函数直接以 `Request` 调用或用真实 DB service 层 + 关键 HTTP 层验证；参考现有 M2 integration 范式直接调用 handler 并传 `params` Promise）验证状态码、错误结构（`error.code/message/requestId`，无 stack/SQL）、`Retry-After` 头。
  - 同事务验证：流转后 `wishes.status`、`wish_status_history` 行数、`audit_logs` 同时增加；权限失败时三者均不变。
  - 并发重复参与提交只落 1 条且另 1 条为 409（或 P2002 映射后均为预期结果）；幂等 replay 200 不新增行/审计、异参 409；限流第 61 次 429（可用修改最早证据 `created_at` 或导出常量后批量插入模拟，不拖慢测试）。
  - 私有 `evidence` 正文/邮箱永不出现在 `/public/wishes` 列表与详情 JSON 字符串中；`visibility='public'` 但非 `consent_scope='public'` 的证据不计入公共摘要。
- Playwright E2E（`tests/e2e/m3-evidence-triage.spec.ts`）：
  - 覆盖真实浏览器端到端主链路（发现 → 参与 → 分诊两步 → 评估 → `validated` 与 `/validated` → 审核后台权限与移动端 390px），并跑全量既有 E2E 防回归。
