# Repository instructions for coding agents

Wish-to-Ship is a milestone-driven product. Before editing, read:

1. `HANDOFF.md` — current machine state, Windows setup, hard guardrails.
2. `docs/IMPLEMENTATION_STATUS.md` — verified checkpoint and remaining work.
3. `docs/IMPLEMENTATION_PLAN.md` — accepted plan, known doc conflicts (C-01–C-14), dependency rules.
4. `docs/adr/0001-accepted-plan-decisions.md` (plus `docs/adr/0003-m1-identity-workspace-implementation.md`, `docs/adr/0004-m2-wish-market-and-consent.md`, `docs/adr/0005-m3-evidence-triage-and-assessment.md`, `docs/adr/0006-m4-brief-and-build-opportunities.md`, `docs/adr/0007-m5-delivery-feedback-and-adoption.md` and `docs/adr/0008-m6-release-readiness.md` for implemented M1–M6 boundaries) — already accepted product decisions. `docs/OPERATIONS.md` covers M6 backup/restore, outbox scheduling, failure recovery and the C-14 launch blockers.
5. The source requirements in `docs/PRD.md`, `docs/TECHNICAL_DESIGN.md`, `db/schema.sql`, `api/openapi.yaml`, `docs/AGENT_TASKS.md`, `docs/ACCEPTANCE_TESTS.md`, `docs/UI_DESIGN.md`.

## State

- Current checkpoint: **M6 only (发布准备与加固：邮件 outbox、8 条按 actor 限流、3 个创建端点幂等加固、SEO/noindex 与移动端可访问性收尾、运维文档)**. M0–M6 local checks passed (prettier `--check .`, eslint 0 warnings, `tsc --noEmit` 0 errors, unit 17 files / 123 tests, real-PostgreSQL integration 14 files / 64 tests with `fileParallelism: false`, clean `next build`, Chromium E2E 19 tests via `E2E_PORT=3100 --trace=off --workers=4`, fresh DB `migrate deploy` (8 migrations) + `seed` ×2); container runtime was not verified because Docker daemon is unavailable (only `docker compose config --quiet` passed), real Resend delivery is unverified (outbox delivers only through `EMAIL_PROVIDER=file` capture locally or in-memory provider in integration tests), **C-14 is NOT implemented** (privacy policy, terms, data export/deletion, retention), and M2–M6 plus the M6 test fix are pushed to `origin/main` (`b9347c6`, `e61f886`, `e22ed59`, `97d4fb4`, `148c446`, `c3b3a47`); GitHub Actions CI run #8 for `c3b3a47` passed (run #7 failed because an integration test hardcoded `localhost:3000` while CI sets `APP_URL=http://127.0.0.1:3000`; fixed in `c3b3a47`). This Windows machine uses native PostgreSQL 17.
- **M0–M6 已实现**（工程底座；认证/工作区/成员/角色/邀请/审计；公开需求市场与录入/显式公开同意/归档/幂等限流；证据采集与核验/公开证据摘要/受控状态机/五维评估/平台审核队列；Brief 编辑与不可变版本/确认/发布/撤回/Markdown 导出、`validated → brief_draft → build_ready` 与 `ReadinessPolicy m4-v1`、公开建造机会、承接申请与 `in_progress` BuildProject；进度更新、交付提交与审核、Wish 级测试者授权、owner/授权测试者试用反馈、`AdoptionPolicy m5-v1`、`shipped → adopted` 经理转换与撤回自动回退、公开 Shipped 案例、站内通知；M6 邮件 outbox（6 类业务通知、重试退避、脱敏、内部 worker 路由与 `pnpm email:outbox`）、`rate_limit_counters` 8 条限流策略、申请/交付/反馈三端点 `Idempotency-Key` 幂等加固、`robots.txt`/`sitemap.xml`/`metadataBase`/canonical/`aria-current`）。**C-14 未实现**（无隐私政策、条款、数据导出/删除端点与保留期限），也**没有** P1/P2（支付、AI、公开开发者信用分等）。Do not treat C-14/P1 scope as existing capability. AT-001–AT-025 are met locally.
- Unless the user explicitly authorizes the next piece of work, inspect the repository, verify the environment, report, and wait. Do not jump from "continue" to C-14, P1/P2 features, outbox scheduling built-ins, notification pagination, or any change to frozen M0–M6 product rules. Before any new scope starts (C-14 launch blockers such as privacy/terms/data export-deletion, or a new feature), freeze its scope in writing first and list planned files/migrations/tests.
- M5 invariants are frozen in ADR-0007: `accept` on a delivery never triggers `adopted`; `adopted` is manager-only via `/transition` from `shipped` and requires `AdoptionPolicy m5-v1` (at least one valid, non-withdrawn positive feedback — `triedProduct = true && solvedCoreProblem = true` — from the Wish owner or a tester authorized at submission time, on the project's latest delivery with status `submitted|accepted`); `testerBasis`/`testerAuthorizationId` are server-derived; withdrawing the last valid positive feedback on an `adopted` Wish automatically reverts it to `shipped` with a null-actor system history row and audit; public Shipped lists only `adopted + public + not archived + explicit public consent`; delivery/feedback/tester writes are strict and never expose emails, feedback bodies, or internal user ids in public DTOs.
- M6 invariants are frozen in ADR-0008: business notifications (`delivery_submitted`, `delivery_accepted`, `delivery_changes_requested`, `feedback_submitted`, `wish_adopted`, `tester_authorized`) are enqueued into `email_outbox` inside the same DB transaction as the in-app notification (magic links and workspace invitations stay synchronous); `dedupe_key = notification:<notificationId>`; subject `[Wish to Ship] <title>` (≤200) and body is the in-app copy plus an `APP_URL` link, never feedback bodies, other users' emails or tokens; `processEmailOutbox` claims due `pending` rows with `FOR UPDATE SKIP LOCKED`, retries with 1/2/4/8/16-minute backoff (capped 1h) up to `max_attempts` (5) then `failed`, and sanitizes `last_error` (emails → `[redacted-email]`, ≤300 chars); `POST /api/internal/email-outbox/process` returns 404 when `EMAIL_WORKER_TOKEN` is unset, 401 `WORKER_UNAUTHORIZED` for missing/wrong `x-worker-token` (constant-time compare), 200 with `{claimed, sent, retried, failed}` on success, 503 `EMAIL_OUTBOX_UNAVAILABLE` on failure — it is not part of the `/api/v1` contract; 8 per-actor fixed-window rate limit policies live in `lib/http/rate-limit.ts` (`RATE_LIMITS`) and run inside the transaction before any write (429 `RATE_LIMITED` + `details.retryAfterSeconds` + `Retry-After`, zero side effects); application/delivery/feedback creates accept optional `Idempotency-Key` (replay returns the original resource with its current state and no extra audit/notification/outbox/rate-limit consumption; same key + different body → 409 `IDEMPOTENCY_CONFLICT`; malformed key → 400); `/sitemap.xml` and `/robots.txt` only expose public pages/entities and derive the origin from `APP_URL`.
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
