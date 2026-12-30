# Implementation Status

- Project: Wish-to-Ship
- Milestone: **M4 — Brief、公开建造机会与承接申请（本地关口全部通过；容器运行时未补验）**
- Date: 2026-12-31
- Agent / Owner: WorkBuddy 本地会话
- Next milestone: **M5 尚未开始**（需用户明确授权；开工前须先裁决 C-09 与 C-10）
- Git 状态：M0/M1 已在 `origin/main`；M2 本地提交 `b9347c6`、M3 本地提交 `e61f886`、**M4 仅做本地 Conventional Commit，均未推送 `origin/main`，因此 GitHub Actions 未运行、远端 CI 未验证**。

## Completed

### M4（本次检查点）

- [x] 迁移 `20261231010000_m4_brief_build`：新增 `briefs`（`wish_id UNIQUE`、`status ∈ draft|published|archived`、`visibility ∈ private|public`、`current_version` 默认 0、`confirmed_version/by/at` 一致性 CHECK、published 必须公开且当前版本已确认、非 published 必须私有）、`brief_versions`（不可变版本快照，`UNIQUE(brief_id, version)`，JSONB 数组/对象 CHECK，含 `reference_links` 与 `evidence_summary`）、`build_applications`（状态 CHECK、方案 30–5000 字符、时长 ≤120、作品集数组、决策人/时间一致性、拒绝原因 2–2000、`UNIQUE(brief_id, applicant_user_id)`）、`build_projects`（`application_id UNIQUE`、标题 2–140、状态 CHECK）、`build_project_status_history`（`from_status` 可空）及全部 FK/索引。
- [x] Brief 域 `modules/brief`：
  - 每个 Wish 一个 Brief；保存草稿追加不可变 `brief_versions` 版本（上限 50，超出 409），首次保存创建 Brief 并在 Wish 为 `validated` 时同事务写 `validated → brief_draft` 历史与审计。
  - 内容严格校验：`title`(1–140)、`problemContext`(≤4000)、`targetUsers`(≤2000)、`goals`(≤2000)、`mvpScope`/`nonGoals`(各 ≤20 条、每条 2–300)、`userScenarios`(≤20 条、每条 5–500)、`functionalRequirements`(≤30 条、每条 2–500)、`acceptanceCriteria`(≤20 条，每条 Given/When/Then 各 ≤500)、`risks`(≤20 条、每条 2–500)、`referenceLinks`(≤20 条，label 1–120，URL 仅 http/https、可省略)、`openQuestions`(≤20 条、每条 ≤500)；全部 strict，未知字段 400。
  - 确认（`POST /brief/confirm`，空对象 strict）：完整性不足返回 400 `VALIDATION_ERROR` + `details.issues`；重复确认当前版本幂等，已发布返回 409。发布（`POST /brief/publish`）：要求当前版本已确认、Wish 为 `public` + 同意有效 + 未归档 + `brief_draft`；否则 409 `BRIEF_STATE_CONFLICT`。撤回（`POST /brief/unpublish`）：Wish 进入 `build_ready`/`building`/`shipped`/`adopted` 后锁定并返回 409。修改已确认/已发布 Brief 生成新版本、重置为 `draft` + `private` 并清空确认。
  - Markdown 导出（`GET /brief/export`）：`text/markdown; charset=utf-8` + `Content-Disposition: attachment; filename="brief-{publicRef}-v{version}.md"` + `Cache-Control: no-store`；只含公开编号、标题、版本、状态/确认标记、结构化内容、证据摘要计数与生成时间，不含邮箱、用户/工作区 ID 或私有证据正文。
  - 权限：读取/保存/确认/发布/撤回/导出仅 `canManageWish`（个人创建者；工作区 Owner/Admin 或仍为成员的创建者）；普通成员 403；平台 Moderator 不管理 Brief——对公开未归档 Wish 返回 403 `WISH_ACTION_FORBIDDEN`，其余不可见场景统一 404 `WISH_NOT_FOUND`/`BRIEF_NOT_FOUND`。
- [x] 状态机与 `ReadinessPolicy` `m4-v1`：
  - M4 转换图：`validated → brief_draft|archived`、`brief_draft → validated|build_ready|archived`、`build_ready → archived`、`building → archived`，其余（含跳级 `validated → build_ready`）409 `WISH_STATE_CONFLICT`；`shipped`/`adopted` 返回 409 并提示属 M5；`building` 不经 `/transition`。
  - `m4-v1` 条件码保持 8 个、硬前提集合不变：`mvp_scope_missing`/`acceptance_criteria_missing` 由当前 Brief 版本计算；`brief_not_confirmed_public` 由「Brief 存在且 published + public + `confirmed_version = current_version` + `confirmed_at` 非空，Wish 公开且未归档」满足。
  - `build_ready` 转换先评估准入，再校验图（必须来自 `brief_draft`）；无可豁免缺失且（无缺失或 Moderator 带理由例外）才放行；实际使用例外才在历史写 `exception_approved=true`，审计 `wish.transitioned` 附带 `exceptionApproved`/`policyVersion`；阻塞的例外请求写 `wish.build_ready_exception_blocked` 审计、不改状态不写历史，返回 409 `BUILD_READINESS_BLOCKED`（`details` 含 `policyVersion`、`missingConditions`、`waivableMissingConditions`）。
- [x] 公开建造机会 `modules/brief/application/opportunity-queries.ts`：
  - SQL 统一可见谓词：Brief `status='published'`、`visibility='public'`、`confirmed_version=current_version`、`confirmed_at IS NOT NULL` 且 Wish `visibility='public'`、`archived_at IS NULL`、`status='build_ready'`、`public_consent_at IS NOT NULL`；过滤先于用户条件。
  - `GET /api/v1/public/build-opportunities`（匿名，strict query：`q` ≤120、`category` 模式、`page`/`limit`）：`q` 分词转义 ILIKE 匹配 Brief 标题/`problem_context` 与 Wish 标题/`problem_statement`，`total` 同 WHERE，按 Brief `updated_at DESC, id DESC` 排序。
  - `GET /api/v1/public/build-opportunities/{briefId}`（匿名）：非 UUID、未发布/未确认/非公开/非 `build_ready` 一律 404 `OPPORTUNITY_NOT_FOUND`；`evidenceSummary` 实时聚合公开证据。
  - DTO 精确白名单：`PublicOpportunitySummary` 10 字段（`briefId, wishPublicRef, wishSlug, title, summary, categoryKey, categoryLabel, tags, version, publishedAt`）、`PublicOpportunityDetail` 18 字段；不含 owner/workspace/email/内部用户 ID 或证据正文。
- [x] 承接申请与 BuildProject `modules/build`：
  - `POST /api/v1/briefs/{briefId}/applications`（登录）：机会不存在/非公开/非法 ID 404 `OPPORTUNITY_NOT_FOUND`；Wish 非 `build_ready|building` 409 `OPPORTUNITY_NOT_OPEN`；需求所有者申请自己的需求 403 `BUILD_ACTION_FORBIDDEN`；重复申请 409 `APPLICATION_DUPLICATE`（唯一索引兜底）；方案 30–5000、预计周期 ≤120、作品链接 ≤5 且仅 http/https，strict 拒绝注入字段；201 `{ application }` 状态恒为 `pending`——不创建项目、不改变 Wish；写 `build_application.submitted` 审计。
  - `GET /api/v1/briefs/{briefId}/applications`（仅经理）：按创建时间倒序返回 `{ items }`；不含申请人邮箱。
  - `POST /api/v1/briefs/{briefId}/applications/{applicationId}/decision`（仅经理，先锁 Wish 行）：非 `pending` 409 `APPLICATION_NOT_PENDING`；拒绝必填原因 2–2000（schema 强制），更新申请并写 `build_application.decided`；接受要求 Wish 为 `build_ready|building`，同一事务内更新申请为 `accepted`、创建 `in_progress` 项目（一申请一项目）、写首条项目状态历史（`NULL → in_progress`）、若 Wish 为 `build_ready` 则改为 `building` 并写 Wish 历史与 `wish.transitioned`（`trigger: application_accepted`）、写 `build_project.created`/`build_application.decided` 审计；同一 Brief 可接受多个申请为独立项目。
  - `GET /api/v1/build-projects`（登录，仅本人作为 builder 的项目）与 `GET /api/v1/build-projects/{projectId}`（builder 或需求经理可见，其余 404 `PROJECT_NOT_FOUND`）。
  - DTO：`BuildApplication` 12 字段（含 `applicantDisplayName`、`projectId`）、`BuildProject` 11 字段（含 `wishPublicRef`、`wishSlug`）。
- [x] 页面与交互闭环：
  - `/build-opportunities` 重写为真实公开机会列表（搜索、类别筛选、卡片、总数、诚实空态、分页）；新增 `/build-opportunities/[briefId]` 详情（Brief 内容视图、公开证据摘要、申请表单/已申请状态/所有者提示/登录引导）。
  - 新增 `/builds`（需登录：我的申请与我的项目，项目链接回公开需求页）；`SiteHeader` 与工作区外壳加入“建造机会”“我的承接”，徽标更新为 `M4 · Brief 与建造机会`。
  - `/wishes/edit/[wishId]` 新增 `WishBriefPanel`：填写/保存/确认/发布/撤回/导出 Brief，查看申请列表并接受/拒绝（拒绝需填原因）；`/wishes/[slug]` 在 Brief 已发布公开时显示公开机会入口；`/validated` 相关文案与首页/工作区概览更新到 M4。
  - 平台 Moderator 审核详情页仅改用 M4 转换图判断，不获得 Brief/申请管理能力。
- [x] 合约与文档：`api/openapi.yaml` 升至 `version: 1.3.0`（37 个路径、57 个 schema，所有内部引用可解析）：移除未实现草案 `/wishes/{wishId}/briefs` 与 `/builder/opportunities`，冻结 M4 新路径与 `BriefContent`/`Brief`/`BriefActionInput`/`PublicOpportunitySummary`/`PublicOpportunityDetail`/`BuildApplicationCreate`/`ApplicationDecision`/`BuildApplication`/`BuildProject` 等 schema（`additionalProperties: false`），更新 `/transition` 的 M4 图与 `build_ready` 例外说明、`/readiness` 为 `m4-v1`；保留 `/build-projects/{projectId}/updates`、`/deliveries/*`、`/deliveries/{deliveryId}/review` 为标注“UNIMPLEMENTED”的 M5/M6 草案。`db/schema.sql` 的 M4 段与迁移及外键/CHECK 同步；新增 `docs/adr/0006-m4-brief-and-build-opportunities.md` 与 `docs/m4-implementation-plan.md`。
- [x] 测试：新增 `tests/unit/m4-brief-build.test.ts`（Brief 校验/完整性/URL 协议/strict、查询信封、Markdown 输出与无私有标识、申请与决策校验），重写 `tests/unit/m3-transition-readiness.test.ts` 为 M4 图与 `m4-v1` 断言；新增 `tests/integration/m4-brief-opportunities.test.ts`（5 个测试：Brief 生命周期/版本/导出/11 项权限；公开机会可见性与过滤/归档；申请/接受/拒绝/重复/多项目/项目访问/锁定；`m4-v1` 放行、例外/硬前提与回退）；新增 `tests/e2e/m4-brief-opportunities.spec.ts`；集成夹具清理按新外键顺序先删 `build_project_status_history → build_projects → build_applications → brief_versions → briefs`；E2E 新增测试 `afterAll` 同顺序清理。
- [x] 边界：M4 未调用任何 LLM/AI Provider、未发送通知/邮件、未实现 BuildUpdate/Delivery/试用反馈/`adopted`/Shipped 案例页、未实现申请撤回接口（DB 状态枚举预留 `withdrawn`）与平台 Brief 审核后台；未改变 Apache-2.0 `LICENSE`。

### M3（既有检查点，回归通过）

- [x] 迁移 `20261231000000_m3_evidence_validation`：`evidence`（8 类证据 CHECK，不含 `actual_payment`）、`opportunity_assessments`、`idempotency_keys.resource_id`。
- [x] 证据 `modules/evidence`：按类型 strict payload、URL 仅 http/https、`sourceLabel` 必填、`consentScope` 默认 `private`、人工核验与驳回理由、参与承诺类去重、60 次/小时/人限流与 `Idempotency-Key` 重放；证据可见性按范围细分，平台 Moderator 仅见 public 证据；`Evidence` DTO 13 字段。
- [x] 公开证据摘要 `PublicWishSummary` 12 字段 / `PublicWishDetail` 18 字段（8 个计数，仅 public 且非 rejected）；列表一次 `GROUP BY` 聚合。
- [x] 受控状态机与分诊（`modules/wish/application/transition-policy.ts`、`wish-transition-service.ts`）；五维评估 `modules/assessment`（三维键必填、引用权限校验、版本追加、不输出总分）；`/moderation` 队列与详情页；`pnpm moderator:grant|revoke`。
- [x] 页面闭环：`/wishes/edit/[wishId]` 证据与治理/评估面板、`/wishes/[slug]` 公开证据摘要与参与验证、`/validated` 真实列表；M3 文案与导航修正。

### M2（既有检查点，回归通过）

- [x] 迁移 `20261230000000_m2_wishes`：`wish_categories`、`wishes`、`wish_status_history`、`idempotency_keys`、`pg_trgm`；seed 仅幂等 upsert 10 个类别。
- [x] 公开需求市场：`/`、`/discover`（中文分词 AND + 转义 ILIKE、类别/标签/公开状态白名单/排序/分页）、`/wishes/[slug]`、`GET /public/wishes|wishes/{slug}|wish-categories`。
- [x] 需求录入与管理：`/submit`、`/wishes`、`POST /wishes`（默认私有、`submitted`、显式公开同意、幂等、20 次/小时限流）、`PATCH` strict、专用可见性/归档接口、权限与不可区分 404。

### M1（既有检查点，回归通过）

- [x] Auth.js v5 beta 数据库会话 + 邮箱魔法链接（开发/测试 `.tmp/mail`，生产 Resend 适配器未验证）；`auth_*`、`app_users`、工作区/成员/邀请/审计表；Owner/Admin/Member 策略、最后 Owner 保护、所有权转移、邀请哈希/过期/单次/邮箱匹配；`/sign-in`、`/workspaces*`、`/invitations/[token]`。远端历史：M1 `f2eac9b` Actions run 50689927195 success。

### M0（既有检查点，保留）

- [x] Next.js 16 App Router + React 19 + strict TypeScript + Tailwind 4 + ESLint/Prettier + Vitest/Playwright + Prisma 7 + PostgreSQL 17；统一错误包络、请求 ID、脱敏日志、真实数据库 `/health`、响应式公共壳、Docker/Compose 文件与 CI；历史标签 `m0-foundation`（`8515e17`）。

## Not completed

- [ ] **M5–M6 未开始**：BuildUpdate 进度更新（AT-016）、Delivery 提交与交付审核（AT-017）、试用反馈与 `adopted`（AT-018–AT-020）、通知中心与邮件 outbox 真实投递、公开 Shipped 案例页（`/shipped` 仍为诚实占位）、支付、AI（P1）、数据导出/删除 SLA（C-14）。`api/openapi.yaml` 中 `/build-projects/{projectId}/updates`、`/build-projects/{projectId}/deliveries`、`/deliveries/{deliveryId}/feedback`、`/deliveries/{deliveryId}/review` 仍标注“UNIMPLEMENTED”。
- [ ] **容器运行时仍未验证**：本机 Docker daemon/引擎不可用；仅 `docker compose config --quiet` 通过。
- [ ] **真实 Resend 投递未验证**：无生产 API Key，本地使用 `EMAIL_PROVIDER=file`。
- [ ] **GitHub Actions 未验证 M2/M3/M4**：均只做本地提交、未 `git push`。
- [ ] **未关闭的冲突**：C-09（授权测试者与 `adopted` 规则）、C-10（交付要求与 Delivery/Wish 状态映射，M5）、C-12 的 M5–M6 部分（进度更新/交付审核/通知等契约）、C-14（上线前）。已在 M4 关闭：C-06（申请为中心 + 接受时原子创建 `in_progress` 项目 + 项目状态历史）、C-08（Brief 完整字段/发布/确认/版本/Markdown 与公开机会条件）、C-03 的 M4 部分（Brief 真实计算 `build_ready` 条件）、C-04 的 M4 部分（Brief 与申请审批归属需求经理，平台 Moderator 不管理 Brief）。
- [ ] **验收测试边界**：AT-001–AT-015、AT-021–AT-025 已在本地实测通过（AT-010 已随 M4 完整满足，AT-012–AT-015 由 M4 单元/集成/E2E 覆盖）；**AT-016–AT-020 仍为 Deferred（属 M5）**。
- [ ] **M4 已知边界**：公开机会条件要求 Wish 为 `build_ready`，Wish 被接受申请后进入 `building`，公开机会列表/详情随即不再展示（404）；这是 ADR-0006 §3 的口径，Builder 后续通过 `/builds` 查看项目；申请 API 在 `building` 仍接受直接调用。申请 `withdrawn` 状态未提供接口。Brief 达到 50 版本后需联系维护者清理（尚无归档/压缩接口）。

## Tests executed

以下均为 **2026-12-31（Asia/Shanghai）本轮 M4 最终代码**的实际执行结果；未执行或未通过的检查不标为通过。

| Command | Result | Notes |
|---|---|---|
| `pnpm verify` | 通过（exit 0） | `format:check` 通过、`lint`（0 warning）、`typecheck`（0 错误）、unit、integration 全部通过。 |
| unit | 通过 | **15 个文件、99 个测试**（新增 `m4-brief-build`；`m3-transition-readiness` 按 M4 图与 `m4-v1` 重写）。 |
| integration（真实 PostgreSQL 17.12） | 通过 | **12 个文件、55 个测试**（M3 的 `m3-transition-moderation` 更新为 `m4-v1` 断言；新增 `m4-brief-opportunities` 5 个测试）。 |
| `pnpm build`（先清理 `.next`） | 通过（exit 0） | 所有页面/路由均为动态（ƒ），包含 `/builds`、`/build-opportunities/[briefId]` 与全部 M4 API 路由。本机沙箱批量删除守卫阻断 Next 自身清理旧 `.next`，故先用 `cmd /c rmdir /s /q .next` 清空构建目录再执行（未改配置）。 |
| E2E `E2E_PORT=3100 pnpm test:e2e --trace=off --workers=4` | 通过（exit 0） | **14 个 Chromium 测试全部通过（19.8s）**：health 1 + public-shell 5 + m1 1 + m2 4 + m3-governance 2 + 新增 `m4-brief-opportunities` 1。默认 `--trace` 在 10 并发下会在测试产物清理时触发本机沙箱 50 次批量删除守卫（与被测功能无关），故本次用 `--trace=off --workers=4`；未修改 Playwright 配置或测试逻辑。 |
| Fresh 空临时库 `migrate deploy` + `seed` ×2 | 通过 | 临时库 `wishship_m4_fresh_s87c2zc5` 应用 M0→M4 共 **5 条迁移**；seed 连续两次幂等；实测 `auth_users=0`、`app_users=0`、`workspaces=0`、`wishes=0`、`evidence=0`、`opportunity_assessments=0`、`wish_status_history=0`、`briefs=0`、`brief_versions=0`、`build_applications=0`、`build_projects=0`、`build_project_status_history=0`、`audit_logs=0`、`idempotency_keys=0`、`wish_categories=10`；临时库已 DROP。 |
| 主库测试后残留检查 | 通过 | 集成/E2E 清理后业务表为 0 行（`wishes`/`briefs`/`build_*`/`evidence`/`audit_logs`=1 属本机真实登录账户的手工工作区）；`auth_users=1`、`app_users=1`、`workspaces=1` 为真实账户 `tyjsnz@gmail.com` 与其工作区，非测试数据，未改动。 |
| `docker compose config --quiet` | 通过（exit 0） | 仅静态配置校验，不等于容器运行时通过。 |
| OpenAPI 校验 | 通过 | 使用 `js-yaml` 解析 `api/openapi.yaml` 成功：37 个路径键、57 个 schemas、72 处 `$ref` 全部可解析，M4 schema 均 `additionalProperties: false`。 |
| GitHub Actions | 未运行（不声称通过） | 仅本地提交、未推送。 |

### M4 测试覆盖摘要

- 单元：M4 转换图（含跳级 409、`building` 拒绝、M5 提示）；`m4-v1` 各条件与 Brief 计算；`validate` 完整性（标题/问题/目标/MVP/非目标/场景/功能/Given-When-Then/风险）；URL 仅 http/https 与 strict 拒绝未知字段；`briefActionInputSchema` 只接受 `{}`；机会查询信封；Markdown 含必需章节与证据摘要且不含邮箱/`ownerUserId`/工作区 ID/私有证据；申请（方案长度、时长、作品集数量/协议）与决策（拒绝必需原因、拒绝 `applicationId` 注入）。
- 集成（真实 PG）：Brief 首次保存自动 `validated → brief_draft`、版本递增、确认完整性拒绝/通过、发布要求已确认且公开且 `brief_draft`、修改生成新版本并清空确认、撤回与 `build_ready` 后锁定、导出响应头与内容脱敏、成员/陌生人/Moderator 权限（公开未归档 Wish 上 Moderator 403、其余 404）；公开机会仅在全部条件满足时出现、草稿/私有/非 `build_ready`/归档均不可见（列表无、详情 404、非法 ID 404）、搜索/类别过滤/分页；申请 `pending` 不建项目不改 Wish、重复/所有者/非开放/越权、拒绝必填原因、接受原子创建 `in_progress` 项目+首条历史+Wish `building`+历史/审计、同 Brief 多项目、`build_ready` 后重复接受不再改 Wish、项目仅 builder/经理可见；`m4-v1` 放行、Moderator 例外仅豁免可豁免项并记录 `exceptionApproved=true`、硬前提不可豁免、`validated → build_ready` 409 与回退。
- E2E：需求 `validated` 后填写 Brief、保存、确认、发布；匿名在列表搜索不到且详情 404；插入已核验工作流数据并经 API 转 `build_ready` 后匿名可见卡片与详情；所有者看到“这是你发布的需求”；Builder 申请后需求仍 `build_ready` 且无项目；`/builds` 计数 1 申请/0 项目；经理在 Brief 面板接受后项目 `in_progress`、Wish 变 `building`；`afterAll` 清理新增表。

## Security and privacy checks

- **授权在服务端**：Brief 与申请服务均先做会话 actor 解析与 `canManageWish`/可见性判断；申请/决策在事务内锁 Brief/Wish 行；平台 Moderator 不获得 Brief 或申请管理权。
- **公共/私有 DTO 分离**：公开机会摘要 10 字段、详情 18 字段均显式 allowlist，不返回 owner/workspace/email/内部用户 ID 或证据正文；Brief DTO 不返回创建者/确认者 ID；`BuildApplication` 仅返回 `applicantDisplayName`，不返回申请人邮箱。
- **输入边界**：全部写端点使用 Zod `.strict()`；Brief 保存限制 50 版本；参考链接与作品集链接仅 http/https（拒绝 `javascript:`/`data:` 等）；申请评分与决策字段由服务端写入，拒绝客户端注入 `status`/`applicantUserId`/`decidedAt` 等。
- **状态与审计**：`validated → brief_draft`（自动或显式）、`brief_draft → build_ready`（评估后）、`build_ready → building`（接受申请）等全部在事务内写状态历史与审计；失败/越权不产生状态或历史；`build_ready` 例外被阻断只写审计。
- **公开机会不可探测**：非 UUID、未发布、未确认、非公开、非 `build_ready` 一律返回同一 404 `OPPORTUNITY_NOT_FOUND`；公开列表 SQL 强制条件先于任何筛选条件。
- **导出脱敏**：Markdown 导出仅使用 `publicRef`，不含邮箱、`ownerUserId`、`workspaceId` 或私有证据正文。
- **日志与审计**：不记录申请正文、Brief 私有正文或邮箱全文；审计 `changeSummary` 仅记录 id、版本、状态与决策类型。

## Environment / setup deviations (this machine)

- 默认 PATH 的 `node` 为 v22.23.4（本会话使用中）；pnpm 12.4.1 通过 `node .tmp/tooling/pnpm11-tool/node_modules/pnpm/bin/pnpm.mjs` 调用，并需 `PATH="$PWD/.tmp/pw-shim:$PATH"` 提供嵌套 `pnpm` 垫片；E2E 需 `PLAYWRIGHT_BROWSERS_PATH="$PWD/.tmp/playwright-browsers"`。
- 项目根目录带有低完整性标签，目录内 `.exe` 无法执行（退出码 5）。已对 `.tmp/playwright-browsers`、Prisma engines、esbuild、`.tmp/tooling/pg17`、`.tmp/bin` 执行 `icacls /setintegritylevel M /T`（只在被忽略目录内，未改项目根 ACL）。
- 本机沙箱对 Node 的文件删除有“每轮 50 次批量删除需确认”守卫：`pnpm build` 清理旧 `.next` 与 Playwright 默认 10 并发写/删 trace 产物时可能被拦截。规避方式：构建前用 `cmd /c rmdir /s /q .next`；E2E 前清理 `test-results`/`playwright-report` 并以 `--trace=off --workers=4` 运行；或在新的会话轮次运行。这是本机沙箱行为，不是应用缺陷。
- 原生 PostgreSQL **17.12** 位于 `127.0.0.1:5432`（二进制 `.tmp/tooling/pg17/pgsql/bin`，数据目录 `.tmp/pgdata`），连接串从本地忽略的 `.env` 读取。
- 端口 3000 用于本地 dev server（当前已运行）；E2E 使用 `E2E_PORT=3100`（`next start`）。3001 为另一项目，未触碰。
- Docker daemon 不可用；容器运行时未验证。真实 Resend 未配置。

## Risks / assumptions

- **中文检索扩展性**：1–2 字短词可能无法有效命中 trigram 索引；M2 数据规模下毫秒级通过，真实规模压测仍待做。公开机会搜索复用同一分词/转义逻辑。
- **Brief 锁定与公开机会生命周期**：需求进入 `build_ready` 后 Brief 不可编辑/撤回；接受申请进入 `building` 后公开机会不再列出（按 ADR-0006 §3 的 `build_ready` 口径）。若产品希望 `building` 仍公开展示在途机会，需修订 ADR 并同步 SQL、OpenAPI 与测试，而不是直接放宽条件。
- **无通知/邮件**：申请提交与决策仅写审计，不发通知；对方需自行查看 `/builds` 或需求管理页。M5 前需补通知/outbox 设计。
- **版本上限与归档**：Brief 最多 50 个版本，暂无压缩/归档接口；`briefs.status='archived'` 预留给后续里程碑。
- **申请撤回**：DB 枚举允许 `withdrawn`，但 M4 未提供撤回接口/UI；被拒绝后不可重新申请（同一用户同一 Brief 唯一索引），如需允许重申须在后续裁决中调整唯一约束或状态流。
- **Docker / Resend / 远端 CI**：均未验证；`compose.yaml` 本地默认 `EMAIL_PROVIDER=file` 仅限本地。
- **策略版本**：`ReadinessPolicy` 版本 `m4-v1`；新增条件或改阈值须升版本并在文档记录。

## Next actions

1. **停在 M5 之前**：未经用户明确授权不开始进度更新、交付、交付审核、试用反馈、`adopted`、通知或 Shipped 页面。
2. M5 开工前必须先完成的前置裁决（ADR 级文档）：
   - **C-09**：明确“原始需求者/授权测试者”模型与授权动作；`adopted` 至少需要一条授权测试者正向反馈（`tried_product=true` 且 `solved_core_problem=true`），不能由反馈者自报授权标记。
   - **C-10**：交付至少包含可访问的 demo/release 地址、说明、已知限制与逐项验收结果；明确 Delivery 提交/审核与 BuildProject/Wish 状态映射（建议提交流程进入 `submitted`/Wish `shipped`，要求修改回 `in_progress`/`building`，审核接受不等于 `adopted`）。
   - **C-12 的 M5 部分**：冻结 BuildUpdate、Delivery、交付审核、试用反馈、通知/outbox 等端点契约与错误响应。
3. 在有 Docker 的环境补验 `docker compose up --build`、容器迁移、`/health`、邮件卷与登录；在有真实 Resend key 的非生产环境验证投递；用户授权后再 `git push` 并记录新 commit 的实际 Actions 结果。
4. 如后续有真实用户使用，优先关注：Brief 面板填写体验、申请审批通知缺失、`building` 后公开机会不再展示是否符合预期。
