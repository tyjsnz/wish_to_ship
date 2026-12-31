# Repository instructions for coding agents

Wish-to-Ship is a milestone-driven product. Before editing, read:

1. `HANDOFF.md` — current machine state, Windows setup, hard guardrails.
2. `docs/IMPLEMENTATION_STATUS.md` — verified checkpoint and remaining work.
3. `docs/IMPLEMENTATION_PLAN.md` — accepted plan, known doc conflicts (C-01–C-14), dependency rules.
4. `docs/adr/0001-accepted-plan-decisions.md` (plus `docs/adr/0003-m1-identity-workspace-implementation.md`, `docs/adr/0004-m2-wish-market-and-consent.md`, `docs/adr/0005-m3-evidence-triage-and-assessment.md`, `docs/adr/0006-m4-brief-and-build-opportunities.md` and `docs/adr/0007-m5-delivery-feedback-and-adoption.md` for implemented M1–M5 boundaries) — already accepted product decisions.
5. The source requirements in `docs/PRD.md`, `docs/TECHNICAL_DESIGN.md`, `db/schema.sql`, `api/openapi.yaml`, `docs/AGENT_TASKS.md`, `docs/ACCEPTANCE_TESTS.md`, `docs/UI_DESIGN.md`.

## State

- Current checkpoint: **M5 only (交付、试用反馈、采用与公开 Shipped 案例)**. M0–M5 local checks passed (prettier `--check .`, eslint 0 warnings, `tsc --noEmit` 0 errors, unit 16 files / 111 tests, real-PostgreSQL integration 13 files / 58 tests, clean `next build`, Chromium E2E 15 tests via `E2E_PORT=3100 --trace=off --workers=4`, fresh DB `migrate deploy` (7 migrations) + `seed` ×2); container runtime was not verified because Docker daemon is unavailable (only `docker compose config --quiet` passed), real Resend delivery is unverified (in-app `notifications` is DB-only, no email outbox), and M2 (`b9347c6`), M3 (`e61f886`), M4 (`e22ed59`) and M5 were committed locally only (not pushed to `origin/main`, so GitHub Actions has not run for them). This Windows machine uses native PostgreSQL 17.
- **M0–M5 已实现**（工程底座；认证/工作区/成员/角色/邀请/审计；公开需求市场与录入/显式公开同意/归档/幂等限流；证据采集与核验/公开证据摘要/受控状态机/五维评估/平台审核队列；Brief 编辑与不可变版本/确认/发布/撤回/Markdown 导出、`validated → brief_draft → build_ready` 与 `ReadinessPolicy m4-v1`、公开建造机会、承接申请与 `in_progress` BuildProject；进度更新、交付提交与审核、Wish 级测试者授权、owner/授权测试者试用反馈、`AdoptionPolicy m5-v1`、`shipped → adopted` 经理转换与撤回自动回退、公开 Shipped 案例、站内通知）；**M6 未实现**（无邮件 outbox、无全路径限流/幂等加固、无 SEO/可访问性收尾、无上线前合规）。Do not treat M6/P1 scope as existing capability. AT-001–AT-025 are met locally.
- Unless the user has explicitly authorized the next milestone (M6) in this session, inspect the repository, verify the environment, report, and wait. Do not jump from "continue" to M6–M6 extensions or P1/P2 features. Before M6 coding starts, freeze M6 scope in writing (email outbox/task table, rate-limit/idempotency coverage, C-14 launch blockers such as privacy/terms/data export-deletion).
- M5 invariants are frozen in ADR-0007: `accept` on a delivery never triggers `adopted`; `adopted` is manager-only via `/transition` from `shipped` and requires `AdoptionPolicy m5-v1` (at least one valid, non-withdrawn positive feedback — `triedProduct = true && solvedCoreProblem = true` — from the Wish owner or a tester authorized at submission time, on the project's latest delivery with status `submitted|accepted`); `testerBasis`/`testerAuthorizationId` are server-derived; withdrawing the last valid positive feedback on an `adopted` Wish automatically reverts it to `shipped` with a null-actor system history row and audit; public Shipped lists only `adopted + public + not archived + explicit public consent`; delivery/feedback/tester writes are strict and never expose emails, feedback bodies, or internal user ids in public DTOs.
- Never `git push`, restart services, or stop unrelated local processes without explicit user confirmation.

## Non-negotiable rules

- PRD is the business source of truth; do not change product positioning or core flow to make tests easier. Record conflicts and get an explicit decision.
- Implement milestones M0 → M6 in order. No P1/P2 features, payments, escrow, AI auto-coding/deployment, complex social features, or public developer scores in the MVP.
- Authorization is server-side. Public/private DTOs are separate. Never leak PII, private workspace data, or token material.
- Evidence is not votes; payment intent is not payment; delivery is not adoption. `adopted` requires an authorized tester's real trial feedback showing the core problem was solved.
- State transitions use server-side policy and history/audit; no direct status PATCH. Do not skip deterministic states (e.g. `submitted` → `triage` → `validating`).
- AI is optional P1 and only through a Provider interface; no core rule depends on a model. Never send private data to a third-party model without explicit workspace authorization.
- Respect the existing Apache-2.0 `LICENSE`.

## Working requirements

- Use native PostgreSQL 17 on Windows; do not require Docker. Docker files exist but their runtime is unverified.
- Node 24 (or 22.12+) and pnpm 12.4.1; `.nvmrc` is 24. Prisma 7 rejects Node 23.
- Every milestone: list planned files/migrations/tests first, implement incrementally, run formatter check, lint, typecheck, unit, real-PostgreSQL integration, and affected Playwright E2E, then update `docs/IMPLEMENTATION_STATUS.md` with actual results and remaining risks.
- Never commit `.env`, real secrets, database data, `.tmp`, generated Prisma client, `.next`, or test artifacts. Never invent test results or market data.
- Follow `HANDOFF.md` §4 for setup and §5–§6 for the current code boundary and next-milestone scope.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
