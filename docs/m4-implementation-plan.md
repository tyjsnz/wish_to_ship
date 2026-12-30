# 开发规划：M4 Brief 与建造机会

- 日期：2026-12-31
- 授权依据：用户“按你的建议做”（同意先整理 M3 文档与本地提交，再推进 M4）。
- 上位约束：`docs/PRD.md`、`docs/IMPLEMENTATION_PLAN.md`、ADR-0001、ADR-0005；本轮裁决记录于 `docs/adr/0006-m4-brief-and-build-opportunities.md`。

## 目标

1. Brief：每个 Wish 一个 Brief（多版本）；经理可保存草稿、确认当前版本、发布/撤回、导出 Markdown；已发布版本不可原地修改，修改生成新版本并需重新确认。
2. 状态机与准入：`validated → brief_draft → build_ready` 接通；`ReadinessPolicy m4-v1` 由真实 Brief 计算 `mvp_scope_missing`、`acceptance_criteria_missing`、`brief_not_confirmed_public`；平台 Moderator 例外可豁免可豁免项并留痕，硬前提不可豁免。
3. 公开建造机会：匿名列表与详情，仅在 Wish `build_ready` + `public` + 有效公开同意，Brief `published` + `public` + 当前版本已确认时出现；其余一律 404/不列出。
4. 承接申请与 BuildProject：Builder 申请（pending，不代表认领）；Wish 经理接受/拒绝（拒绝必填原因）；接受时同事务创建 `in_progress` 项目、项目状态历史、Wish 转 `building`，写历史与审计；同一 Brief 可接受多个申请。
5. 页面：`/build-opportunities`、`/build-opportunities/[briefId]`、`/builds`、需求管理页 Brief 面板（含申请审批）；公开 Wish 详情页链接到已发布 Brief；导航与文案更新到 M4。
6. 文档与契约：ADR-0006、本计划、`api/openapi.yaml` M4 路径与 schema、`prisma/schema.prisma` + 迁移、`db/schema.sql`、状态/交接/README/CHANGES.log 更新。

## 非目标

- M5：BuildUpdate、Delivery、交付审核、试用反馈、`adopted`、Shipped 页面、通知/outbox。
- AI Brief 生成/建议、Brief 附件上传、平台 Brief 审核后台、多 Brief 分支。
- `git push`、重启无关服务。

## 数据与迁移

- 迁移 `20261231010000_m4_brief_build`：`briefs`、`brief_versions`、`build_applications`、`build_projects`、`build_project_status_history` + CHECK/FK/索引。
- Prisma 模型：`Brief`、`BriefVersion`、`BuildApplication`、`BuildProject`、`BuildProjectStatusHistory` 及 `AppUser`/`Wish` 反向关系。

## 模块与文件

- `modules/brief/`：`constants.ts`、`validation.ts`、`dto.ts`、`markdown.ts`、`errors.ts`、`application/brief-service.ts`、`application/opportunity-queries.ts`。
- `modules/build/`：`constants.ts`、`validation.ts`、`dto.ts`、`errors.ts`、`application/application-service.ts`。
- `modules/wish/`：`transition-policy.ts`（M4 图）、`readiness-policy.ts`（`m4-v1` + Brief 事实）、`wish-transition-service.ts`（build_ready 放行/例外）、`constants.ts`（状态指引文案）、`errors.ts`（决策错误如需要）。
- API：`/wishes/{wishId}/brief`（GET/PUT）、`/brief/confirm|publish|unpublish|export|applications`、`/briefs/{briefId}/applications`（POST）、`/briefs/{briefId}/applications/{applicationId}/decision`、`/public/build-opportunities`、`/public/build-opportunities/{briefId}`、`/build-projects`、`/build-projects/{projectId}`。
- 页面/组件：`app/build-opportunities/page.tsx`、`app/build-opportunities/[briefId]/page.tsx`、`app/builds/page.tsx`、`components/wish/wish-brief-panel.tsx`、`components/build/brief-content-view.tsx`、`components/build/apply-form.tsx`；更新 `app/wishes/edit/[wishId]/page.tsx`、`app/wishes/[slug]/page.tsx`、`components/layout/site-header.tsx`、`components/wish/wish-governance-panel.tsx`、`app/page.tsx`、`app/workspaces/[slug]/page.tsx`、`app/moderation/wishes/[wishId]/page.tsx`。

## 测试计划

- 单元：M4 转换图；`m4-v1` 各条件（含 Brief 满足）；Brief 校验（必填、Given/When/Then、URL 协议、strict）；Markdown 导出格式与无私有字段；申请与决策校验；DTO 键集合。
- 集成（真实 PG）：Brief 创建自动 `brief_draft`、确认完整性、发布条件、修改生成新版本、Markdown；机会可见性（draft/private/非 build_ready 不出现）；申请 pending 不创建项目；接受创建项目+Wish building+历史/审计；重复/越权/非法 ID；同 Brief 多项目；Readiness `m4-v1` 与例外；更新 M3 测试的 `m3-v1`/图断言。
- E2E：公开壳徽标更新；新增 M4 主链路（Brief 编辑→确认→发布→机会公开出现→他人申请→经理接受→项目/状态可见）与权限隔离（未发布不出现）。
- 全量：`pnpm verify`、`pnpm build`、`E2E_PORT=3100 pnpm test:e2e`、fresh 库迁移 + seed×2、测试后数据库残留检查。

## 风险与缓解

- 破坏 M3 断言：只更新 M3 测试中与本轮 ADR 冲突的 `m3-v1`/目标可达断言，AT-008 两步流转与权限矩阵必须继续通过。
- 状态图与 `ReadinessPolicy` 需同一事实源：Brief 服务写操作与 `evaluateWishReadinessFromDb` 都以 `briefs`/`brief_versions` 为准，不缓存。
- 清理：新增外键多为 RESTRICT（`created_by`/`builder_user_id`/`applicant_user_id`/`decision_by`/`actor_user_id`），测试夹具与 E2E `afterAll` 需先删 `build_project_status_history`、`build_projects`、`build_applications`、`brief_versions`、`briefs`、`wish_status_history`、`evidence`、`opportunity_assessments`、`idempotency_keys`，再删 `wishes`/工作区/用户。
