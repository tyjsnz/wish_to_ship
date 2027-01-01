# 开发规划：M6 发布前加固（outbox、限流/幂等、SEO、运维文档）

- 日期：2027-01-01
- 授权依据：用户 “按你说的来”，确认 ADR-0008 的范围（发信通道选 A：本地捕获 + outbox 代码先行；范围选 B：技术加固 + SEO/可访问性 + 备份/自部署文档；不含 C-14 合规）。
- 上位约束：`docs/PRD.md`、`docs/IMPLEMENTATION_PLAN.md` §6、`docs/AGENT_TASKS.md` M6、ADR-0001、ADR-0003–0008。

## 范围摘要

1. 邮件 outbox：`email_outbox` 表；站内通知六个事件同事务入队；固定模板（不含反馈正文/他人邮箱/Token）；worker 受保护内部路由 + CLI 脚本；指数退避重试 5 次；成功/失败状态可查；真实投递（Resend/SMTP）不在代码验收内。
2. 限流：`rate_limit_counters` 固定窗口；8 条写策略（application/delivery/feedback/build_update/tester/review/transition/workspace invite）；429 `RATE_LIMITED` + `Retry-After`；既有 wish/evidence 限流保持不变。
3. 幂等：申请、交付、反馈三个创建端点支持可选 `Idempotency-Key`（重放不重复副作用；冲突 409；无效 400）。
4. SEO：`robots.ts`、`sitemap.ts`（仅公开内容）；公开页 canonical/OG；私有页 noindex 复核。
5. 可访问性/移动端：导航 `aria-current`、表单/图标按钮复核、390px E2E 冒烟。
6. 运维文档 `docs/OPERATIONS.md`：备份恢复、worker 运行、自部署、环境变量、C-14 上线阻断清单。

## 非目标

- C-14 合规（隐私政策/条款/数据导出删除/保留期限）、支付、AI（P1）、公开信用分、邀请/魔法链接改走 outbox、通知分页、Docker 运行时验证、真实 Resend 投递、`git push`。

## 实施顺序

1. 迁移 + Prisma + env + 类型生成。
2. outbox 服务/模板/通知集成/内部路由/脚本。
3. 限流工具 + 8 处接入；幂等工具接入 3 个创建端点与路由头。
4. robots/sitemap/metadata/可访问性修复。
5. 单元/集成/E2E 测试。
6. 文档（OPERATIONS/STATUS/HANDOFF/AGENTS/README/PLAN/CHANGES/OpenAPI/db schema）与 fresh 库验证。
7. 本地 Conventional Commit（不 push）。

## 测试计划

- 单元：模板/跳转、退避、错误脱敏、dedupe、限流错误形状、策略常量。
- 集成：outbox 入队/发送/失败重试/耗尽/未到期/批量/并发 SKIP LOCKED/无邮箱跳过；worker 路由鉴权；限流 429 无副作用；幂等重放/冲突/无效 key/不重复副作用；既有 13 个集成文件回归。
- E2E：既有 15 个用例 + 新增发布准备用例（robots/sitemap/私有页 noindex/390px 不横向溢出/跳过链接）。
- 全量门槛：prettier check、eslint 0 warning、tsc、vitest unit+integration、next build、E2E、fresh 库 8 条迁移 + seed×2、主库残留检查、OpenAPI 解析/契约校验、docker compose config --quiet。
