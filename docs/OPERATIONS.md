# 运维与自部署手册（M0–M6 + C-14 交付）

- 日期：2027-01-01
- 适用版本：M0–M6 + C-14 上线合规（ADR-0009）
- 相关文档：`HANDOFF.md`、`README.md`、`docs/IMPLEMENTATION_STATUS.md`、ADR-0008、ADR-0009、`docs/c14-implementation-plan.md`。

## 1. 运行形态

- 单一 Next.js（App Router）进程 + PostgreSQL 17；不依赖独立消息队列、搜索集群或缓存服务。
- 后台邮件投递使用数据库 outbox（`email_outbox` 表）+ 受保护内部路由 `POST /api/internal/email-outbox/process`，由外部 cron / 计划任务触发；请求路径不等待第三方邮件服务。
- 保留期限清理使用受保护内部路由 `POST /api/internal/retention/cleanup` 或本机脚本 `pnpm retention:cleanup`，同样由外部定时任务触发（ADR-0009 §1.5）。
- 登录魔法链接与工作区邀请邮件仍走同步发信（Auth.js / 邀请服务），不经过 outbox。
- 公开法律页面 `/privacy`、`/terms`、`/guidelines` 与登录后 `/account`（数据导出、账号注销）在 C-14 提供，文本单一来源为 `lib/legal/documents.ts`。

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
| `EMAIL_WORKER_TOKEN` | 可选但生产必须设置（≥16 字符）；用于调用两个内部路由：outbox worker（`/api/internal/email-outbox/process`）与保留清理（`/api/internal/retention/cleanup`）。未设置时两个路由均返回 404，拒绝所有调用 |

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

- 清理保留：`sent` / `failed` 记录超过保留期限（默认 30 天）由保留清理服务自动删除（见 §3.4）；`pending` 记录不会被清理。应急手工 SQL：

```sql
DELETE FROM email_outbox WHERE status IN ('sent', 'failed') AND updated_at < NOW() - INTERVAL '30 days';
```

- worker 每次运行仍会顺带清理 1 天前的 `rate_limit_counters`（限流固定窗口计数）；该清理口径与 §3.4 一致。
- 健康判断：`SELECT count(*) FROM email_outbox WHERE status='pending' AND next_attempt_at < NOW() - INTERVAL '10 minutes'` 持续大于 0 说明 worker 未运行或发信故障。

### 3.4 保留期限与清理（C-14）

- 保留期限定义在 `lib/legal/retention.ts` 的 `RETENTION_DAYS`（与《隐私政策》第 6 节一致，修改时必须同步页面与文档）：

| 数据 | 保留期限 | 清理条件 |
| --- | --- | --- |
| 站内通知 `notifications` | 90 天 | `created_at` 早于截止时间 |
| 邮件 outbox `email_outbox` | 30 天 | 仅 `sent` / `failed` 且 `updated_at` 早于截止时间；`pending` 永不清理 |
| 幂等键 `idempotency_keys` | 30 天 | `created_at` 早于截止时间 |
| 限流计数 `rate_limit_counters` | 1 天 | `window_start` 早于截止时间 |
| 审计日志 `audit_logs` | 730 天 | `created_at` 早于截止时间 |

- 触发方式（二选一，均需 `EMAIL_WORKER_TOKEN`，路由返回 `{"deleted":{...},"cutoffAt":"..."}`，每次最多 5000 行/表，可重复执行）：

```bash
# 本机脚本：直接调用数据库清理服务（需 DATABASE_URL），适合 cron/任务计划
pnpm retention:cleanup

# 或调用内部路由（等价 curl；路由与 outbox worker 共用同一 token）
curl -fsS -X POST -H "x-worker-token: $EMAIL_WORKER_TOKEN" "$APP_URL/api/internal/retention/cleanup"
```

- 建议调度：每日一次（低峰期）；`pnpm retention:cleanup` 不依赖应用进程，但需能读取 `.env` 中的 `DATABASE_URL`。
- 未设置 `EMAIL_WORKER_TOKEN` 时路由返回 404；缺失/错误 token 返回 401 `WORKER_UNAUTHORIZED`；数据库异常返回 503 `RETENTION_CLEANUP_UNAVAILABLE`。
- 账号注销（`POST /api/v1/account/delete`）即时删除该用户的会话、登录凭据、成员关系、站内通知、私有 outbox 和幂等键，其余 authored 内容保留并归属匿名化用户（`已注销用户`）；审计日志保留并由本清理任务按 730 天期限处理。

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
- 在宿主机配置 cron 定时调用 `POST /api/internal/email-outbox/process`（见 §3.1）与 `POST /api/internal/retention/cleanup`（见 §3.4）。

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
4. `pnpm build` 并重启应用，检查 `/health` 与关键页面（`/`、`/discover`、`/shipped`、`/privacy`、`/terms`、`/guidelines`、登录）。
5. 如回退：先恢复备份，再部署上一版本；不要在未恢复备份的情况下回滚含有新迁移的数据库。

## 5. 本地开发与验证（摘要）

```bash
pnpm dev
pnpm verify        # format:check + lint + typecheck + unit + integration
pnpm build
E2E_PORT=3100 pnpm test:e2e --trace=off --workers=4
```

- 本地登录/邀请邮件在 `.tmp/mail`（JSON 文件），不发送真实邮件。
- 本地需要触发通知邮件时设置 `EMAIL_WORKER_TOKEN` 后执行 `pnpm email:outbox`，捕获文件同样写入 `.tmp/mail`；执行 `pnpm retention:cleanup` 可按 §3.4 保留期限清理本地库。
- 测试身份使用 `@example.test`，测试清理会删除其数据；不要对真实数据运行集成测试。

## 6. 限流与幂等（运维视角）

- 固定窗口限流表 `rate_limit_counters`，按 actor 计数；超限返回 HTTP 429 `RATE_LIMITED` 与 `Retry-After`。当前 10 条策略：M6 的 8 条（申请 10/h、交付 10/h、反馈 20/h、进度更新 120/h、测试者授权 60/h、交付审核 120/h、状态转换 120/h、工作区邀请 30/h）以及 C-14 的 2 条（账号数据导出 `account.export` 5/h、账号注销 `account.delete` 3/h）。
- 需要临时放宽/排查时可查询 `SELECT * FROM rate_limit_counters WHERE bucket_key LIKE 'feedback.create:%' ORDER BY window_start DESC;`；不要手工删除正在生效的窗口计数（会绕过限流保护）。
- 幂等：申请/交付/反馈创建支持可选 `Idempotency-Key`；重放返回原资源，不重复写审计/通知/outbox。客户端超时重试应复用同一个 key。

## 7. 上线前阻断项与上线检查（C-14 已交付部分）

C-14 工程实现已补齐以下事项（ADR-0009）：隐私政策/服务条款/内容与社区规范三页及全站入口与 SEO、`/account` 页、账号数据导出（JSON）、账号注销（匿名化）、保留期限与清理路由/脚本、对应限流与测试。正式对外上线前仍需部署方完成：

- **法律文本复核**：`/privacy`、`/terms`、`/guidelines` 文本为工程初稿（运营方 `tyjsnz`、联系邮箱 `tyjsnz@gmail.com`、生效日期 2027-01-01、适用中华人民共和国法律），上线前请由运营方或法务复核，修改时同步 `lib/legal/documents.ts`、页面与 `RETENTION_DAYS`。
- **调度配置**：为 `POST /api/internal/email-outbox/process`（建议每 1 分钟）与 `POST /api/internal/retention/cleanup` 或 `pnpm retention:cleanup`（建议每日）配置 cron/任务计划，并设置高熵 `EMAIL_WORKER_TOKEN`。
- **真实邮件通道**：Resend（或等价服务）生产凭据、发件域名 SPF/DKIM/DMARC 验证与真实投递测试。
- **生产配置**：`APP_URL`/`AUTH_URL` 设为对外 https origin、强随机 `AUTH_SECRET`、备份任务与还原演练。
- **容器运行时**：`docker compose up --build` 在有 Docker 的环境补验。
- **备案与合规**：若面向中国大陆用户：ICP/公安备案、邮件推送服务实名与模板审核等要求由部署方评估。

## 8. 已知运维限制

- outbox worker 为“拉取一批、逐条发送、记录结果”；发送失败不会自动触发告警，需要外部监控 `failed` 计数。
- `email_outbox` 与保留清理均依赖外部调度触发（应用内不内置定时器）；`sent`/`failed` 行由 §3.4 清理。
- 站点目前无自助“删除内容”入口：注销账号时会保留其 authored 内容并匿名化归属（ADR-0009 §1.4）；如需彻底删除某条内容，由运维按数据库备份/审计流程人工处理。
- 站内通知列表仍最多返回最近 100 条、无分页；`/notifications` 头部未读数每次渲染实时查询。
- 未实现数据库读写分离、Redis 缓存或分布式限流；当前单实例/小规模部署足够，水平扩展时 `rate_limit_counters` 与 outbox 均可安全共享（outbox 使用 `SKIP LOCKED`）。

## 9. 每日创意内容同步（站点内容运营）

站点公开内容来自 `C:\Users\Administrator\Documents\idea\<期号>\发布文案.md`（期号按 04、05、06、07… 每日递增）。同步脚本 `scripts/sync-idea-digest.mjs` 只读该目录，不修改或删除其中的任何文件：

- 按期号与模块拆分为需求（默认每期 5 条），覆盖 `submitted` / `validated` / `build_ready` / `adopted` 四个阶段，并补齐状态历史、公开证据、五维评估、Brief、承接申请、建造项目、交付与授权试用反馈，使 `/discover`、`/validated`、`/build-opportunities`、`/shipped` 均有真实结构化内容。
- 所有行使用确定性 UUID + `ON CONFLICT DO NOTHING`，重复运行完全幂等；仅新增期次会插入新数据。
- 内容身份使用不可登录的专用运营账号（`editor@idea.wish.flacn.net`、`builder@idea.wish.flacn.net`、`tester-a/b/c@idea.wish.flacn.net`），无任何 Auth.js 凭据，不会与真实用户混淆。
- 已内置 04（LeafInn 植物酒店）、05（NestAudit 验巢）、06（CubeDen 安库迷你仓）的策展内容；07 及之后的新期次由通用解析器自动提取创意名、钩子、五个系统模块与公开数据点，按同一套规则生成。

常用命令（本机需能访问 `C:\Users\Administrator\Documents\idea`，且本机 PostgreSQL 与 `ssh aliyun` 可用）：

```bash
node scripts/sync-idea-digest.mjs --dry-run                    # 预览将同步的期次与统计
node scripts/sync-idea-digest.mjs --apply --prod-ssh aliyun    # 一键同步到本地与生产
pnpm ideas:sync                                               # 仅同步本地库
node scripts/sync-idea-digest.mjs --sql .tmp/idea-sync.sql     # 仅生成幂等 SQL（供离线导入）
```

生产同步通过 `ssh aliyun` 把 SQL 传给 `docker compose exec -T postgres psql`，无需在宿主机暴露数据库端口或存放数据库密码。同步后核验：

```bash
curl -fsS https://wish.flacn.net/discover | grep -o 'data-testid="discover-total">[0-9]*'
curl -fsS https://wish.flacn.net/validated | grep -o 'data-testid="validated-total">[0-9]*'
curl -fsS https://wish.flacn.net/build-opportunities | grep -o 'data-testid="opportunities-total">[0-9]*'
curl -fsS https://wish.flacn.net/shipped | grep -o 'data-testid="shipped-total">[0-9]*'
```

自动化：每日 19:00 的定时任务会扫描创意目录并运行上述一键同步；若某天没有新期次，脚本不会产生任何新行。新增期次若包含与既有策展不同的结构，可按需在 `CURATED` 中补充该期号的策展条目后重跑（幂等，不会改动已写入的行）。
