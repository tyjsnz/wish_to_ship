# C-14 上线合规实施计划（2027-01-01）

- 授权依据：用户 “先做 C-14 上线合规，把隐私政策和条款都补上”；选择 **完整 C-14**；运营主体为个人 `tyjsnz`，联系邮箱 `tyjsnz@gmail.com`，适用中华人民共和国法律（不含中国香港、中国澳门和中国台湾地区法律），生效日期 2027-01-01。
- 范围与裁决：见 `docs/adr/0009-c14-launch-compliance.md`（已接受）。
- 目标：关闭 `docs/OPERATIONS.md` §7 与 `docs/IMPLEMENTATION_PLAN.md` 中 C-14 的工程上线阻断项（法律页面、数据导出/注销、保留清理、文档与契约），不改变 M0–M6 业务口径。

## 实施顺序

1. **范围冻结与文档**：ADR-0009、本计划（已完成）。
2. **法律页面**：`lib/legal/documents.ts`、`lib/legal/retention.ts`、`components/legal/legal-document.tsx`、`app/privacy/page.tsx`、`/terms`、`/guidelines`；`SiteFooter`、登录页/提交页入口；`sitemap.ts`、`robots.ts`；如需要更新顶部徽标与测试。
3. **账号模块**：限流新增两条策略；`modules/account/validation.ts`、`export-service.ts`、`deletion-service.ts`；`/api/v1/account/export`（GET）、`/api/v1/account/delete`（POST）；`/account` 页面与客户端面板；页头账号入口。
4. **保留清理**：`modules/ops/retention-service.ts`、共享 `lib/http/worker-auth.ts`、`/api/internal/retention/cleanup`、outbox 路由复用 helper、`scripts/run-retention-cleanup.mjs`、`package.json`。
5. **契约与文档**：`api/openapi.yaml` 1.6.0、`db/schema.sql` notes、`docs/OPERATIONS.md`、`.env.example`/`ops/.env.example`/`compose.yaml` 注释；后续收尾同步状态/交接/README/AGENTS/PLAN/CHANGES/memory。
6. **测试与验证**：unit / integration / E2E 新增测试；全量 prettier/eslint/tsc/unit/integration/next build/E2E；主库残留检查；本地 Conventional Commit（不 push）。

## 计划新增/修改文件

- 新增：`lib/legal/documents.ts`、`lib/legal/retention.ts`、`components/legal/legal-document.tsx`、`app/privacy/page.tsx`、`app/terms/page.tsx`、`app/guidelines/page.tsx`、`modules/account/validation.ts`、`modules/account/export-service.ts`、`modules/account/deletion-service.ts`、`app/api/v1/account/export/route.ts`、`app/api/v1/account/delete/route.ts`、`app/account/page.tsx`、`components/account/account-data-panel.tsx`、`modules/ops/retention-service.ts`、`lib/http/worker-auth.ts`、`app/api/internal/retention/cleanup/route.ts`、`scripts/run-retention-cleanup.mjs`、`tests/unit/c14-compliance.test.ts`、`tests/integration/c14-compliance.test.ts`、`tests/e2e/c14-legal.spec.ts`。
- 修改：`lib/http/rate-limit.ts`、`modules/audit/audit.ts`、`components/layout/site-footer.tsx`、`components/layout/site-header.tsx`、`app/sign-in/page.tsx`、`app/submit/page.tsx`、`app/sitemap.ts`、`app/robots.ts`、`app/api/internal/email-outbox/process/route.ts`、`package.json`、`api/openapi.yaml`、`db/schema.sql`、`.env.example`、`ops/.env.example`、`compose.yaml`、`docs/OPERATIONS.md`、`docs/IMPLEMENTATION_STATUS.md`、`HANDOFF.md`、`AGENTS.md`、`README.md`、`docs/IMPLEMENTATION_PLAN.md`、`CHANGES.log`、`.workbuddy/memory/` 当日日志、既有测试的少量断言（限流策略数、robots/sitemap、徽标）。

## 数据与迁移

- 无数据库迁移；沿用 `app_users.deleted_at` 与 Auth.js 既有表。`db/schema.sql` 仅补 notes。

## 测试计划摘要

- 单元：法律文档元数据与主体信息；保留期限常量与截止时间；两条新限流策略；注销输入 schema。
- 集成：导出内容/排除项/审计/限流/401；注销校验/阻塞/匿名化/Auth 解除/原邮箱重注册/审计/限流；保留清理各表边界与 pending 保护；内部 retention 路由鉴权与 outbox 路由不回归。
- E2E：三页 200/元数据/无 noindex/页脚与登录页链接/sitemap 收录/robots 禁止 `/account`/`/account` 未登录跳转；既有 19 用例保持通过。

## 非目标

- 改业务状态机/权限/DTO；支付、AI（P1）、公开信用分；站内举报按钮、Cookie 同意弹窗、异步导出、数据归档策略；法务审查结论本身；真实邮件投递与 Docker 运行时验证；`git push`。
