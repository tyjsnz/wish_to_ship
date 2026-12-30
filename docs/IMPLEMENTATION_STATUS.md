# Implementation Status

- Project: Wish-to-Ship
- Milestone: **M3 — 证据收集、分诊状态机、五维机会评估与平台审核（本地关口全部通过；容器运行时未补验）**
- Date: 2026-12-31
- Agent / Owner: WorkBuddy 本地会话
- Next milestone: **M4 尚未开始**（需用户明确授权；开工前须先裁决 C-06 与 C-08）
- Git 状态：M0/M1 已在 `origin/main`；M2 本地提交 `b9347c6`、**未推送**；**M3 仅做本地 Conventional Commit，不推送 `origin/main`，因此 GitHub Actions 未运行、远端 CI 未验证**。

## Completed

### M3（本次检查点）

- [x] 迁移 `20261231000000_m3_evidence_validation`：新增 `evidence`（8 类证据 CHECK，不含 `actual_payment`；`summary` 3–4000、`source_label` 必填；`consent_scope`/`verification_status` CHECK；`verification_status` 与 `verified_by`/`verified_at` 双向一致 CHECK；`payload` 必须为 JSON object；参与承诺类 `(wish_id, actor_user_id, evidence_type)` 部分唯一索引）、`opportunity_assessments`（`UNIQUE(wish_id, version)`、五维 JSONB 形状 CHECK 含 `rating`/`rationale`/`evidenceRefs`）、`idempotency_keys.resource_id` 可空列。同步 `prisma/schema.prisma`、`db/schema.sql`。
- [x] 证据域 `modules/evidence`：8 类 `payload` strict 按类型校验（URL 仅 `http/https`，拒绝 `javascript:`/`data:`/相对路径）；`sourceLabel` 必填；`consentScope` 默认 `private`，个人需求拒绝 `workspace`；新建恒 `unverified`，客户端传 `verificationStatus`/`verifiedBy`/`wishId` 等被 strict 拒绝；参与承诺类按 `(wish, actor, type)` 去重（锁 Wish 行 + 唯一索引冲突兜底 409 `EVIDENCE_DUPLICATE`）；证据创建 60 次/小时/人限流（429 + `Retry-After`）与 `Idempotency-Key` 重放（200 不写审计不耗配额，异参 409）；核验/驳回/重置（`rejected` 必填理由）写 `evidence.verification_changed` 审计。
- [x] 证据可见性与 DTO：私有读者可见 `public`/`workspace` 范围，`private` 仅作者本人或管理角色可见；平台 Moderator 对公开需求仅可见 `public` 范围证据；`Evidence` DTO 13 字段显式白名单（无邮箱/displayName），列表按角色计算 `canVerify`；核验越权/不可见返回统一 404 `EVIDENCE_NOT_FOUND`。
- [x] 公开证据摘要（补全 AT-001）：`PublicWishSummary` 12 字段 / `PublicWishDetail` 18 字段（新增 `evidenceSummary` 8 个非负整数计数）；SQL 只聚合 `consent_scope='public' AND verification_status <> 'rejected'` 且所属需求公开可见的记录；列表一次 `GROUP BY` 聚合避免 N+1；永不输出证据正文、来源、外链或 `actorUserId`；公开详情/卡片展示分类型计数、去重参与人数，并标注付费意愿为“声明（非实际付款）”。
- [x] 受控状态机与分诊：新增 `modules/wish/application/transition-policy.ts`（M3 转换图，`submitted → triage → validating → validated`、`needs_info`/`not_now`/`archived`/恢复 `archived → triage`，不在图内一律 409 `WISH_STATE_CONFLICT`）与 `wish-transition-service.ts`（行锁重读、同事务更新 `status`、写 `wish_status_history` 与 `wish.transitioned` 审计）；`POST /wishes/{wishId}/transition`（strict schema，支持可选 `categoryKey` 与 `exceptionApproved`）；`GET /wishes/{wishId}/history` 授权只读；原因必填规则按 ADR-0005 §4；`PATCH /wishes/{wishId}` 继续拒绝 `status`。
- [x] 五维机会评估 `modules/assessment`：`problemStrength`/`evidenceQuality`/`solutionGap`/`mvpFeasibility`/`sustainability` 每维强制 `rating`/`rationale`/`evidenceRefs`；`evidenceRefs` 为空时 `rationale` 必须含“证据不足”；引用必须同 Wish 且调用者可查看（否则统一 400）；版本追加（`COALESCE(MAX(version),0)+1`）、`assessed_by` 服务端注入、拒绝 `totalScore`/`score`/`assessedBy`/`version`；`GET|POST /wishes/{wishId}/assessment`；`Assessment` DTO 13 字段白名单。
- [x] `ReadinessPolicy` `m3-v1` 与 `build_ready` 例外：`GET /wishes/{wishId}/readiness` 与 `POST /transition` 共用；独立证据（非 rejected、非 owner、按不同 actor 去重 ≥ 2）与高质量证据（`verified` 且 `workflow_data` 且非 owner）；硬前提 `public_consent_missing`/`brief_not_confirmed_public`/`policy_safety_blocked` 不可豁免；M3 因恒缺 `brief_not_confirmed_public`（及 Brief 条件）一律拒绝 `build_ready` 返回 409 `BUILD_READINESS_BLOCKED` + `details.missingConditions`/`policyVersion`；`exceptionApproved:true` 仅平台 Moderator 可提交且理由必填，被阻断时写 `wish.build_ready_exception_blocked` 审计但不改状态、不写历史。
- [x] 平台审核员：`GET /moderation/wishes` 仅 `is_platform_moderator=true` 可用（匿名 401、普通登录 403），只查 `visibility='public'` 需求并返回 20 字段 `ModerationWishItem`；`/moderation` 审核队列页与 `/moderation/wishes/[wishId]` 审核详情页（非审核员 `notFound()`；详情只展示公开内容与 public 范围证据，可核验证据、推进状态、查看评估）；`SiteHeader` 为审核员显示“审核队列”。平台 Moderator 对私有需求/私有证据一律 404，不获得私有读取通道。
- [x] 页面与交互闭环：
  - `/wishes/edit/[wishId]`：接入 `WishEvidencePanel`（新增/核验证据）与 `WishGovernancePanel`（受控流转按钮与原因必填提示、Readiness 清单、五维评估表单与版本历史）；`StatusHistoryList` 抽为共享组件并展示例外放行标记；归档恢复提示更新。
  - `/wishes/[slug]`：公开详情展示真实 `evidenceSummary` 与 `PublicWishParticipation`（样本/访谈/试用意愿三分开、默认 `private`、显式确认、重复 409 友好提示、未登录引导登录）。
  - `/validated`：替换占位页，展示真实 `visibility='public' AND status='validated'` 公开需求与空态说明。
  - `/`、`/discover`、工作区概览与外壳、`WishForm`、证据面板、归档说明：修正过时 M2/M3 文案；工作区概览新增真实验证进展统计（已验证 / 验证中）与“已开放 / 后续里程碑”能力卡片；`SiteHeader` 徽标为 `M3 · 证据与验证`。
- [x] 运维脚本：`scripts/set-moderator.mjs` + `pnpm moderator:grant <email>` / `pnpm moderator:revoke <email>`（按邮箱更新 `app_users.is_platform_moderator`，不写入 git 之外的内容）。
- [x] 契约与文档：`api/openapi.yaml` 升至 `version: 1.2.0`，冻结 M3 路径与 `PublicEvidenceSummary`/`Evidence`/`Assessment`/`ModerationWishItem`/`WishStatusHistoryItem`（6 字段）等 schema（`additionalProperties: false`，无 `allOf`）；`docs/ACCEPTANCE_TESTS.md` AT-008 已按 C-02 修订为 `submitted → triage → validating` 两步并补无权限断言；新增 `docs/adr/0005-m3-evidence-triage-and-assessment.md` 与 `docs/m3-implementation-plan.md`。
- [x] M3 未调用任何 LLM/AI Provider、未引入 Redis、未做文件上传/支付/自动合并，未改变 Apache-2.0 `LICENSE`。

### M2（既有检查点，回归通过）

- [x] 迁移 `20261230000000_m2_wishes`：`wish_categories`、`wishes`、`wish_status_history`、`idempotency_keys`、`pg_trgm` 与全部 CHECK/FK/索引；seed 仅幂等 upsert 10 个类别。
- [x] 公开需求市场：`/` 真实最新公开需求、`/discover` 中文分词 AND（转义 ILIKE）+ 类别/标签/公开状态白名单/排序/一致分页、`/wishes/[slug]` 匿名公开详情（私有/归档/不存在统一 404）、`GET /public/wishes`、`GET /public/wishes/{slug}`、`GET /public/wish-categories`。
- [x] 需求录入与管理：`/submit`、`/wishes`、`POST /wishes`（默认私有、初始 `submitted`、显式公开同意 `confirmPublicConsent===true`、`Idempotency-Key` 重放/冲突、20 次/小时创建限流 429 + `Retry-After`）、`PATCH` strict 拒绝 `visibility`/`status` 等服务器字段、`POST /wishes/{wishId}/visibility`（公开→私有清空 `publicConsentAt`，重新公开写严格递增的新时间戳）、`POST /wishes/{wishId}/archive`（仅 `submitted → archived`，行锁重读、重复/并发 409）。
- [x] 权限与不可区分 404：个人仅创建者；工作区当前成员读、创建者（仍为成员）或 Owner/Admin 管；退出成员/非成员/跨工作区/非 UUID 统一 404；公开可见无权管理 403 `WISH_ACTION_FORBIDDEN`；公开 DTO 11/17 字段白名单（M3 后为 12/18），私有 26 字段。
- [x] 页面与导航：`/submit`、`/wishes`、`/wishes/edit/[wishId]`、`WorkspaceShell` 的 `需求` 标签、工作区 Overview 真实计数；`/build-opportunities`、`/shipped` 仍为诚实占位页。

### M1（既有检查点，回归通过）

- [x] Auth.js v5 beta 数据库会话 + 邮箱魔法链接（开发/测试写 `.tmp/mail` JSON，生产适配器为 Resend）。
- [x] `auth_*` 四表、`app_users`、`workspaces`/`workspace_memberships`/`workspace_invitations`/`audit_logs`；服务端 `getActor()`/`requireActor()`、Owner/Admin/Member 策略、最后 Owner 保护、所有权转移、邀请哈希/过期/单次/邮箱匹配。
- [x] 页面 `/sign-in`、`/sign-in/check-email`、`/workspaces`、`/workspaces/[slug]`、`/workspaces/[slug]/members`、`/invitations/[token]`。
- [x] 远端历史：M1 提交 `f2eac9b` 的 GitHub Actions run 50689927195 **success**（仅代表 M1 当时提交）。

### M0（既有检查点，保留）

- [x] Next.js 16 App Router + React 19 + strict TypeScript + Tailwind 4 + ESLint/Prettier + Vitest/Playwright + Prisma 7 + PostgreSQL 17；统一错误包络、请求 ID、脱敏日志、真实数据库 `/health`、响应式公共壳、Docker/Compose 文件与 CI。
- [x] 历史标签 `m0-foundation`（`8515e17`，不移动/重打）。

## Not completed

- [ ] **M4–M6 未开始**：Brief（编辑/版本/确认/发布/Markdown 导出）、`validated → brief_draft → build_ready` 与 `ReadinessPolicy` 的 Brief 计算、公开 Build Opportunities 列表/详情、Builder 承接申请与负责人接受/拒绝、BuildProject 与项目状态历史、进度更新/交付/交付审核/试用反馈/`adopted`、通知与邮件 outbox、公开 Shipped 案例、支付、AI、数据导出/删除 SLA 均未实现。`api/openapi.yaml` 中 `POST /wishes/{wishId}/briefs` 与 `/briefs/*`、`/builder/*`、`/build-projects/*` 仍为明确标注“未实现”的 M4–M5 草案；`/build-opportunities`、`/shipped` 仍是诚实占位页。
- [ ] **容器运行时仍未验证**：本机 Docker daemon/引擎不可用；仅 `docker compose config --quiet` 通过。
- [ ] **真实 Resend 投递未验证**：无生产 API Key，本地使用 `EMAIL_PROVIDER=file`。
- [ ] **GitHub Actions 未验证 M2/M3**：均只做本地提交、未 `git push`。
- [ ] **未关闭的冲突**：C-03 的 M4 部分（`build_ready` 的 Brief 条件计算）、C-04 的模式与平台治理边界（M3 已实现平台审核员公开范围治理）、C-06（BuildProject 以申请为中心 + 项目状态历史）、C-08（Brief 字段/发布/确认/版本/Markdown 契约）、C-09/C-10（M5）、C-12 的 M4–M6 部分、C-14（上线前）。C-02 已在 M3 按用户授权关闭。
- [ ] **验收测试边界**：AT-001（含证据摘要）、AT-002–AT-009、AT-011、AT-021–AT-025 已通过（M2/M3 本地实测）；**AT-010 仅部分通过**（例外角色门禁、理由必填、审计与硬前提不可豁免已验证，真正转入 `build_ready` 待 M4 Brief 落地）；AT-012–AT-020 全部 Deferred（Brief/建造机会/申请/交付/试用反馈属 M4–M5）。

## Tests executed

以下均为 **2026-12-31（Asia/Shanghai）本轮 M3 最终代码**的实际执行结果；未执行或未通过的检查不标为通过。

| Command | Result | Notes |
|---|---|---|
| `pnpm verify` | 通过（exit 0） | `format:check`、`lint`（0 warning）、`typecheck`（0 错误）、unit、integration 全部通过。 |
| unit | 通过 | **14 个文件、88 个测试**（新增 `m3-transition-readiness`、`m3-validation-dto`）。 |
| integration（真实 PostgreSQL 17.12） | 通过 | **11 个文件、50 个测试**（新增 `m3-evidence-api`、`m3-transition-moderation`、`m3-assessment-readiness`）。 |
| `pnpm build`（带 `.env`，清理 `.next` 后） | 通过（exit 0） | 所有页面均为动态路由，含 `/moderation`、`/moderation/wishes/[wishId]`。 |
| E2E `E2E_PORT=3100 pnpm test:e2e` | 通过（exit 0） | **13 个 Chromium 测试全部通过（27.7s）**：health 1 + public-shell 5 + m1 1 + m2 4 + 新增 `m3-governance` 2（受控流转/原因必填/归档恢复/五维评估；审核队列权限与公开范围隔离）。 |
| Fresh 空临时库 `migrate deploy` + `seed` ×2 | 通过 | 临时库 `wishship_m3_fresh_b29wioy0` 应用 M0→M3 共 4 条迁移；seed 连续两次幂等；实测 `auth_users=0`、`app_users=0`、`workspaces=0`、`wishes=0`、`evidence=0`、`opportunity_assessments=0`、`wish_status_history=0`、`audit_logs=0`、`idempotency_keys=0`、`wish_categories=10`；临时库已删除。 |
| 主库测试后残留检查 | 通过 | 集成/E2E 测试数据清理后业务表为 0 行（`wish_categories=10`）；本机另有一名真实登录账户及其手工工作区，非测试数据。 |
| `docker compose config --quiet` | 通过（exit 0） | 仅静态配置校验，不等于容器运行时通过。 |
| OpenAPI YAML 解析 | 通过 | 被 `api/openapi.yaml` 引用的 M3 schema `additionalProperties: false`，路径与 `info.description` 一致。 |
| GitHub Actions | 未运行（不声称通过） | 仅本地提交、未推送。 |

### M3 测试覆盖摘要

- 单元：M3 转换图白名单/跳级与 M4 目标 409、原因必填规则、恢复权限矩阵；`ReadinessPolicy` 各缺失码与硬前提；8 类 payload strict 与 URL 协议限制；五维三键必填与 `evidenceRefs` 为空需“证据不足”；DTO 白名单与 `verifiedBy` 不可注入。
- 集成：证据创建/去重/幂等/限流/核验权限矩阵、公开摘要只统计 public 且非 rejected、两步流转与跳级拒绝、状态历史与审计原子性、Moderator 公开治理与私有需求 404、例外角色门禁与不得绕过硬前提、评估 `evidenceRefs` 跨 Wish/无权拒绝与版本递增。
- E2E：需求管理页逐步推进、原因必填、归档与恢复、评估保存；审核队列非审核员不可访问且不泄露作者邮箱。

## Security and privacy checks

- **授权在服务端**：`getActor()` 只从数据库会话解析；证据/评估/流转/审核查询均在 SQL 或 Prisma `where` 内带可见性或角色约束；平台 Moderator 只查 `visibility='public'` 的需求与 `consent_scope='public'` 证据，私有需求/证据一律 404。
- **公共/私有 DTO 分离**：公开 DTO 精确白名单（列表 12 字段、详情 18 字段），不返回 `id`、`ownerUserId`、`workspace*`、邮箱、证据正文/来源/外链/`actorUserId`；私有 `WishPrivateDetail` 26 字段、`Evidence` 13 字段显式构造。
- **证据与评估边界**：`actor_user_id`/`verified_by`/`assessed_by`/`version` 由服务端写入，strict schema 拒绝客户端注入；`actual_payment` 不在 DB CHECK 枚举，服务层同样拒绝。
- **状态与审计**：状态只能走 `POST /transition`（及保持 M2 行为的 `/archive`），同事务写 `wish_status_history` 与 `audit_logs`；失败/越权不产生历史或审计；例外被阻断时只写审计、不改状态、不伪造历史。
- **输入边界**：全部写端点使用 Zod `.strict()`；证据 URL 仅 `http/https`；公开阅读与私有页面 `noindex` 边界保持 M2 规则；日志与审计不记录证据私有正文或邮箱。

## Environment / setup deviations (this machine)

- 默认 PATH 的 `node` 不是受支持版本；本会话使用 Node **v22.23.4**（`C:\Users\Administrator\.workbuddy\binaries\node\...` 或 `pi-node\current`）。pnpm 12.4.1 通过 `.tmp/tooling/pnpm11-tool/node_modules/pnpm/bin/pnpm.mjs` 以 `node` 入口调用；`.tmp/pw-shim/pnpm.cmd` 作为嵌套 `pnpm` 的子命令垫片。
- 项目根目录带有低完整性标签，目录内 `.exe` 无法执行（退出码 5）。已将 `.tmp/playwright-browsers`、`node_modules/.pnpm/@prisma+engines@7.10.1`、`node_modules/.pnpm/esbuild@0.28.2`、`node_modules/.pnpm/@esbuild+win32-x64@0.28.2`、`.tmp/tooling/pg17`、`.tmp/bin` 用 `icacls /setintegritylevel M /T` 提升为中等完整性（只在被忽略目录内，未改项目根目录 ACL），使 Chromium、Prisma CLI、tsx seed、psql 可用。
- 原生 PostgreSQL **17.12** 位于 `127.0.0.1:5432`（二进制 `.tmp/tooling/pg17/pgsql/bin`，数据目录 `.tmp/pgdata`），连接串从本地忽略的 `.env` 读取。
- 端口 3000 用于本地 dev server（当前已运行）；E2E 使用 `E2E_PORT=3100`。3001 为另一项目，未触碰。
- Docker daemon 不可用；容器运行时未验证。真实 Resend 未配置。

## Risks / assumptions

- **中文检索扩展性**：1–2 字短词可能无法有效命中 trigram 索引；M2 数据规模下毫秒级通过，真实规模压测仍待做。
- **M3 `build_ready` 故意不可达**：按 ADR-0001 #6 与 ADR-0005，M3 硬阻断 `build_ready` 直到 M4 提供「已确认且公开的 Brief」。AT-010 因此仅部分通过；M4 落地 `briefs` 后必须把 `ReadinessPolicy` 的 `mvp_scope_missing`/`acceptance_criteria_missing`/`brief_not_confirmed_public` 接到真实 Brief 计算，不能放宽硬前提来让测试通过。
- **证据参与去重与限流**：参与承诺类唯一索引按 `(wish, actor, type)` 去重；证据创建限流 60 次/小时/人；`idempotency_keys` 尚无 TTL 清理任务。
- **审核员角色**：平台审核员由 `pnpm moderator:grant <email>` 修改数据库标记授予，尚无站内角色管理页；该标记不在登录令牌里，需刷新或重新登录生效。
- **Docker / Resend / 远端 CI**：均未验证；`compose.yaml` 本地默认 `EMAIL_PROVIDER=file` 仅限本地。
- **评估与就绪**：`ReadinessPolicy` 版本 `m3-v1`；新增条件或改阈值须升版本并在文档记录。

## Next actions

1. **停在 M4 之前**：未经用户明确授权不开始 Brief、建造机会、申请与 BuildProject。
2. M4 开工前必须先完成的前置裁决（ADR 级文档）：
   - **C-06**：以申请为中心——`build_applications(pending)` 保存申请，接受时在同一事务内创建 `in_progress` 的 `build_projects`、关联申请、更新 Wish 并写历史/审计；新增项目状态历史表；`open`/`application_pending` 不作为持久化项目状态。
   - **C-08**：Brief 完整字段（问题、目标用户、用户场景、MVP 范围、非目标、验收标准、风险，参考资料可空但保留字段）为服务端发布校验；已发布版本不可原地修改，修改生成新版本并需重新确认；公开机会条件统一为“Wish 为 `build_ready` 且 public、Brief 为 published 且 public、对应版本已确认、公开同意有效”；补齐读取/编辑/发布/确认/版本历史/Markdown 导出接口。
   - **C-03/C-04 延续**：`ReadinessPolicy` 接入真实 Brief 计算（`mvp_scope_missing`/`acceptance_criteria_missing` 由 Brief 满足，`brief_not_confirmed_public` 硬前提由已确认公开 Brief 满足）；`build_ready` 例外仍仅平台 Moderator 且仅豁免可豁免项。
3. 在有 Docker 的环境补验 `docker compose up --build`、容器迁移、`/health`、邮件卷与登录；在有真实 Resend key 的非生产环境验证投递；用户授权后再 `git push` 并记录新 commit 的实际 Actions 结果。
