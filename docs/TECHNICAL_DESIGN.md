# Wish-to-Ship 技术设计说明

版本：1.0.0 | 日期：2026-12-21

## 1. 技术决策原则

1. MVP 优先采用模块化单体，不拆微服务。
2. 核心流程不依赖 LLM；LLM 是可替换的辅助能力。
3. PostgreSQL 是事实数据源；首版不引入 Elasticsearch、Kafka 或复杂向量数据库。
4. 开源自部署优先：应用和数据库可用 Docker Compose 启动。
5. 所有关键业务规则由服务端执行，前端只负责展示和交互。
6. 第三方服务均通过 Provider 接口接入，便于替换。
7. 对 AI 输出进行标注：建议/草稿不等于事实或已验证数据。

## 2. 推荐技术栈

| 层 | 推荐 | 原因/约束 |
|---|---|---|
| Web UI | Next.js + TypeScript | 公共 SEO 页面与登录工作区共用一套应用 |
| UI 样式 | Tailwind CSS + shadcn/ui（或等价无障碍组件） | 快速形成一致设计系统，可替换 |
| 服务端 | Next.js Route Handlers / Server Actions（按项目规范二选一为主） | MVP 模块化单体，避免多服务部署复杂度 |
| ORM | Prisma | schema、迁移与类型生成成熟；SQL 仍以 PostgreSQL 为准 |
| 数据库 | PostgreSQL | 关系数据、全文检索、事务和 JSON 字段足够支撑 MVP |
| 身份认证 | Auth.js 或经评估的成熟认证方案 | 不自研密码散列、会话和 OAuth 协议 |
| 表单校验 | Zod | 前后端共享 DTO 校验规则 |
| 邮件 | Resend 等邮件 Provider 抽象 | 邮件服务必须可替换；开发环境使用 Mailpit 等本地邮箱捕获器 |
| AI | OpenAI-compatible Provider Adapter | 不把特定模型 SDK 泄漏到业务模块；默认可关闭 |
| 测试 | Vitest + Playwright | 单元/集成与端到端测试 |
| 部署 | Docker Compose + 任意兼容容器平台 | 自部署和官方 SaaS 共用镜像；不绑定单一云厂商 |

依赖版本由编码 Agent 在实施时选择当前稳定且兼容的版本，并提交 lockfile。不要在业务代码中散落版本特定 API。

## 3. 系统上下文与模块架构

```text
Browser
  ├── Public Site (Discover / Wish Detail / Submit / Shipped)
  └── Workspace App (Overview / Wishes / Validation / Briefs / Builds)
          │
          ▼
Next.js Modular Monolith
  ├── Auth & Access Control
  ├── Wish Module
  ├── Evidence & Validation Module
  ├── Opportunity Assessment Module
  ├── Brief Compiler Module
  ├── Build & Delivery Module
  ├── Feedback & Adoption Module
  ├── Workspace & Membership Module
  ├── Moderation & Audit Module
  ├── Notification Module
  └── Provider Adapters (LLM / Email / Storage)
          │
          ▼
PostgreSQL
  ├── Relational business data
  ├── PostgreSQL full-text search
  └── JSONB for versioned flexible assessment/brief sections

Async jobs (MVP optional / P1)
  ├── Email delivery
  ├── AI draft generation
  └── stale-wish reminders
```

## 4. 仓库结构建议

```text
wish-to-ship/
├── app/
│   ├── (public)/                 # 首页、需求列表、详情、提交
│   ├── (auth)/                   # 登录、注册、回调
│   ├── workspace/[slug]/         # 工作区页面
│   ├── builder/                  # 建造机会和建造项目
│   ├── admin/                    # 审核后台
│   └── api/v1/                   # REST API
├── components/
│   ├── ui/
│   ├── navigation/
│   ├── wish/
│   ├── evidence/
│   ├── brief/
│   └── build/
├── modules/
│   ├── auth/
│   ├── workspace/
│   ├── wish/
│   ├── evidence/
│   ├── validation/
│   ├── brief/
│   ├── build/
│   ├── feedback/
│   ├── moderation/
│   └── notification/
├── lib/
│   ├── db/
│   ├── auth/
│   ├── permissions/
│   ├── providers/
│   ├── validation/
│   └── observability/
├── prisma/
│   └── schema.prisma
├── db/                            # SQL reference and seed
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── docs/
├── docker-compose.yml
├── .env.example
└── README.md
```

## 5. 领域模块与边界

### 5.1 Wish Module

职责：创建/编辑需求、公开性、状态机、查询、标签、来源和重复建议关联。

禁止：在 Wish Module 内直接执行 LLM 请求；通过 Evidence/Assessment/Brief 模块接口完成。

### 5.2 Evidence & Validation Module

职责：证据记录、验证活动、证据核验、用户同意、验证状态和审计。

重要规则：一个用户对同一 Wish 的相同类型参与行为应有去重约束，避免重复计数；公开证据必须经过 consent 检查。

### 5.3 Assessment Module

职责：保存五维机会评估及理由，计算/展示证据摘要。

不得产出无法解释的单一“成功概率”。如未来显示汇总分，必须同时提供维度、权重、样本数和方法说明，默认不启用。

### 5.4 Brief Module

职责：Brief 版本管理、字段校验、Markdown 渲染/导出和发布审批。

Brief 生成可由模板完成；AI 只能生成草稿，用户确认后才发布。

### 5.5 Build Module

职责：承接申请、负责人审批、建造项目状态、进度、交付物与验收。

避免“锁定需求”概念。一个 Brief 可以有多个 Build Project；每个项目有独立 Builder 和状态。

### 5.6 Feedback & Adoption Module

职责：试用反馈、问题是否解决、使用/留存声明、反馈通知和 adopted 判定。

规则：`adopted` 必须有至少一条原始需求者或其授权测试用户的正向试用记录；平台管理员不能仅因提交了 URL 就直接标记 adopted。

### 5.7 Workspace Module

职责：多租户工作区、成员角色、邀请、配额预留、私有资源隔离。

所有查询必须由服务端注入 `workspace_id` 和用户成员关系，不接受前端任意 workspace_id 作为授权依据。

## 6. 关键数据模型

参见 `../db/schema.sql`。核心实体：
- User
- Workspace / WorkspaceMembership / WorkspaceInvitation
- Wish / WishTag / WishRelation / WishStatusHistory
- Evidence / ValidationActivity
- OpportunityAssessment
- Brief / BriefVersion
- BuildProject / BuildApplication / BuildUpdate / Delivery
- AdoptionFeedback
- Notification
- AuditLog

### 6.1 ID 与时间

- 主键建议 UUID；公开 URL 使用稳定的短号/slug（如 W-00231），不得暴露连续数据库 ID。
- 所有时间戳使用 UTC 存储；前端按用户时区显示。
- 所有核心实体有 `created_at`、`updated_at`；可变流程实体追加 `created_by`、`updated_by`。

### 6.2 软删除与数据保留

- Wish 默认使用 `archived_at` 而非物理删除。
- 用户删除时，按隐私策略匿名化个人身份并保留不含个人数据的业务历史（上线前需法律审查）。
- 附件删除必须同步删除对象存储内容或使访问令牌失效。

## 7. API 设计准则

- Base path：`/api/v1`。
- REST JSON；统一错误格式：`{ error: { code, message, details?, requestId } }`。
- 分页使用 `cursor` 或 `page/limit`，公开列表首版可用 `page/limit`，limit 最大 50。
- 创建/状态变更需要认证；私有资源还需要 workspace authorization。
- 对创建请求支持 `Idempotency-Key`（特别是参与证据、申请和交付提交）。
- 状态变更由专门 Action API 执行，不允许直接 PATCH status。
- API DTO 与 DB Model 分离，禁止直接序列化 ORM 对象。

主要接口：
- `GET /public/wishes`
- `GET /public/wishes/{slug}`
- `POST /wishes`
- `PATCH /wishes/{id}`
- `POST /wishes/{id}/evidence`
- `POST /wishes/{id}/transition`
- `POST /wishes/{id}/assessment`
- `POST /wishes/{id}/briefs`
- `GET /builder/opportunities`
- `POST /briefs/{id}/applications`
- `POST /build-projects/{id}/decision`
- `POST /build-projects/{id}/updates`
- `POST /build-projects/{id}/deliveries`
- `POST /deliveries/{id}/feedback`
- `GET /workspaces/{slug}/overview`

完整草案见 `../api/openapi.yaml`。

## 8. AI Provider 设计

定义接口而不是将业务逻辑绑定到某个 SDK：

```ts
interface LLMProvider {
  generateWishQuestions(input: WishDraft): Promise<WishQuestionSuggestion[]>;
  suggestCategories(input: WishDraft): Promise<CategorySuggestion[]>;
  findSimilarWishes(input: WishDraft, candidates: WishSummary[]): Promise<SimilaritySuggestion[]>;
  draftBrief(input: BriefDraftInput): Promise<BriefDraft>;
}
```

约束：
- AI 结果带 `generated_by`, `model`, `generated_at` 和 `confidence_note`；
- 只作为草稿/候选，需用户或管理员确认；
- 不把私有数据送入第三方模型，除非工作区显式启用并有授权；
- 不允许模型生成虚构用户数、付费金额、竞品结论或验证结果；
- 输出使用严格 JSON Schema 校验；解析失败时优雅回退到无 AI 流程；
- 记录提示词版本，但不得把密钥或个人隐私写入日志。

## 9. 通知与异步任务

MVP：站内通知必做；邮件通知可作为 P0 基础能力或 P1，若实现需 Provider Adapter。

事件：
- wish_submitted
- wish_needs_info
- evidence_added
- wish_validated
- brief_published
- build_application_received
- build_application_accepted/rejected
- build_update_posted
- delivery_submitted/accepted
- feedback_requested

异步任务应有任务 ID、状态、重试次数、错误摘要和幂等处理。不要在请求线程等待 LLM 或邮件服务。

## 10. 安全与威胁模型

主要风险：
- BOLA/IDOR：用户替换 ID 读取他人私有需求；
- Workspace 租户隔离失效；
- 公开内容误暴露邮箱、客户名称或附件；
- XSS/恶意 Markdown/外链钓鱼；
- 文件上传恶意内容；
- LLM Prompt Injection（引用的外部页面/用户文本包含指令）；
- 邮箱滥用、垃圾需求、批量注册；
- 状态机越权和伪造交付。

缓解：服务端权限、DTO allowlist、内容净化、上传类型白名单、速率限制、CSRF/会话安全、审计日志、AI 输入隔离、邮件验证和举报审核。

## 11. 搜索与去重

MVP：PostgreSQL `tsvector`/`ILIKE` + 分类筛选。P1：embedding 相似度候选。相似建议仅用于提示用户或审核员，不能覆盖原始记录或自动合并。

隐私约束：搜索索引需要按 visibility 和 workspace membership 过滤；禁止通过公共查询推测私有需求标题。

## 12. 部署与环境

环境：`local`, `test`, `staging`, `production`。

必须提供 `.env.example`，至少包含：
- `DATABASE_URL`
- `AUTH_SECRET`
- `APP_URL`
- `EMAIL_PROVIDER_API_KEY`（可选）
- `LLM_PROVIDER_API_KEY`（可选）
- `LLM_PROVIDER_BASE_URL`（可选）
- `STORAGE_*`（如使用对象存储）

部署要求：
- Docker Compose 启动 Web + PostgreSQL；
- 提供迁移命令和 seed；
- 生产环境数据库自动备份；
- 迁移前备份，迁移失败可回滚/恢复；
- HTTPS、安全 Cookie、密钥管理和最小权限数据库用户。

## 13. 测试策略

- 单元测试：状态机、可见性过滤、评分维度、Brief 校验；
- 集成测试：创建需求、证据、评估、Brief、申请、交付和反馈链路；
- 授权测试：跨用户、跨工作区、匿名访问和公开字段脱敏；
- E2E：从访客浏览到用户提交，再到建造者交付与需求者反馈；
- 迁移测试：空库创建、升级迁移、seed 可重复执行。

## 14. 工程质量门槛

每个 PR/Agent 阶段至少执行：
1. formatter；
2. lint；
3. TypeScript typecheck；
4. unit/integration tests；
5. 若改动页面/流程，运行 Playwright E2E；
6. 检查是否新增未使用环境变量、未处理错误或未经授权的数据暴露。

任何 P0 未通过，不得进入下一里程碑。
