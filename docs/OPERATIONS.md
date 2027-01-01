# 运维与自部署手册（M6 交付）

- 日期：2027-01-01
- 适用版本：M0–M6（M6 未包含 C-14 上线合规，见 §7）
- 相关文档：`HANDOFF.md`、`README.md`、`docs/IMPLEMENTATION_STATUS.md`、ADR-0008。

## 1. 运行形态

- 单一 Next.js（App Router）进程 + PostgreSQL 17；不依赖独立消息队列、搜索集群或缓存服务。
- 后台邮件投递使用数据库 outbox（`email_outbox` 表）+ 受保护内部路由 `POST /api/internal/email-outbox/process`，由外部 cron / 计划任务触发；请求路径不等待第三方邮件服务。
- 登录魔法链接与工作区邀请邮件仍走同步发信（Auth.js / 邀请服务），不经过 outbox。

### 必需环境变量

| 变量 | 说明 |
| --- | --- |
| `DATABASE_URL` | PostgreSQL 连接串（`postgresql://...`） |
| `APP_URL` | 对外可访问的站点 origin（邮件链接、canonical、sitemap、CSRF 校验）；生产必须是 https origin |
| `AUTH_SECRET` | 至少 32 字符随机值；生产禁止使用示例占位值 |
| `AUTH_URL` | 可选；与 `APP_URL` 一致，用于 Auth.js 回调 |
| `EMAIL_PROVIDER` | `file`（仅开发/测试捕获）或 `resend`（生产真实投递）；生产未配置时 worker 处理会失败并返回 503 |
| `EMAIL_PROVIDER_API_KEY` | `EMAIL_PROVIDER=resend` 时必填 |
| `EMAIL_FROM` | 发件人，需为发信服务商已验证的发件域名 |
| `EMAIL_CAPTURE_DIR` | `EMAIL_PROVIDER=file` 时捕获目录，默认 `.tmp/mail` |
| `ALLOW_LOCAL_EMAIL_CAPTURE` | 仅测试/本地：生产模式下使用 `file` 必须显式设为 `true` |
| `EMAIL_WORKER_TOKEN` | 可选但生产必须设置（≥16 字符）；用于调用 outbox worker 路由。未设置时该路由返回 404，拒绝所有调用 |

AI/对象存储相关 `LLM_*`、`STORAGE_*` 仍为预留配置，M0–M6 不调用。

## 2. 数据库备份与恢复

### 2.1 备份

- 使用 PostgreSQL 自带工具，定期逻辑备份并异地保存：

```bash
# 自定义格式（推荐，支持选择性还原）
pg_dump -Fc -h 127.0.0.1 -U wishship -d wishship -f "backup-$(date +%Y%m%d-%H%M%S).dump"
```

- 建议频率：每日全量 + 重大迁移前额外一次；保留期按组织制度（建议 ≥ 14 天，并定期做还原演练）。
- 备份文件包含个人数据（邮箱、通知、outbox 等），必须限制访问权限并加密存储；不要提交到 Git 或放入公开存储桶。

### 2.2 恢复

```bash
# 1) 停应用进程（避免写入）
# 2) 重建目标库后恢复
createdb -h 127.0.0.1 -U wishship wishship_restore
pg_restore -h 127.0.0.1 -U wishship -d wishship_restore --no-owner --clean --if-exists backup.dump
# 3) 核对迁移记录与健康检查
psql -h 127.0.0.1 -U wishship -d wishship_restore -c "SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY finished_at;"
```

- 恢复后用 `DATABASE_URL` 指向恢复库启动应用，访问 `/health` 确认 `checks.database=ok`。
- `db/schema.sql` 只是参考 SQL，**不要**用它初始化或恢复生产库；运行时结构以 `prisma/migrations/` 为准。

### 2.3 迁移与回滚策略

- 部署流程：备份 → `pnpm db:migrate:deploy` → `pnpm db:seed`（仅幂等参考数据）→ 启动/重启应用 → `/health`。
- Prisma 迁移只向前推进；不手改 `_prisma_migrations`。
- 若迁移失败或新版本异常：停止写入，使用迁移前备份恢复；若只是应用代码回退且数据库向后兼容，可回退镜像/代码版本。涉及破坏性 schema 变更时必须先备份并演练恢复。
- 新增迁移目录名必须晚于所有既有迁移（按字典序），本次 M6 迁移为 `20270101000000_m6_outbox_rate_limit`。

## 3. 邮件 outbox 运行

### 3.1 触发 worker

- 本机/原生部署（先 `cp .env.example .env` 并设置 `EMAIL_WORKER_TOKEN`）：

```bash
pnpm email:outbox
# 等价于：curl -fsS -X POST -H "x-worker-token: $EMAIL_WORKER_TOKEN" "$APP_URL/api/internal/email-outbox/process"
```

- Linux cron（每分钟一次）：

```cron
* * * * * curl -fsS -X POST -H "x-worker-token: $EMAIL_WORKER_TOKEN" http://127.0.0.1:3000/api/internal/email-outbox/process >/dev/null
```

- Docker Compose（应用容器未内置 pnpm/脚本，从宿主机触发）：

```bash
curl -fsS -X POST -H "x-worker-token: $EMAIL_WORKER_TOKEN" http://127.0.0.1:3000/api/internal/email-outbox/process
```

- Windows 任务计划：程序 `curl.exe`，参数 `-fsS -X POST -H "x-worker-token: %EMAIL_WORKER_TOKEN%" http://127.0.0.1:3000/api/internal/email-outbox/process`，每 1 分钟重复。

- 返回 JSON：`{"claimed":n,"sent":n,"retried":n,"failed":n}`；每批最多 20 条（可通过内部调用调整，但路由固定默认），领取行使用 `FOR UPDATE SKIP LOCKED`，可安全并发触发但建议单实例每分钟一次即可。

### 3.2 重试、失败与人工处理

- 失败重试：指数退避 1m → 2m → 4m → 8m → 16m（上限 1 小时），达到 `max_attempts`（默认 5）后标记 `failed`，不再自动重试。
- `last_error` 已脱敏（收件人邮箱替换为 `[redacted-email]`）并截断到 300 字符；不记录邮件正文。
- 查看积压（运维 SQL）：

```sql
SELECT status, count(*) FROM email_outbox GROUP BY status;
SELECT id, event_type, attempts, next_attempt_at, left(last_error, 120)
FROM email_outbox WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 20;
```

- 重新投递失败记录（确认发信配置恢复后）：

```sql
UPDATE email_outbox
SET status = 'pending', attempts = 0, next_attempt_at = NOW(), last_error = NULL, updated_at = NOW()
WHERE status = 'failed';
```

- 清理保留：`sent` 记录默认保留 30 天后可清理（按组织保留策略调整）：

```sql
DELETE FROM email_outbox WHERE status = 'sent' AND sent_at < NOW() - INTERVAL '30 days';
```

- worker 每次运行会顺带清理 1 天前的 `rate_limit_counters`（限流固定窗口计数）。
- 健康判断：`SELECT count(*) FROM email_outbox WHERE status='pending' AND next_attempt_at < NOW() - INTERVAL '10 minutes'` 持续大于 0 说明 worker 未运行或发信故障。

### 3.3 邮件内容与隐私

- 通知邮件正文仅包含站内通知的固定文案 + `APP_URL` 下的站内链接（`/wishes/edit/{id}`、`/feedback/{id}`、`/builds/{id}` 或 `/notifications`）；不包含反馈正文、交付说明正文、他人邮箱、Token 或对象存储链接。
- `recipient_email` 为入队时快照（仅 worker 与运维 SQL 可见，不通过任何公开 API 返回）；收件人删除时随 `app_users` 级联删除。

## 4. 自部署

### 4.1 Docker Compose（已验证配置语法，容器运行时需在具备 Docker 的环境补验）

```bash
cp ops/.env.example .env   # 至少设置 AUTH_SECRET、APP_URL、EMAIL_WORKER_TOKEN
docker compose config --quiet
docker compose up --build -d
docker compose ps
curl -fsS http://127.0.0.1:3000/health
```

- `migrate` 服务在应用启动前执行 `pnpm db:migrate:deploy && pnpm db:seed`；应用健康检查为 `/health`。
- `compose.yaml` 默认 `EMAIL_PROVIDER=file`（本地捕获到 `mail_capture` 卷），**生产必须改为 `resend` 并配置真实 API Key/发件域名**。
- 在宿主机配置 cron 定时调用 `POST /api/internal/email-outbox/process`（见 §3.1）。

### 4.2 原生 Node 部署（Windows/Linux 通用）

```bash
pnpm install --frozen-lockfile
pnpm db:migrate:deploy
pnpm db:seed
pnpm build
pnpm start   # 默认 http://localhost:3000
```

- 进程守护：使用 systemd / pm2 / Windows 服务；配置自动重启与日志轮转（应用日志为 JSON 行输出到 stdout/stderr，敏感字段已脱敏）。
- 登录后授予平台审核员：`pnpm moderator:grant <email>` / `pnpm moderator:revoke <email>`。

### 4.3 反向代理与安全

- 生产必须置于 HTTPS 反向代理（Nginx/Caddy 等）后，并把 `APP_URL`、`AUTH_URL` 设为对外 https origin。
- 代理需透传 `Host`、`X-Forwarded-For`、`X-Forwarded-Proto`；保留应用响应头（`cache-control: no-store`、`Retry-After`、`X-Request-Id`）。
- 建议设置 `Strict-Transport-Security`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`；按需配置 `Content-Security-Policy`（需实测 Next.js 内联脚本兼容）。
- 不要将 `.env`、数据库端口、`.tmp` 目录暴露到公网；`/api/internal/*` 仅应可被 cron/本机访问（或通过代理限制来源 IP），并保持 `EMAIL_WORKER_TOKEN` 为高熵随机值。
- 上传/附件功能在 MVP 不存原件，无需对象存储凭据。

### 4.4 观测

- `GET /health`：数据库可用时 200 `{status:"ok",checks:{database:"ok"}}`；否则 503 `DATABASE_UNAVAILABLE`。用于负载均衡与容器健康检查。
- 日志：应用以 JSON 行输出结构化日志（`requestId`、路径、状态码、错误码；邮箱/Token 等字段已脱敏），可接入日志采集。
- 建议监控：`/health` 可用性、5xx 比例、outbox `pending`/`failed` 数量、PostgreSQL 连接数与磁盘、备份任务成功与否。
- 错误上报第三方（Sentry 等）未接入；如需接入，避免在事件中携带邮件正文、反馈正文或 Cookie。

### 4.5 升级步骤

1. 备份数据库（§2.1）。
2. 拉取新代码/镜像并安装依赖。
3. `pnpm db:migrate:deploy`（确认全部迁移成功）。
4. `pnpm build` 并重启应用，检查 `/health` 与关键页面（`/`、`/discover`、`/shipped`、登录）。
5. 如回退：先恢复备份，再部署上一版本；不要在未恢复备份的情况下回滚含有新迁移的数据库。

## 5. 本地开发与验证（摘要）

```bash
pnpm dev
pnpm verify        # format:check + lint + typecheck + unit + integration
pnpm build
E2E_PORT=3100 pnpm test:e2e --trace=off --workers=4
```

- 本地登录/邀请邮件在 `.tmp/mail`（JSON 文件），不发送真实邮件。
- 本地需要触发通知邮件时设置 `EMAIL_WORKER_TOKEN` 后执行 `pnpm email:outbox`，捕获文件同样写入 `.tmp/mail`。
- 测试身份使用 `@example.test`，测试清理会删除其数据；不要对真实数据运行集成测试。

## 6. 限流与幂等（运维视角）

- 固定窗口限流表 `rate_limit_counters`，按 actor 计数；超限返回 HTTP 429 `RATE_LIMITED` 与 `Retry-After`。当前策略见 ADR-0008 §1.2（申请 10/h、交付 10/h、反馈 20/h、进度更新 120/h、测试者授权 60/h、交付审核 120/h、状态转换 120/h、工作区邀请 30/h）。
- 需要临时放宽/排查时可查询 `SELECT * FROM rate_limit_counters WHERE bucket_key LIKE 'feedback.create:%' ORDER BY window_start DESC;`；不要手工删除正在生效的窗口计数（会绕过限流保护）。
- 幂等：申请/交付/反馈创建支持可选 `Idempotency-Key`；重放返回原资源，不重复写审计/通知/outbox。客户端超时重试应复用同一个 key。

## 7. 上线前阻断项（C-14，不在 M6 范围）

以下事项未在 M6 实现，正式对外上线前必须由产品/法务裁决并完成，不得在页面或协议中承诺尚未实现的能力：

- 隐私政策与服务条款页面/内容及生效方式。
- 用户数据导出接口、账号/数据删除（或匿名化）端点与保留期限、删除受理 SLA。
- 数据保留策略（含 `audit_logs`、`notifications`、`email_outbox`、`rate_limit_counters` 的清理/归档周期）。
- 真实邮件通道（Resend 或等价服务）生产凭据、发件域名 SPF/DKIM/DMARC 验证与投递测试。
- 容器运行时（`docker compose up --build`）在有 Docker 的环境补验。
- 若面向中国大陆用户：ICP/公安备案、邮件推送服务实名与模板审核等要求由部署方评估。

## 8. 已知运维限制

- outbox worker 为“拉取一批、逐条发送、记录结果”；发送失败不会自动触发告警，需要外部监控 `failed` 计数。
- `email_outbox` 未实现自动归档，`sent` 行需按 §3.2 SQL 定期清理。
- 站内通知列表仍最多返回最近 100 条、无分页；`/notifications` 头部未读数每次渲染实时查询。
- 未实现数据库读写分离、Redis 缓存或分布式限流；当前单实例/小规模部署足够，水平扩展时 `rate_limit_counters` 与 outbox 均可安全共享（outbox 使用 `SKIP LOCKED`）。
