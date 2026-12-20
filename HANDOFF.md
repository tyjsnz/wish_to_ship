# Wish-to-Ship 跨机器交接手册

**目标读者：在 Windows 上使用 DeepSeek Harness 继续开发的 Agent 与项目所有者。**

- 仓库：<https://github.com/tyjsnz/wish_to_ship>
- 分支：`main`
- 交接日期：2026-12-21
- 当前检查点：**M0 工程基础，本地关口通过；M1 尚未开始**
- 稳定标记：本交接文档所在提交的标签为 `m0-foundation`

> 不要假定上一台机器的会话、终端、数据库或未提交文件仍然存在。这个仓库、本文和其中的 ADR/实施状态，是跨机器事实来源。若本文与原始产品文档有工程状态上的差异，以最新 `docs/IMPLEMENTATION_STATUS.md` 为准；业务规则以 `docs/PRD.md` 与已经接受的 `docs/adr/0001-accepted-plan-decisions.md` 为准。

## 1. 新机器上的第一步

1. 克隆仓库到建议的纯英文短路径，例如 `C:\dev\wish_to_ship`。
2. 完整阅读 `AGENTS.md`、本文、`docs/IMPLEMENTATION_STATUS.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/adr/0001-accepted-plan-decisions.md`。
3. 再按下面的 Windows 步骤配置环境、迁移数据库并执行检查。
4. **M0 之后默认停在 M1 之前。** 没有用户对 M1 的明确确认，不要开始写认证、工作区或任何业务 schema/API。先核对环境、恢复测试绿灯，并向用户汇报。
5. 如果用户明确要求继续 M1，严格按 `docs/IMPLEMENTATION_PLAN.md` 的 M1 步骤推进，不要直接开始 M2–M6。

### 可直接交给新会话的开场说明

```text
你正在继续 Wish-to-Ship，仓库位于 C:\dev\wish_to_ship。
先完整阅读 AGENTS.md、HANDOFF.md、docs/IMPLEMENTATION_STATUS.md、
docs/IMPLEMENTATION_PLAN.md 和 docs/adr/0001-accepted-plan-decisions.md，
再按 HANDOFF.md 的 Windows 无 Docker 路径核对环境并运行检查。

上一位 Agent 只完成了 M0，M0 的本机检查已通过，但 Docker 路径未验证；
这台机器没有 Docker，使用本机 PostgreSQL 17，不要要求安装 Docker。
M1 尚未实现，也没有 M1 的未提交代码。不要根据 PRD 的功能清单一次性实现 M1–M6。
不要修改产品规则或验收标准来让测试通过。

先汇报 git 状态、运行环境、检查和任何偏差。获得用户对 M1 的明确确认后，
才按 AGENTS.md 与 docs/AGENT_TASKS.md 推进 M1；每个里程碑结束都更新
docs/IMPLEMENTATION_STATUS.md。
```

## 2. 不可偏离的产品口径

Wish-to-Ship 是“真实问题发现 → 证据验证 → 可解释评估 → Brief → 建造与交付 → 试用采用”的闭环平台，不是创意社区、众筹/外包市场、付费雇主平台或自动写代码工具。首轮用户是独立工作室和小型软件团队；公共市场负责发现，团队工作区负责验证流程。

### 2.1 核心闭环

```text
Wish
  → Evidence / Validation
  → 五维 Opportunity Assessment
  → 人工确认的 Brief
  → 公开 Build Opportunity
  → BuildApplication(pending)
  → 负责人接受后才创建 in_progress 的 BuildProject
  → BuildUpdate → Delivery
  → 原始需求者/授权测试者的真实试用反馈
  → delivered/shipped 与 adopted 分离
```

不能跳过的人工关口：

- **证据不是投票。** 样本提供意愿、访谈意愿、试用意愿、工作流数据和付费意愿分别记录；付费意愿不能显示成已付款。MVP 禁止写入 `actual_payment`。
- **没有足够证据不能直接 `build_ready`。** 至少满足问题/场景、证据、MVP 边界、可测试验收标准等条件；管理员例外必须写明理由并写入历史和审计。没有完整、已确认、允许公开的 Brief，不得进入 `build_ready`。
- **“独立证据”/“高质量证据”是待实现的策略。** 按 `docs/IMPLEMENTATION_PLAN.md` C-03 的版本化策略实现，不要用无依据的 AI 推断或把“愿意提供样本”当成已收到样本。
- **申请不等于认领。** 申请保持 `pending`；负责人接受时才原子地更新申请、创建 BuildProject、更新 Wish、写历史和通知。
- **一个 Brief 可以有多个独立实现项目。** 首版 UI 可暂不开放多项目，数据模型不能锁死；不能授予永久独占权。
- **交付不等于采用。** 提交 URL 只产生交付。`adopted` 必须由原始需求者或显式授权的测试者提交真实试用且解决核心问题的反馈；未解决、未试用或没有授权测试者都不行。
- **评估必须可解释。** 五维评估的每个维度保存 `rating`、`rationale` 和证据引用；不输出单一黑盒分数，不把 AI 建议当已验证事实。

### 2.2 已接受的具体裁决

这些已在 `docs/adr/0001-accepted-plan-decisions.md` 接受；除非用户重新裁决，不要改变：

1. 状态机以 PRD §6.1 为准。`submitted → triage → validating`，不能直接跳到 `validating`。**AT-008 仍写着直接跳转，必须在 M3 开工前修订为两步测试**，不能为通过旧测试而绕过状态机。
2. “当前解决办法”按 PRD 保持必填；无方案时允许明确文字“目前没有解决办法”。需要时同步 DTO、迁移约束和表单校验。
3. 首发认证采用成熟认证库的邮箱魔法链接（Auth.js 方向）；开发/测试使用本地邮件捕获器，生产邮件走独立 Provider。M1 接入并确认安全细节。邀请接受必须已登录且邮箱匹配，数据库只存邀请 Token 哈希。
4. Owner / Admin / Member 角色和管理权限按 ADR 与计划 C-04；保护最后一名 Owner；平台审核角色独立，`build_ready` 例外只由平台治理角色批准并审计。
5. pending 写在 BuildApplication；只有接受申请后才创建 `in_progress` BuildProject，并新增项目状态历史表。
6. `adopted` 必须有授权测试者的正向试用反馈；“授权测试者”必须有明确授权记录，不能由客户端传入布尔值。
7. 提交交付时进入 `shipped`（有交付物）；交付审核通过不自动等于 `adopted`。交付 API 至少需要一个 http/https 的 demo 或 release 地址、说明、已知限制和验收结果，不能只交一个 summary。

### 2.3 安全、隐私、范围红线

- 所有访问控制必须在服务端；UI 隐藏按钮不算授权。私有 Wish 只能由本人/所属工作区成员访问，跨工作区 ID 替换不得泄漏资源存在性或字段。
- 公开/私有读模型分开；公共读取从允许字段白名单和经过授权的查询开始，不能取整行后用前端删字段。
- 邮箱、电话、联系方式、私有附件、内部评论、私有工作区内容不得进公共 API、搜索、站点地图或未经授权的模型输入。
- 公开可见性需要明确同意；从 public 转 private 后再次公开必须重新确认，不能复用旧同意。公开同意时间戳仅是约束的一部分，服务端必须校验并审计。
- 用户文本、链接和文件是不可信输入；Markdown/HTML 要净化，外链只允许 http/https。核心规则不依赖 LLM；Provider 默认不接收私有数据。
- 状态变化、公开可见性、成员权限和关键审核变化须写状态历史/审计，包含 actor、动作、对象、时间、必要变更摘要和理由。
- **MVP 不做**：资金托管、悬赏支付、交易抽成/分账、完整订阅计费、自动写生产代码、自动部署、复杂社交、私信、公开开发者信用分、企业 SSO、自动合并相似需求。
- AI 功能属于 P1（补全、相似候选、Brief 草稿），MVP 核心闭环不调用模型。以后只能经独立 Provider 端口调用，严格校验 Schema，人工确认后保存/公开。
- 不编造市场数据、用户数、付款记录或验证结果。`prototype/index.html` 中的数字只是 UI 演示，不能搬进生产。

## 3. 当前里程碑的真实状态

### 已完成：M0 工程基础

- 单包 Next.js 16 App Router + React 19 + TypeScript 严格模式；没有 monorepo、没有微服务。
- Tailwind 4、ESLint 9、Prettier 3、Vitest 5、Playwright 1.66。
- PostgreSQL 17 + Prisma 7.10.1 + `@prisma/adapter-pg`；`DATABASE_URL` 的 `?schema=public` 已经在适配器中处理。
- 统一错误格式 `{ error: { code, message, details?, requestId } }`；请求 ID 响应头；日志脱敏；未知错误不返回堆栈/SQL。
- `GET /health` 真实执行数据库检查；成功返回 `{status:"ok",checks:{database:"ok"}}`，DB 不可用时 503。
- 响应式公共首页壳、404、错误页、跳过链接；没有登录、提交需求或假交互。
- M0 基线迁移只启用 `pgcrypto`，**没有业务表**。seed 只确认数据库连接，不插入用户或市场数据。
- Dockerfile、Compose、GitHub Actions 文件已提供；README 与本手册提供 Windows 无 Docker 路径。

M0 在本机实际跑过的结果（详见 `docs/IMPLEMENTATION_STATUS.md`）：

- 格式、Lint、类型检查通过；
- 19 个单元测试、5 个真实 PostgreSQL 集成测试、6 个 Playwright Chromium E2E 通过；
- 在全新数据库上应用迁移成功，seed 连续两次成功；
- `pnpm build` 成功，`NEXT_OUTPUT=standalone` 构建放到仓库外也能启动并响应 `/`、静态资源、`/health`；
- 用本机 PostgreSQL 17.12 与 Node 24.24.0 验证。
- M0 交接提交 `8515e17` 的两次 GitHub Actions 运行（分支推送和标签推送）都在真实托管 runner 上成功；见 [分支推送运行](https://github.com/tyjsnz/wish_to_ship/actions/runs/50675248700) 与 [标签推送运行](https://github.com/tyjsnz/wish_to_ship/actions/runs/50675311022)。

### 未完成 / 不要误以为已存在

- **M1–M6 全部业务未实现**：没有 Auth.js 配置、登录页、`app_users`、Workspace、Membership、Invitation、审计表、Wish、Evidence、Brief、Build 等。
- **Docker/Compose 运行时未验证**：原机器没有 Docker CLI。YAML 语法检查通过，已有一个 CI 配置校验步骤，但未执行 `docker build` 或 `docker compose up`。Windows 机器也不需要为此安装 Docker；使用本机 PostgreSQL。
- **GitHub Actions 的 M0 检查已实际通过**：证据是提交 `8515e17` 的两次运行。后续每次提交仍需查看自己的真实结果，不能沿用 M0 的绿灯。
- 当前数据库只有 Prisma 的 `_prisma_migrations` 和 `pgcrypto`；空白业务 schema 是正确状态。
- 验收 AT-001–AT-025 全部还没通过/未到对应里程碑。AT-008 的两步修订待 M3 前完成。
- `.env`、数据库数据目录、`.tmp`、`node_modules`、`.next`、生成的 Prisma Client、Playwright 浏览器和测试报告**都不进 Git**，新机器需要重新生成。

### 远端 LICENSE

仓库初始提交已有 `LICENSE`（**Apache License 2.0**）。它来自项目所有者建立的 GitHub 仓库，交接时原样保留。除非所有者明确要求，不要删除或替换。原 PRD §11/§15 中许可证的“待选择”表述现在由这个仓库 LICENSE 落地；README 和计划的早期“许可证未选”风险评估属于当时状态。

## 4. Windows（无 Docker）配置步骤

以下命令在 **PowerShell** 中运行。推荐仓库路径 `C:\dev\wish_to_ship`，避免过深或带特殊字符的路径带来的工具问题。

### 4.1 前置软件

1. Git for Windows。
2. **Node.js 24 LTS**（或至少 22.12+）。不要用 Node 23：Prisma 7 的 preinstall 会拒绝 Node 23。验证：

   ```powershell
   node -v
   ```

3. pnpm 12.4.1。先试 Corepack；若本机 Node 安装没有 Corepack 或策略阻止，使用 npm 全局安装：

   ```powershell
   corepack enable
   corepack prepare pnpm@12.4.1 --activate
   # 备选：
   npm install -g pnpm@12.4.1
   pnpm -v
   ```

   若 PowerShell 报“禁止运行脚本”，在当前终端临时绕过即可，不要为此永久关闭系统策略：

   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   ```

   也可以在该终端改用 `pnpm.cmd`。

4. **PostgreSQL 17 for Windows**（EDB 安装器或公司已有服务）。建议安装时记住 `postgres` 超级用户密码与端口（默认 5432），并把 `C:\Program Files\PostgreSQL\17\bin` 加入当前会话 `Path`，这样 `psql` 可用：

   ```powershell
   $env:Path = "C:\Program Files\PostgreSQL\17\bin;$env:Path"
   psql --version
   Get-Service postgresql*
   ```

   服务停止时以管理员 PowerShell 启动对应服务，例如 `Start-Service postgresql-x64-17`（服务名以实际 `Get-Service` 结果为准）。

5. Git 和 pnpm 如需代理，按公司网络配置；不要把带真实凭据的代理 URL 提交到仓库。

### 4.2 克隆与环境文件

```powershell
New-Item -ItemType Directory -Force C:\dev | Out-Null
Set-Location C:\dev
git clone https://github.com/tyjsnz/wish_to_ship.git
Set-Location C:\dev\wish_to_ship
git status --short
git log -1 --oneline
git tag --list

# 仓库有 .gitattributes 强制 LF；在 Windows 上关闭 autocrlf 可避免无意义的行尾差异。
git config core.autocrlf false

Copy-Item .env.example .env
```

编辑 `.env`（例如 `notepad .env`），至少确认：

```dotenv
NODE_ENV=development
APP_URL=http://localhost:3000
DATABASE_URL=postgresql://wishship:wishship_dev_password@localhost:5432/wishship?schema=public
```

生成并填入 **32 字符以上**的随机 `AUTH_SECRET`：

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

把输出粘贴到 `.env` 的 `AUTH_SECRET=` 后面。`.env` 已被 `.gitignore` 忽略。M0 不读取该值，M1 接入认证时必须真正使用；绝不能提交真实密钥。

### 4.3 创建本地 PostgreSQL 角色和数据库

用安装时设置的 `postgres` 密码打开 psql：

```powershell
psql -U postgres -h localhost
```

在 `psql` 中执行（仅用于本机开发；新机器上角色/库不存在时）：

```sql
CREATE ROLE wishship LOGIN PASSWORD 'wishship_dev_password' CREATEDB;
CREATE DATABASE wishship OWNER wishship;
\q
```

验证应用角色能连接：

```powershell
psql -U wishship -h localhost -d wishship -c "SELECT 1;"
```

如果数据库或角色已存在，不要重复创建，改为确认其所有者并设置已知的开发密码（例如 `ALTER ROLE wishship WITH LOGIN PASSWORD '...'`）。如果密码含 `@`、`:`、`#`、`/` 等字符，要在 `DATABASE_URL` 中做 URL 编码，或先用只含字母数字下划线的本地开发密码。出现 `ECONNREFUSED` 先检查 PostgreSQL 服务和端口；出现 `password authentication failed` 检查角色密码和 `pg_hba.conf` 的认证方式。

### 4.4 安装、迁移、启动

```powershell
pnpm install --frozen-lockfile
pnpm db:migrate:deploy
pnpm db:seed
pnpm dev
```

- `postinstall` 会执行 `prisma generate`，生成 `lib/generated/prisma`（被忽略，不要提交）。若缺失，运行 `pnpm db:generate`。
- `pnpm-workspace.yaml` 的 `allowBuilds` 允许 Prisma/esbuild 等必要安装脚本运行；不要随意删掉。
- 打开 <http://localhost:3000>，`GET /health` 应返回 `{"status":"ok","checks":{"database":"ok"}}`。
- PowerShell 可验证：

  ```powershell
  Invoke-WebRequest http://localhost:3000/health | Select-Object StatusCode, Content
  ```

- 页面是 M0 占位公共壳，只用来验证设计/布局/健康检查；此时没有提交入口是正确状态。

### 4.5 测试与浏览器

```powershell
pnpm verify
pnpm exec playwright install chromium
pnpm build
pnpm test:e2e
```

- 不要在 Windows 上照搬 `playwright install --with-deps`（`--with-deps` 面向 Linux）。
- `pnpm test:e2e` 的配置会启动 `next start` 并等待 `/health`；必须先有生产构建（`pnpm build`）并让本机 PostgreSQL 运行。
- `pnpm test:integration`、`pnpm db:seed` 使用真实 PostgreSQL，不会用 SQLite/内存数据库替代。不要把 `DATABASE_URL` 指到生产或共享库。
- 若报告 `Node.js`/Prisma preinstall 失败，先看是否误用 Node 23；若是 Playwright 可执行文件缺失，重新执行上面的 Chromium 安装。
- 端口 3000 被占用时先排查；不要为了运行测试改成不存在的服务地址。

## 5. 当前代码地图与注意事项

```text
app/                       Next.js 页面与 /health；还没有业务路由
components/layout|ui/     公共壳与 Button/Badge 等 UI 原语
lib/config/env.ts         Zod 环境校验（当前 NODE_ENV/APP_URL/DATABASE_URL/可选 AUTH_SECRET）
lib/db/prisma.ts          getPrismaClient()/disconnectPrisma()，PrismaPg adapter 与 schema 参数
lib/http/                 AppError、统一错误包络、请求 ID、withApiHandler
lib/observability/        JSON 日志与脱敏
prisma/                   空业务 schema、m0 基线迁移、seed
tests/                    unit / integration / e2e / support
docs/                     原始交付文档、已接受计划、ADR、实施状态
prototype/                只作视觉参考，不复制脚本/数据
```

- 当前没有 `modules/` 业务目录；M1 起才按计划逐步创建 `modules/auth`、`workspace`、`access` 等。不要提前铺满所有模块目录。
- 外部 API 约定在 `/api/v1`；健康检查当前是 `/health`。引入业务 Route Handler 时使用 `withApiHandler` 的统一错误/请求 ID 约定；M1 需要支持带动态 path 参数的 Route Handler 时，先补测试再扩展封装。
- 业务读页面应走服务端授权查询；外部写入口由模块应用服务处理；不要让页面或 Route Handler 直接 import Prisma 做无授权查询。
- 新环境变量必须同步 `lib/config/env.ts`、`.env.example`、Docker/CI 与 README，且不得记录密钥。不要因为 M0 可选就先接受无意义占位生产密钥。
- 当前 `prisma/schema.prisma` **故意没有模型**；M1 才添加归属它的表和迁移。`db/schema.sql` 是参考，不是运行时脚本。以后用 Prisma migration；遇到 CHECK、部分/表达式索引，用版本化手写 SQL migration 保留，不用 `db push` 替代生产迁移。
- `docs/IMPLEMENTATION_PLAN.md` 的 C-01–C-14 已列出已知冲突与建议裁决，尤其是：
  - C-02：AT-008 不能跳 `triage`；
  - C-03：`build_ready` 依赖完整 Brief 和证据策略，不能把 M3 做成没有 Brief 就放行；
  - C-04：平台角色/工作区角色/最后 Owner；
  - C-06：项目在接受申请后才创建；
  - C-08：Brief 发布/确认/版本不可变、再次公开要重新同意；
  - C-09：授权测试者模型缺失；
  - C-10：Delivery 字段和状态映射；
  - C-12：`api/openapi.yaml` 是草案，缺很多 P0 端点，不能当成完整规格。
- `docs/ACCEPTANCE_TESTS.md` 是原始交付文档，仍保留冲突；该修订要在 M3 前显式完成并留记录，不能静默更改测试使其通过。
- `.env.example` 是当前应用模板；`ops/.env.example` 是原始交付包里的旧模板，不是运行时入口。
- M0 基线迁移只创建 `pgcrypto`；不要手工导入整个 `db/schema.sql` 来“省事”，那会绕过里程碑、缺少 Auth.js/授权测试者/项目历史/幂等模型等决定。

## 6. 下一步：仅 M1

M1 的目标是认证、工作区和权限，不包含 Wish 业务。详细步骤见 `docs/IMPLEMENTATION_PLAN.md` §5.3 与 `docs/AGENT_TASKS.md` M1。开工顺序建议：

1. 核对 PRD/ADR 已接受的认证与角色口径；确认本机数据库/Node 24/pnpm 和现有测试恢复绿灯。
2. 接入成熟认证库（Auth.js 方向）与邮箱魔法链接；身份表映射 `app_users`，会话只在服务端解析成 actor；M1 前先列文件/迁移变更计划。
3. 建 workspace/membership/invitation 表与必要审计；创建者自动成为且仅成为正确 Owner；最后 Owner 保护；邀请 Token 只存哈希、单次、过期、邮箱匹配。
4. 实现服务端 Actor Context 和租户查询范围：私有资源不可见时用不可区分的失败，不泄漏存在性。权限失败测试先于/伴随功能实现。
5. 公共壳/登录/工作区 Overview 和 Members 页面；不要提前做 Wish 表单、搜索或提交入口（那是 M2）。
6. 完成 M1 的单元/集成/E2E 与安全复核，更新 `docs/IMPLEMENTATION_STATUS.md`；未经用户确认不要继续 M2。

必须测试的角色/风险：匿名无法访问工作区私有资源；Dana（工作区 A Member）不能读取/修改工作区 B；Member 不能管理 Owner；Owner 不能移除/降级最后一名 Owner；邀请接受邮箱不匹配、Token 过期/重复使用失败；服务端不信任前端角色/workspace ID；日志不输出邮箱、Token、邀请链接或私有需求全文。

## 7. Git 与版本同步

- 只推到 `main` 的正常快进历史；不要 force push。远端原有 Apache-2.0 LICENSE 已保留。
- 从这台 Windows 机器继续前运行 `git pull --ff-only`；完成 M1 后提交清晰的消息（例如 `feat(m1): add authenticated workspace access control`），推送到 `origin main`。
- 每个里程碑只提交与它相关的工作；不要把 `.env`、本地数据库目录、`.tmp`、生成物、浏览器缓存或测试报告加进去。提交前运行：

  ```powershell
  git status --short
  git diff --cached --name-only
  pnpm verify
  ```

- `m0-foundation` 是交接检查点标签；后续不要移动/重打它。
- 推送后查看本次提交的 GitHub Actions 真实结果。当前 workflow 使用 PostgreSQL 17 service、Node 24、pnpm 缓存，并有 Compose 配置校验。M0 提交 `8515e17` 已成功，但新的 M1 提交仍需单独通过。CI 在本机无法替代远端运行记录。

## 8. 快速排障

| 现象                                             | 处理                                                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `pnpm install` 报 Prisma engines/preinstall 失败 | 确认 Node 24（或 22.12+），不是 Node 23；重新安装依赖                                                  |
| `psql` 找不到                                    | 把 PostgreSQL 17 的 `bin` 加入当前 PowerShell `Path`                                                   |
| `ECONNREFUSED`                                   | 启动对应 PostgreSQL 服务，确认端口 5432，检查 `.env` 的 host/port                                      |
| `password authentication failed`                 | 重设本地 `wishship` 密码；密码特殊字符先 URL 编码；检查服务监听                                        |
| Prisma `schema` 连接错误                         | 保持 `?schema=public`；代码中的适配器会从连接串解析并移除该参数                                        |
| Playwright 缺浏览器                              | `pnpm exec playwright install chromium`，不要用 Linux 的 `--with-deps`                                 |
| `next start` / E2E 启动失败                      | 先 `pnpm build`；确认 `.env`、数据库和 3000 端口；本仓库的 `NEXT_OUTPUT=standalone` 只在容器构建时设置 |
| 卡片/尾页显示旧状态                              | M0 公共壳是占位内容，M1 后会重构；不要复制 `prototype/index.html` 充当生产代码                         |
| 用户说“继续”但没明确到 M1                        | 先复述当前 M0 状态并请求确认；按工作纪律不要越过里程碑                                                 |

## 9. 交付前复核清单

- [ ] `git status` 干净，只有预期文件；`.env`/数据库/生成物未进版本库。
- [ ] Node 24 + pnpm 12.4.1 + 本机 PostgreSQL 17 可用；`.env` 只在本机。
- [ ] `pnpm verify`、`pnpm build`、`pnpm test:e2e` 在本机通过（或如实记录失败/环境限制）。
- [ ] 产品边界、状态机、隐私/权限红线没有因“赶进度”放宽。
- [ ] 没有提前实现 P1/P2、支付、AI 自动代码/部署或没有里程碑归属的功能。
- [ ] 已更新 `docs/IMPLEMENTATION_STATUS.md`，列明完成、未完成、测试实际结果、风险、下一步。
- [ ] 未把 Docker 运行时未验证或业务验收未执行写成“通过”；CI 只引用本次提交实际成功的结果。
