# ADR-0004：M2 需求市场、公开同意与中文搜索裁决

- 状态：已接受（用户于 2026-12-30 明确授权并确认方案）
- 日期：2026-12-30
- 依据：PRD §3/§4.1/§5/§6.1、`docs/IMPLEMENTATION_PLAN.md` C-01/C-04/C-07/C-12/C-13、ADR-0001、ADR-0003

## 背景

M1 已提供身份、工作区/成员、角色策略、`writeAudit` 事务审计与 `withApiHandler` 统一 HTTP 外壳。M2 只交付公开需求市场与需求录入/编辑/可见性/归档，不提前实现 Evidence、分诊/验证状态机、Brief、建造或交付。

## 决策

1. **C-01 当前解决办法必填**：`wishes.current_solution TEXT NOT NULL`，去空白长度 2–2000；允许用户明确填写“目前没有解决办法”，但不允许留空。创建与 PATCH 使用同一长度规则；参考 `db/schema.sql` 与 `api/openapi.yaml` 同步修正。PRD §4.1 中的“相关链接、样本/附件、希望解决时间、参与验证意愿”属于后续证据/验证模块范围，M2 不在 `wishes` 表新增伪实现列。
2. **C-07 可见性只能显式切换**：
   - `WishUpdate` / `PATCH /api/v1/wishes/{wishId}` 使用 strict Zod schema，拒绝 `visibility`、`status`、`workspaceSlug`、`workspaceId`、`ownerUserId`（返回 400 `VALIDATION_ERROR` 与字段级 `details.fields`）。
   - 创建 `visibility='public'` 必须同时传 `confirmPublicConsent=true`，写入当次 `public_consent_at`。
   - 专用动作 `POST /api/v1/wishes/{wishId}/visibility`：私有→公开（含撤回后再次公开）必须重新传 `confirmPublicConsent=true` 并写入**新的** `public_consent_at`；公开→私有立即清空 `public_consent_at`。同值调用为 200 无变更（不写审计）。真实变化同事务写 `audit_logs`（`wish.visibility_changed`），摘要只记前后可见性/同意时间，不记私有正文。
   - 数据库 CHECK 强制 `(visibility='public') = (public_consent_at IS NOT NULL)`（等价于 `public` 必有同意时间且 `private` 必无同意时间）。所有公共读路径强制 `visibility='public' AND archived_at IS NULL AND status IN PUBLIC_WISH_STATUSES`（11 个公开白名单状态，排除 `draft` 与 `archived`）；不缓存公共页面（`/`、`/discover`、`/wishes/[slug]` 均 `export const dynamic = "force-dynamic"`，API 响应 `cache-control: no-store`）。
   - 预览与实际公共详情共用映射 `toPublicWishDetail` 与同一展示组件 `PublicWishContentView`（预览用默认 `h2`，公开详情页用 `headingLevel="h1"`）；`PublicWishDetail` 为显式 **17 字段**白名单、`PublicWishSummary` 为显式 **11 字段**白名单（均 `additionalProperties: false`），不含 `id`、`ownerUserId`、`workspace*`、邮箱、电话、联系方式或 Auth 身份字段。
3. **M2 权限矩阵与存在性保护**（落实 §2.2 与 C-04 中 M2 部分）：
   - 创建：登录用户可建个人需求，或在当前有效成员身份的工作区建工作区需求；非成员 `workspaceSlug` 返回 404（不泄漏工作区存在性）。
   - 读取私有详情/列表：个人需求仅 `owner_user_id` 本人；工作区需求为该工作区当前有效成员（Owner/Admin/Member；创建者若已退出工作区同样按非成员处理返回 404）。平台 Moderator 身份**不**自动授予 M2 私有数据读取权。
   - 修改内容 / 改可见性 / 归档：个人需求仅创建者本人；工作区需求为仍在工作区的创建者本人或工作区 Owner/Admin。
   - 错误语义：未登录访问私有 API `/api/v1/wishes*`（含 `GET /api/v1/wishes/{wishId}`）返回 401 `AUTHENTICATION_REQUIRED`；未登录访问私有页面 `/wishes`、`/wishes/edit/[wishId]`、`/submit` 重定向 `/sign-in?callbackUrl=...`。公开详情路由 `/wishes/[slug]` 与 `/api/v1/public/wishes*` 允许匿名访问，但私有/归档/不存在 slug 统一返回 404 `WISH_NOT_FOUND`（API 404 body 除 `requestId` 外逐字节一致，页面为同一 `notFound()`）。完全不可见的私有资源（含非 UUID 的 `wishId`、跨用户/跨工作区 ID）统一 404 `WISH_NOT_FOUND`；已能查看但角色无权执行的修改动作返回 403 `WISH_ACTION_FORBIDDEN`；非成员按 `workspaceSlug` 读取或创建返回 404 `WORKSPACE_NOT_FOUND`。
4. **M2 状态与归档边界**：创建固定 `status='submitted'` 并同事务写 `wish_status_history`（`from_status=NULL → submitted`）与 `audit_logs`（`wish.created`）。M2 不提供通用 `/transition` 端点，只提供专用 `POST /api/v1/wishes/{wishId}/archive`（允许 `submitted → archived`，其余状态返回 409 `WISH_STATE_CONFLICT`，重复归档返回 409 `WISH_ALREADY_ARCHIVED`）。归档原子更新 `status='archived'` + `archived_at`，写历史与 `wish.archived` 审计；数据库 CHECK 强制 `(status='archived') = (archived_at IS NOT NULL)`。不物理删除需求。公开搜索/列表/详情永不返回已归档需求（按 AT-024 主分支，不公开陈列归档状态）。M3 再实现完整状态机（含 `submitted → triage → validating`、恢复归档与管理员的公共内容治理动作）。
5. **C-12 API 与幂等**：
   - M2 端点统一挂在 `/api/v1`（OpenAPI `servers.url` 已含 `/api/v1`）；成功包络为 `{ wish }` 或 `{ items, page, limit, total }`（类别为 `{ items }`），OpenAPI 用显式 schema 描述并去掉 `WishPrivateDetail` 对公共 schema 的 `allOf` 继承。M3–M5 草案路径在 `info.description` 明确标为未实现。
   - 分页 `page ≥ 1`、`1 ≤ limit ≤ 50`（默认 `limit=20`）；排序 `sort` 白名单 `newest`（默认）/`oldest`/`recently_updated`，SQL `ORDER BY` 只使用静态映射片段并带 `id` 稳定次级排序；`total` 与 `items` 在同一事务中用同一 WHERE 计算。
   - 原生 `<form method="get">` 会把未选择的 `<select>` 提交为 `""`：公开/私有查询 schema 对 `status`/`visibility`/`sort` 的 `""` 归一化为 `undefined`（`sort` 回落默认 `newest`），与 `q`/`tag`/`category`/`workspaceSlug` 一致；非空非法值（如公开 `status=archived`/`draft`、`sort=bad`）仍返回 400 `VALIDATION_ERROR`。`.strict()` 产生的 `unrecognized_keys` 在 `lib/http/validation.ts` 中映射到对应未知字段名的 `details.fields` 条目。
   - `POST /wishes` 支持可选 `Idempotency-Key`（trim 后 1–128 字符）：库表 `idempotency_keys` 只存 `sha256(key)`（唯一约束 `(actor_user_id, scope, key_hash)`）和规范化请求体的 `request_hash`（递归排序键的 canonical JSON 之 SHA-256）。同事务内先锁定当前 actor 的 `app_users` 行串行化其创建：命中同 key 同 payload 直接返回原需求（HTTP 200，不重复建数据也不占限流额度），同 key 不同 payload 抛 409 `IDEMPOTENCY_CONFLICT`。
   - 反垃圾基础：复用上述行锁内的小时计数（`wishes.owner_user_id` 最近 1 小时创建数 ≥ 20 拒绝），不引入 Redis。超限返回 429 `RATE_LIMITED` + `Retry-After` 响应头（最小扩展 `AppError.headers` 透传）。
6. **C-13 类别与中文搜索**：
   - `wish_categories` 表（`key` PK、`label`、`sort_order`、`is_active`），`prisma/seed.ts` 幂等 upsert 10 个软件问题类别（自动化、文件处理、数据同步、开发者工具、团队协作、内部工具、客户支持、报表与分析、集成与插件、其他）；只写参考分类字典，**不插入**任何用户、工作区或 Wish 业务行。`wishes.category_key` 可空、FK 引用 `wish_categories.key`，服务层校验必须指向启用类别。
   - 本机 PostgreSQL 17.12 实测 `to_tsvector('simple', 中文)` 对无空格中文子串不召回；非超级用户库 owner 可 `CREATE EXTENSION pg_trgm`。M2 迁移启用 `pg_trgm` 并对 `title`、`problem_statement`、`target_user`、`usage_scenario` 建 GIN trigram 索引。查询对 `%`、`_`、`\` 做反斜杠转义后走 `ILIKE '%…%'` 子串匹配（空格分隔的多个词取 AND），保证中文短词召回且不接受通配符注入；不用低区分度的 `similarity()` 阈值过滤。`tag` 归一化为小写后用 `tags @> ARRAY[tag]` 走 tags GIN 索引。
7. **M2 延后列与延后能力**：参考 SQL 中 `contact_share_*`（联系信息共享）与 `assigned_moderator_id`（审核指派）留待其所属里程碑补小迁移，M2 不建空壳能力。`wishes` 保留 `source_type`（默认 `'direct'`）。公共 `PublicWishDetail` 不返回 `evidenceSummary` 或 `publicBrief` 占位对象，公共详情页如实说明证据核验与 Brief 将在 M3/M4 开放（因此 AT-001 的“证据摘要”子项延至 M3，其余公开浏览与脱敏项在 M2 验收）。参考表中的 `wish_relations` 属于相似/重复合并确认能力，留待后续里程碑。

## 后果与边界

- `wishes.owner_user_id` 为 `ON DELETE RESTRICT`、`wish_status_history.actor_user_id` 为 `ON DELETE RESTRICT`、`wish_status_history.wish_id` 与 `idempotency_keys` 外键为 `ON DELETE CASCADE`；测试夹具清理顺序必须先删 Wish 与审计再删用户/工作区。
- M2 限流基于单库事务计数，满足单体 MVP 反垃圾基础；分布式多实例部署共享同一 PostgreSQL 仍然有效。
- M3 需要补充通用状态转换服务、Evidence 与审核列表时，再补对应小迁移与 OpenAPI 契约，不在 M2 提前开放半成品端点。

## 实现收口核对（2026-12-30）

- 已落地代码与本文一致：`WishPrivateDetail` 为独立 **26 字段**（含 `permissions` 对象，`additionalProperties: false`、无 `allOf`）；OpenAPI 解析共 26 个 path 键、34 个 schemas，其中 M2 实现 7 个 path / 9 个 HTTP 操作，M3–M5 草案路径在 `info.description` 标明未实现。
- 事务审计 action 固定为 `wish.created`、`wish.updated`、`wish.visibility_changed`、`wish.archived`（`entityType='wish'`），仅写非敏感变更摘要；`wish.updated` 仅在有字段实际变化时写审计。幂等键无效格式返回 400 `IDEMPOTENCY_KEY_INVALID`；重复归档 409 `WISH_ALREADY_ARCHIVED`；非 `submitted` 且未归档的状态归档返回 409 `WISH_STATE_CONFLICT`。
- 私有列表 `GET /api/v1/wishes` 默认范围为“本人个人需求 + 当前所属未归档工作区的需求”，支持 `status`（含 `archived` 供授权成员回看）/`visibility`/`q`/`sort`/`page`/`limit` 筛选；公开列表与详情永不返回归档。
- 本地 `format:check`、lint（0 warning）、typecheck、unit（12 文件 66 测试）、真实 PG integration（8 文件 30 测试）、带/无 `.env` build、`E2E_PORT=3100` Chromium E2E（11 通过）、fresh 空库迁移 + seed×2、`docker compose config --quiet` 均已通过。Docker 容器运行时、真实 Resend 投递、GitHub Actions（未 push）未验证，详见 `docs/IMPLEMENTATION_STATUS.md`。
