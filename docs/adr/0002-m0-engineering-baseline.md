# ADR-0002：M0 工程基线与文件变更计划

- 状态：已接受
- 日期：2026-12-21
- 里程碑：M0

## 范围

本决策只落实 M0：项目初始化、质量工具、PostgreSQL 连接、Prisma 迁移/seed 基础、统一错误与日志基础、公共页面壳、测试和 CI。认证、工作区表、Wish/Evidence/Brief/Build 的业务模型和端点不在 M0。

## 技术决定

- 单包、单 Next.js App Router 应用，使用 pnpm；不拆微服务，不建立 monorepo 工具链。
- TypeScript 严格模式、ESLint、Prettier、Tailwind CSS 和可访问的 UI 组件原语。
- PostgreSQL 是事实来源。Prisma 负责类型、迁移编排和常规访问；以后遇到的 CHECK、部分索引、表达式索引等使用版本化 SQL 迁移保留，不用 `db push` 代替迁移。
- M0 只建立数据库连接与迁移/seed 工具链，不在初始迁移中创建业务实体表。M1 起由拥有该实体的模块逐步增加迁移。
- Route Handler 是 `/api/v1` 的外部写入边界；业务规则在模块应用服务中。M0 只建立统一响应、requestId、日志和健康检查的基础设施，不实现业务 API。
- 认证库、邮件 Provider 和数据表的接入属于 M1；M0 只预留配置字段和服务边界，不创建可被误用的免认证入口。
- 开发/测试邮件使用本地捕获器；M0 不依赖真实第三方密钥。
- 原型只作视觉参考。M0 的页面不复制原型脚本或虚构统计，不提供无后端支撑的提交按钮。

## 文件变更计划

### 工程与配置

- `package.json`、`pnpm-lock.yaml`、`tsconfig.json`、Next/ESLint/Prettier/Vitest/Playwright 配置
- `.gitignore`、`.env.example`、`compose.yaml`、`README.md`

### 页面与共享基础

- `app/layout.tsx`、`app/globals.css`、`app/page.tsx`、`app/not-found.tsx`、`app/error.tsx`
- `app/health/route.ts`
- `components/ui/*`、`components/layout/*`、`lib/ui/cn.ts`
- `lib/config/*`、`lib/http/*`、`lib/observability/*`

### 数据库与测试

- `lib/db/*`、`prisma/schema.prisma`、`prisma.config.ts`、`prisma/seed.ts`
- `tests/unit/*`、`tests/integration/*`、`tests/e2e/*`、`tests/support/*`
- `.github/workflows/ci.yml`
- `vitest.config.ts`、`playwright.config.ts`

### 文档

- `docs/IMPLEMENTATION_PLAN.md` 标记已确认
- `docs/IMPLEMENTATION_STATUS.md` 在 M0 实际检查完成后创建

## 环境说明

当前主机没有可用的 Docker CLI，因此 Compose 配置的静态审查不等于本机已通过容器验收。M0 会在可用时用本机 PostgreSQL 完成迁移、连接和集成检查，并在实施状态中准确记录哪些检查实际执行、哪些仍受环境限制。CI 使用真实 PostgreSQL 服务。
