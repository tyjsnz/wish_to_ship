# Repository instructions for coding agents

Wish-to-Ship is a milestone-driven product. Before editing, read:

1. `HANDOFF.md` — current machine state, Windows setup, hard guardrails.
2. `docs/IMPLEMENTATION_STATUS.md` — verified checkpoint and remaining work.
3. `docs/IMPLEMENTATION_PLAN.md` — accepted plan, known doc conflicts (C-01–C-14), dependency rules.
4. `docs/adr/0001-accepted-plan-decisions.md` — already accepted product decisions.
5. The source requirements in `docs/PRD.md`, `docs/TECHNICAL_DESIGN.md`, `db/schema.sql`, `api/openapi.yaml`, `docs/AGENT_TASKS.md`, `docs/ACCEPTANCE_TESTS.md`, `docs/UI_DESIGN.md`.

## State

- Current checkpoint: **M1 only**. M0 and M1 local checks passed; container runtime was not verified because Docker daemon is unavailable. This Windows machine uses native PostgreSQL 17.
- **M1（认证、工作区、成员/角色、邀请、审计与私有隔离）已实现；M2–M6 未实现。** Do not treat planned files, the reference schema, future milestone pages, or the draft OpenAPI as existing capability beyond M1.
- Unless the user has explicitly authorized the next milestone in this session, inspect the repository, verify the environment, report, and wait. Do not jump from "continue" to M2–M6.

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
