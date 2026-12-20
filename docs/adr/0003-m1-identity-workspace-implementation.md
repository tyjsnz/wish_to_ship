# ADR-0003：M1 身份、工作区与权限实现裁决

- 状态：已接受并实现（M1 本地关口）
- 日期：2026-12-21
- 依据：ADR-0001、`docs/IMPLEMENTATION_PLAN.md` C-04/C-05/C-12、PRD §3/§12

## 决策

1. **认证实现**：使用 `next-auth@5.0.0-beta.32`（Auth.js，官方 Next.js 集成）、`@auth/prisma-adapter@2.11.3` 与 Nodemailer 邮箱 Provider 的定制发送路径。Auth.js 负责一次性登录 Token、数据库会话、Cookie、CSRF 与认证路由。配置懒初始化，`next build` 不需要数据库连接或运行时密钥。
2. **身份映射**：Auth.js 自有表为 `auth_users`、`auth_accounts`、`auth_sessions`、`auth_verification_tokens`；产品资料位于 `app_users`，通过不可变的 `auth_subject = auth_users.id` 一对一关联。业务授权只读取服务端数据库会话解析的 `Actor`，不接受客户端传入用户、邮箱或角色。
3. **邮件端口**：业务与认证只依赖 `EmailProvider`。开发/测试用 `file` Provider 将完整邮件原子写入被忽略目录，不向控制台打印收件人或 Token；生产适配器为 Resend。`NODE_ENV=production` 时禁止隐式 file，只有测试配置显式设置 `ALLOW_LOCAL_EMAIL_CAPTURE=true` 才允许。
4. **工作区所有权**：`workspaces.owner_user_id` 与唯一 `owner` Membership 始终一致。部分唯一索引保证每个工作区最多一个 Owner；创建者自动成为唯一 Owner；角色调整只接受 Admin/Member，Owner 不能通过普通角色修改或移除被降级。所有权转移是显式动作，在同一事务中先将原 Owner 降为 Admin、将目标成员升为 Owner、更新 `owner_user_id` 并写审计。
5. **角色边界**：Owner 可邀请/撤销 Admin 与 Member、调整非 Owner 角色、移除非 Owner、转移所有权；Admin 可邀请/撤销/移除 Member 和查看待处理邀请，但不能管理 Owner/Admin 或调整角色；Member 只读工作区与成员。非成员/不存在工作区的服务端读取统一返回 `WORKSPACE_NOT_FOUND`。
6. **邀请**：随机 256-bit Base64URL Token 仅出现在邀请链接与邮件中；数据库只存 `sha256(token)`。邀请 7 天过期、单次使用、邮箱 NFKC/trim/lowercase 匹配；接受必须已登录。每个工作区/邮箱最多一条 pending 邀请，过期 pending 会在新邀请前标记为 expired。
7. **审计**：创建、角色变更、成员移除、所有权转移、邀请创建/撤销/接受均为必要的 M1 关键动作；每个动作和对象变更在同一事务里写 `audit_logs`（actor、workspace、action、entity、changeSummary、requestId）。审计摘要不包含原始 Token 或邀请邮箱；API 错误日志对邀请 Token 路径段做 `[REDACTED]`。
8. **API 请求保护**：所有 `/api/v1` 不安全方法必须使用 `application/json`、带同源 `Origin`，并拒绝标记为跨站/非同源的 `Sec-Fetch-Site`；由统一 API 外壳执行。Auth.js 自身路由仍由认证库的 CSRF/Cookie 机制保护。
9. **API 合同修正**：M1 按实际端点更新 `api/openapi.yaml`；接受邀请不再声明 `security: []`，而是要求数据库会话。不改变 PRD 的产品流程或后续里程碑状态机。

## 后果与边界

- 邮件发送在邀请记录与审计提交之后进行；Provider 同步失败时返回 `502 INVITATION_EMAIL_DELIVERY_FAILED`，邀请记录保留 pending，管理员可撤销后重试。M1 不做重试队列/发件箱，属于 P1 范围，已记录为风险。
- 登录与邀请限流、滥用防护与更完整运维指标属于 M6；M1 只验证统一校验、权限、事务、审计与日志脱敏。
- 仍使用 Auth.js 5 的最新 beta；若升级到新的 beta/稳定版，需要重新运行全部认证与 E2E 关口。
- Wish、Evidence、Brief、Build、Delivery、支付或 AI Provider 均未在 M1 引入。
