import { randomUUID } from "node:crypto";

import { afterEach, afterAll, describe, expect, it, vi } from "vitest";

import { POST as transitionRoute } from "@/app/api/v1/wishes/[wishId]/transition/route";
import { GET as readinessRoute } from "@/app/api/v1/wishes/[wishId]/readiness/route";
import { GET as historyRoute } from "@/app/api/v1/wishes/[wishId]/history/route";
import {
  GET as privateDetailRoute,
  PATCH as updateWishRoute,
} from "@/app/api/v1/wishes/[wishId]/route";
import { GET as moderationListRoute } from "@/app/api/v1/moderation/wishes/route";
import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";
import { parseInput } from "@/lib/http/validation";
import { wishCreateSchema } from "@/modules/wish/validation";
import { createWish } from "@/modules/wish/application/wish-service";
import { createWorkspace } from "@/modules/workspace/application/workspace-service";
import {
  IntegrationFixture,
  uniqueSlug,
  type TestIdentity,
} from "../support/integration-fixtures";

// 2026-12-31 M3: real-PostgreSQL state machine, restore matrix, moderation queue and
// ReadinessPolicy build_ready guard (AT-008 revised C-02, AT-009, AT-010 partial, AT-022, AT-025).

const authState = vi.hoisted(() => ({
  actor: null as Actor | null,
}));

vi.mock("@/modules/auth/actor", async () => {
  const { AppError } = await import("@/lib/http/errors");
  return {
    getActor: async () => authState.actor,
    requireActor: async () => {
      if (!authState.actor) {
        throw new AppError({
          code: "AUTHENTICATION_REQUIRED",
          status: 401,
          message: "请先登录后再继续。",
        });
      }
      return authState.actor;
    },
  };
});

const fixture = new IntegrationFixture();
const BASE = "http://localhost:3000";

afterEach(async () => {
  authState.actor = null;
  await fixture.cleanup();
});

afterAll(async () => {
  await fixture.cleanup();
  await disconnectPrisma();
});

function apiRequest(
  pathname: string,
  options: {
    method?: "GET" | "POST" | "PATCH";
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Request {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    accept: "application/json",
    ...(method === "GET" ? {} : { "content-type": "application/json" }),
    ...options.headers,
  };
  if (method !== "GET") headers.origin ??= BASE;
  return new Request(new URL(pathname, BASE), {
    method,
    headers,
    ...(method === "GET" ? {} : { body: JSON.stringify(options.body ?? {}) }),
  });
}

async function postTransition(
  actor: Actor | null,
  wishId: string,
  body: unknown,
  requestId?: string,
) {
  authState.actor = actor;
  return transitionRoute(
    apiRequest(`/api/v1/wishes/${wishId}/transition`, {
      method: "POST",
      body,
      headers: requestId ? { "x-request-id": requestId } : undefined,
    }),
    { params: Promise.resolve({ wishId }) },
  );
}

async function getReadiness(actor: Actor | null, wishId: string) {
  authState.actor = actor;
  return readinessRoute(apiRequest(`/api/v1/wishes/${wishId}/readiness`), {
    params: Promise.resolve({ wishId }),
  });
}

async function getHistory(actor: Actor | null, wishId: string) {
  authState.actor = actor;
  return historyRoute(apiRequest(`/api/v1/wishes/${wishId}/history`), {
    params: Promise.resolve({ wishId }),
  });
}

async function getModerationWishes(actor: Actor | null, query = "") {
  authState.actor = actor;
  return moderationListRoute(
    apiRequest(`/api/v1/moderation/wishes${query ? `?${query}` : ""}`),
  );
}

async function makeWish(
  owner: TestIdentity,
  overrides: Record<string, unknown> = {},
) {
  const input = parseInput(wishCreateSchema, {
    title: `自动汇总多平台对账数据 ${randomUUID().slice(0, 6)}`,
    problemStatement:
      "运营团队每天需要从五个平台导出订单表手工核对差异，耗时且经常出错。",
    targetUser: "电商运营主管",
    usageScenario: "每天上午十点前汇总前一天各渠道订单并标记异常。",
    occurrenceFrequency: "daily",
    currentSolution: "目前没有解决办法，使用 Excel 手工比对",
    visibility: "public",
    confirmPublicConsent: true,
    categoryKey: "file_processing",
    ...overrides,
  });
  const { wish } = await createWish(owner.actor, input);
  return wish;
}

async function makeModerator(label: string) {
  const identity = await fixture.identity(label);
  await getPrismaClient().appUser.update({
    where: { id: identity.actor.id },
    data: { isPlatformModerator: true },
  });
  const moderatorActor: Actor = {
    ...identity.actor,
    isPlatformModerator: true,
  };
  return { ...identity, actor: moderatorActor };
}

const PRIVATE_DETAIL_KEYS = [
  "id",
  "publicRef",
  "slug",
  "title",
  "summary",
  "status",
  "categoryKey",
  "categoryLabel",
  "tags",
  "occurrenceFrequency",
  "createdAt",
  "updatedAt",
  "problemStatement",
  "targetUser",
  "usageScenario",
  "currentSolution",
  "expectedOutcome",
  "impactDescription",
  "visibility",
  "ownerUserId",
  "workspaceId",
  "workspaceSlug",
  "workspaceName",
  "publicConsentAt",
  "archivedAt",
  "permissions",
].sort();

describe("M3 controlled transition graph & AT-008 (revised C-02)", () => {
  it("executes submitted -> triage -> validating in two authorized steps with atomic history and audit", async () => {
    const owner = await fixture.identity("m3transowner");
    const wish = await makeWish(owner, {
      visibility: "private",
      confirmPublicConsent: false,
    });
    const prisma = getPrismaClient();

    const r1 = await postTransition(
      owner.actor,
      wish.id,
      { toStatus: "triage" },
      "req-m3-t1",
    );
    expect(r1.status).toBe(200);
    const b1 = await r1.json();
    expect(b1.wish.status).toBe("triage");
    expect(Object.keys(b1.wish).sort()).toEqual(PRIVATE_DETAIL_KEYS);
    expect("evidenceSummary" in b1.wish).toBe(false);

    const r2 = await postTransition(
      owner.actor,
      wish.id,
      { toStatus: "validating" },
      "req-m3-t2",
    );
    expect(r2.status).toBe(200);
    expect((await r2.json()).wish.status).toBe("validating");

    const history = await prisma.wishStatusHistory.findMany({
      where: { wishId: wish.id },
      orderBy: { createdAt: "asc" },
    });
    // initial create (null -> submitted) + triage + validating
    expect(history).toHaveLength(3);
    expect(history[1]).toMatchObject({
      fromStatus: "submitted",
      toStatus: "triage",
      actorUserId: owner.actor.id,
    });
    expect(history[2]).toMatchObject({
      fromStatus: "triage",
      toStatus: "validating",
      actorUserId: owner.actor.id,
    });
    expect(history[2]?.exceptionApproved).toBe(false);

    const transitionAudits = await prisma.auditLog.findMany({
      where: { action: "wish.transitioned", entityId: wish.id },
    });
    expect(transitionAudits).toHaveLength(2);
    const audit2 = transitionAudits.find((a) => a.requestId === "req-m3-t2");
    expect(audit2).toBeTruthy();
    expect(audit2?.changeSummary).toMatchObject({
      fromStatus: "triage",
      toStatus: "validating",
      governanceScope: "private_manager",
      hasReason: false,
      categoryChanged: false,
    });
  });

  it("rejects skip-level, rollback, M4/M5 targets and PATCH status without changing state/history", async () => {
    const owner = await fixture.identity("m3skipowner");
    const prisma = getPrismaClient();
    const wish = await makeWish(owner, {
      visibility: "private",
      confirmPublicConsent: false,
    });

    for (const target of [
      "validating",
      "validated",
      "needs_info",
      "not_now",
      "brief_draft",
      "build_ready",
      "building",
      "shipped",
      "adopted",
      "draft",
    ]) {
      const res = await postTransition(owner.actor, wish.id, {
        toStatus: target,
      });
      expect(res.status, `target ${target}`).toBe(409);
      const body = await res.json();
      expect(body.error.code).toBe(
        target === "build_ready"
          ? "BUILD_READINESS_BLOCKED"
          : "WISH_STATE_CONFLICT",
      );
      // Error envelope must not leak stack traces or SQL.
      expect(body.error.message).not.toContain("SELECT");
      expect(JSON.stringify(body)).not.toContain("    at ");
    }

    // PATCH status rejected with 400 VALIDATION_ERROR details.fields.status.
    authState.actor = owner.actor;
    const patchRes = await updateWishRoute(
      apiRequest(`/api/v1/wishes/${wish.id}`, {
        method: "PATCH",
        body: { status: "triage" },
      }),
      { params: Promise.resolve({ wishId: wish.id }) },
    );
    expect(patchRes.status).toBe(400);
    const patchBody = await patchRes.json();
    expect(patchBody.error.code).toBe("VALIDATION_ERROR");
    expect(patchBody.error.details.fields.status).toBeTruthy();

    // Unauthorized: plain member of workspace gets 403, non-member stranger on private wish gets 404.
    const wsOwner = await fixture.identity("m3aclwsowner");
    const creator = await fixture.identity("m3aclwscreator");
    const member = await fixture.identity("m3aclwsmember");
    const ws = await createWorkspace(wsOwner.actor, {
      name: "流转权限测试空间",
      slug: uniqueSlug("m3aclp"),
      description: undefined,
    });
    fixture.trackWorkspace(ws.id);
    await prisma.workspaceMembership.createMany({
      data: [
        { workspaceId: ws.id, userId: creator.actor.id, role: "member" },
        { workspaceId: ws.id, userId: member.actor.id, role: "member" },
      ],
    });
    const wsWish = await makeWish(creator, {
      workspaceSlug: ws.slug,
      visibility: "private",
      confirmPublicConsent: false,
    });
    const memberTrans = await postTransition(member.actor, wsWish.id, {
      toStatus: "triage",
    });
    expect(memberTrans.status).toBe(403);
    expect((await memberTrans.json()).error.code).toBe("WISH_ACTION_FORBIDDEN");
    expect(
      (await postTransition(owner.actor, wsWish.id, { toStatus: "triage" }))
        .status,
    ).toBe(404);

    // Pure Moderator on private wish also gets 404 (no private governance access).
    const mod = await makeModerator("m3transprivmod");
    expect(
      (
        await postTransition(mod.actor, wsWish.id, {
          toStatus: "triage",
          reason: "试图分诊私有需求",
        })
      ).status,
    ).toBe(404);
    expect(
      (await postTransition(mod.actor, "not-a-uuid", { toStatus: "triage" }))
        .status,
    ).toBe(404);
    expect(
      (await postTransition(null, wsWish.id, { toStatus: "triage" })).status,
    ).toBe(401);

    // Nothing changed on either wish.
    const after = await prisma.wish.findMany({
      where: { id: { in: [wish.id, wsWish.id] } },
    });
    expect(after.every((row) => row.status === "submitted")).toBe(true);
    const histories = await prisma.wishStatusHistory.findMany({
      where: { wishId: { in: [wish.id, wsWish.id] } },
    });
    expect(histories).toHaveLength(2); // only the two initial create records
  });

  it("enforces reason-required transitions, category updates, archivedAt consistency and restore permission matrix", async () => {
    const owner = await fixture.identity("m3resowner");
    const prisma = getPrismaClient();

    // needs_info / not_now / /transition archive require reason.
    const w1 = await makeWish(owner);
    expect(
      (await postTransition(owner.actor, w1.id, { toStatus: "triage" })).status,
    ).toBe(200);
    const noReason = await postTransition(owner.actor, w1.id, {
      toStatus: "needs_info",
    });
    expect(noReason.status).toBe(400);
    expect((await noReason.json()).error.details.fields.reason).toBeTruthy();
    expect(
      (
        await postTransition(owner.actor, w1.id, {
          toStatus: "needs_info",
          reason: "需要补充典型客户的日单量",
        })
      ).status,
    ).toBe(200);

    // Category adjustment on transition (WISH-004).
    const catChange = await postTransition(owner.actor, w1.id, {
      toStatus: "validating",
      categoryKey: "reporting_analytics",
    });
    expect(catChange.status).toBe(200);
    expect((await catChange.json()).wish).toMatchObject({
      status: "validating",
      categoryKey: "reporting_analytics",
      categoryLabel: "报表与分析",
    });
    // Unknown category on a graph-allowed transition -> 400.
    expect(
      (
        await postTransition(owner.actor, w1.id, {
          toStatus: "needs_info",
          reason: "测试未知分类拒绝",
          categoryKey: "does_not_exist_xyz",
        })
      ).status,
    ).toBe(400);
    // null clears category; archived via /transition sets archivedAt.
    const archRes = await postTransition(owner.actor, w1.id, {
      toStatus: "archived",
      reason: "验证后发现优先级较低，先归档",
      categoryKey: null,
    });
    expect(archRes.status).toBe(200);
    const archWish = (await archRes.json()).wish;
    expect(archWish.status).toBe("archived");
    expect(archWish.categoryKey).toBeNull();
    expect(archWish.archivedAt).not.toBeNull();

    // Restore archived -> triage with reason clears archivedAt (DB CHECK holds).
    const noRestoreReason = await postTransition(owner.actor, w1.id, {
      toStatus: "triage",
    });
    expect(noRestoreReason.status).toBe(400);
    const restored = await postTransition(owner.actor, w1.id, {
      toStatus: "triage",
      reason: "重新获得客户访谈反馈，恢复验证",
    });
    expect(restored.status).toBe(200);
    const restoredWish = (await restored.json()).wish;
    expect(restoredWish.status).toBe("triage");
    expect(restoredWish.archivedAt).toBeNull();

    // Workspace plain-member creator CANNOT restore, Owner/Admin CAN restore.
    const wsOwner = await fixture.identity("m3restwsowner");
    const wsAdmin = await fixture.identity("m3restwsadmin");
    const wsCreator = await fixture.identity("m3restwscreator");
    const ws = await createWorkspace(wsOwner.actor, {
      name: "恢复权限矩阵空间",
      slug: uniqueSlug("m3resws"),
      description: undefined,
    });
    fixture.trackWorkspace(ws.id);
    await prisma.workspaceMembership.createMany({
      data: [
        { workspaceId: ws.id, userId: wsAdmin.actor.id, role: "admin" },
        { workspaceId: ws.id, userId: wsCreator.actor.id, role: "member" },
      ],
    });
    const wsWish = await makeWish(wsCreator, {
      workspaceSlug: ws.slug,
      visibility: "private",
      confirmPublicConsent: false,
    });
    // Archive via /transition from submitted (reason required).
    const archWs = await postTransition(wsCreator.actor, wsWish.id, {
      toStatus: "archived",
      reason: "创建者先归档",
    });
    expect(archWs.status).toBe(200);

    // Plain member creator restore -> 403 WISH_ACTION_FORBIDDEN.
    const memberRestore = await postTransition(wsCreator.actor, wsWish.id, {
      toStatus: "triage",
      reason: "工作区普通创建者尝试恢复",
    });
    expect(memberRestore.status).toBe(403);
    expect((await memberRestore.json()).error.code).toBe(
      "WISH_ACTION_FORBIDDEN",
    );
    // Even without reason still 403 (permission before reason for restore non-allowed role).
    expect(
      (await postTransition(wsCreator.actor, wsWish.id, { toStatus: "triage" }))
        .status,
    ).toBe(403);

    // Admin restore -> 200 (reason required).
    expect(
      (await postTransition(wsAdmin.actor, wsWish.id, { toStatus: "triage" }))
        .status,
    ).toBe(400);
    expect(
      (
        await postTransition(wsAdmin.actor, wsWish.id, {
          toStatus: "triage",
          reason: "管理员恢复验证",
        })
      ).status,
    ).toBe(200);

    // M2 archive endpoint behavior unchanged: only submitted -> archived, reason optional.
    const m2Arch = await makeWish(owner, {
      visibility: "private",
      confirmPublicConsent: false,
    });
    const { archiveWish } =
      await import("@/modules/wish/application/wish-service");
    const archivedViaM2 = await archiveWish(owner.actor, m2Arch.id, {});
    expect(archivedViaM2.status).toBe("archived");
  });

  it("supports public Moderator governance on public wishes with mandatory reason and public DTO", async () => {
    const owner = await fixture.identity("m3modgovowner");
    const mod = await makeModerator("m3modgov");
    const prisma = getPrismaClient();
    const wish = await makeWish(owner);

    // Moderator (not member) must supply reason for ALL transitions.
    expect(
      (await postTransition(mod.actor, wish.id, { toStatus: "triage" })).status,
    ).toBe(400);
    const r = await postTransition(mod.actor, wish.id, {
      toStatus: "triage",
      reason: "平台初审分类与字段完整",
    });
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(Object.keys(body.wish).sort()).toHaveLength(18);
    expect(body.wish.status).toBe("triage");
    expect(body.wish.evidenceSummary.totalEvidenceCount).toBe(0);
    expect(JSON.stringify(body)).not.toContain("ownerUserId");

    // Audit has governanceScope = public_moderator.
    const audit = await prisma.auditLog.findFirst({
      where: { action: "wish.transitioned", entityId: wish.id },
    });
    expect(audit?.changeSummary).toMatchObject({
      governanceScope: "public_moderator",
      toStatus: "triage",
    });

    // Moderator category-only adjustment without reason is still 400 (any target graph change).
    expect(
      (
        await postTransition(mod.actor, wish.id, {
          toStatus: "validating",
          categoryKey: "reporting_analytics",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await postTransition(mod.actor, wish.id, {
          toStatus: "validating",
          categoryKey: "reporting_analytics",
          reason: "补充分类",
        })
      ).status,
    ).toBe(200);

    // Public Moderator can read history on public wish, cannot on private wish.
    const hist = await getHistory(mod.actor, wish.id);
    expect(hist.status).toBe(200);
    const histBody = await hist.json();
    expect(histBody.items.at(-1)).toMatchObject({
      fromStatus: "triage",
      toStatus: "validating",
      reason: "补充分类",
      exceptionApproved: false,
    });
    expect(
      histBody.items.some(
        (item: {
          reason: string | null;
          fromStatus: string;
          toStatus: string;
        }) =>
          item.reason === "平台初审分类与字段完整" &&
          item.fromStatus === "submitted" &&
          item.toStatus === "triage",
      ),
    ).toBe(true);
    expect(Object.keys(histBody.items.at(-1)).sort()).toEqual(
      [
        "id",
        "fromStatus",
        "toStatus",
        "reason",
        "exceptionApproved",
        "createdAt",
      ].sort(),
    );
    const priv = await makeWish(owner, {
      visibility: "private",
      confirmPublicConsent: false,
    });
    expect((await getHistory(mod.actor, priv.id)).status).toBe(404);
    expect((await getHistory(null, wish.id)).status).toBe(401);

    // Anonymous private detail via API is still 401 / 404.
    authState.actor = null;
    expect(
      (
        await privateDetailRoute(apiRequest(`/api/v1/wishes/${wish.id}`), {
          params: Promise.resolve({ wishId: wish.id }),
        })
      ).status,
    ).toBe(401);
  });
});

describe("Moderation queue GET /moderation/wishes", () => {
  it("enforces 401/403, SQL public-only invariant and exact 20-key DTO without PII", async () => {
    const owner = await fixture.identity("m3mqowner");
    const outsider = await fixture.identity("m3mquser");
    const mod = await makeModerator("m3mqmod");

    const marker = `审核队列标记${randomUUID().slice(0, 6)}`;
    const pubSubmitted = await makeWish(owner, {
      title: `${marker} 公开待分诊需求标题`,
      tags: [marker],
    });
    const pubArchived = await makeWish(owner, {
      title: `${marker} 公开已归档需求标题`,
      tags: [marker],
    });
    const privWish = await makeWish(owner, {
      title: `${marker} 私有绝不泄漏标题`,
      tags: [marker],
      visibility: "private",
      confirmPublicConsent: false,
    });
    // Archive pubArchived via M2 archive.
    const { archiveWish } =
      await import("@/modules/wish/application/wish-service");
    await archiveWish(owner.actor, pubArchived.id, { reason: "先归档" });

    expect((await getModerationWishes(null)).status).toBe(401);
    expect((await getModerationWishes(outsider.actor)).status).toBe(403);
    const forbidden = await getModerationWishes(outsider.actor);
    expect((await forbidden.json()).error.code).toBe("WISH_ACTION_FORBIDDEN");

    const res = await getModerationWishes(
      mod.actor,
      `q=${encodeURIComponent(marker)}&limit=50`,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ page: 1, limit: 50, total: 2 });
    const ids = body.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(pubSubmitted.id);
    expect(ids).toContain(pubArchived.id);
    expect(ids).not.toContain(privWish.id);
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("私有绝不泄漏标题");
    expect(serialized).not.toContain("ownerUserId");
    expect(serialized).not.toContain(owner.actor.id);
    expect(serialized).not.toContain(owner.email);

    const expectedKeys = [
      "id",
      "publicRef",
      "slug",
      "title",
      "summary",
      "status",
      "categoryKey",
      "categoryLabel",
      "tags",
      "occurrenceFrequency",
      "createdAt",
      "updatedAt",
      "problemStatement",
      "targetUser",
      "usageScenario",
      "currentSolution",
      "expectedOutcome",
      "impactDescription",
      "evidenceSummary",
      "archivedAt",
    ].sort();
    for (const item of body.items) {
      expect(Object.keys(item).sort()).toEqual(expectedKeys);
    }

    // Status filter for archived works; draft filter rejected by schema (400).
    const archOnly = await (
      await getModerationWishes(
        mod.actor,
        `q=${encodeURIComponent(marker)}&status=archived`,
      )
    ).json();
    expect(archOnly.items).toHaveLength(1);
    expect(archOnly.items[0].id).toBe(pubArchived.id);
    expect(archOnly.items[0].archivedAt).not.toBeNull();
    expect((await getModerationWishes(mod.actor, "status=draft")).status).toBe(
      400,
    );
    // Moderator can restore archived public wish via transition with reason.
    const restore = await postTransition(mod.actor, pubArchived.id, {
      toStatus: "triage",
      reason: "补充市场反馈后平台恢复至分诊",
    });
    expect(restore.status).toBe(200);
    const restoredDbRow = await getPrismaClient().wish.findUnique({
      where: { id: pubArchived.id },
    });
    expect(restoredDbRow?.archivedAt).toBeNull();
    expect(restoredDbRow?.status).toBe("triage");
  });
});

describe("ReadinessPolicy & build_ready guard (AT-009, AT-010)", () => {
  it("exposes m4-v1 checks with correct waivable flags and permissions", async () => {
    const owner = await fixture.identity("m3rdyowner");
    const memberUser = await fixture.identity("m3rdymember");
    const mod = await makeModerator("m3rdymod");
    const prisma = getPrismaClient();

    const pubWish = await makeWish(owner); // public, consent present, occurrenceFrequency daily
    const r1 = await getReadiness(owner.actor, pubWish.id);
    expect(r1.status).toBe(200);
    const rd1 = (await r1.json()).readiness;
    expect(rd1.policyVersion).toBe("m4-v1");
    expect(rd1.ready).toBe(false);
    expect(rd1.missingConditions).toEqual(
      expect.arrayContaining([
        "independent_evidence_insufficient",
        "high_quality_evidence_missing",
        "mvp_scope_missing",
        "acceptance_criteria_missing",
        "brief_not_confirmed_public",
      ]),
    );
    expect(rd1.missingConditions).not.toContain("problem_fields_incomplete");
    expect(rd1.missingConditions).not.toContain("public_consent_missing");
    expect(rd1.missingConditions).not.toContain("policy_safety_blocked");
    expect(rd1.checks).toHaveLength(8);
    expect(
      rd1.checks.find(
        (c: { code: string }) => c.code === "brief_not_confirmed_public",
      ).waivable,
    ).toBe(false);

    // Private wish misses public_consent_missing hard precondition.
    const privWish = await makeWish(owner, {
      visibility: "private",
      confirmPublicConsent: false,
    });
    const rdPriv = (await (await getReadiness(owner.actor, privWish.id)).json())
      .readiness;
    expect(rdPriv.missingConditions).toContain("public_consent_missing");
    expect(
      rdPriv.checks.find(
        (c: { code: string }) => c.code === "public_consent_missing",
      ).waivable,
    ).toBe(false);

    // Pure Moderator can read readiness on public wish (200) but not private wish (404).
    expect((await getReadiness(mod.actor, pubWish.id)).status).toBe(200);
    expect((await getReadiness(mod.actor, privWish.id)).status).toBe(404);
    expect((await getReadiness(null, pubWish.id)).status).toBe(401);

    // Plain workspace member (non-manager) gets 403.
    const ws = await createWorkspace(owner.actor, {
      name: "准入权限空间",
      slug: uniqueSlug("m3rdyws"),
      description: undefined,
    });
    fixture.trackWorkspace(ws.id);
    await prisma.workspaceMembership.create({
      data: { workspaceId: ws.id, userId: memberUser.actor.id, role: "member" },
    });
    const wsWish = await makeWish(owner, { workspaceSlug: ws.slug });
    expect((await getReadiness(memberUser.actor, wsWish.id)).status).toBe(403);
  });

  it("blocks build_ready with BUILD_READINESS_BLOCKED and enforces AT-010 exception audit & non-waivable hard preconditions", async () => {
    const owner = await fixture.identity("m3broowner");
    const adminUser = await fixture.identity("m3broadmin");
    const mod = await makeModerator("m3bromod");
    const prisma = getPrismaClient();

    const privWish = await makeWish(owner, {
      visibility: "private",
      confirmPublicConsent: false,
    });

    // 1) Owner without exception -> 409 BUILD_READINESS_BLOCKED, no exception audit, no history change.
    const histBefore = await prisma.wishStatusHistory.count({
      where: { wishId: privWish.id },
    });
    const plainBlock = await postTransition(owner.actor, privWish.id, {
      toStatus: "build_ready",
    });
    expect(plainBlock.status).toBe(409);
    const plainBody = await plainBlock.json();
    expect(plainBody.error.code).toBe("BUILD_READINESS_BLOCKED");
    expect(plainBody.error.details.policyVersion).toBe("m4-v1");
    expect(plainBody.error.details.missingConditions).toContain(
      "brief_not_confirmed_public",
    );
    expect(plainBody.error.details.missingConditions).toContain(
      "public_consent_missing",
    );
    // Hard preconditions are NOT in waivableMissingConditions:
    expect(plainBody.error.details.waivableMissingConditions).not.toContain(
      "brief_not_confirmed_public",
    );
    expect(plainBody.error.details.waivableMissingConditions).not.toContain(
      "public_consent_missing",
    );
    expect(plainBody.error.details.waivableMissingConditions).not.toContain(
      "policy_safety_blocked",
    );
    expect(plainBody.error.details.waivableMissingConditions).toContain(
      "mvp_scope_missing",
    );
    expect(
      await prisma.auditLog.count({
        where: {
          action: "wish.build_ready_exception_blocked",
          entityId: privWish.id,
        },
      }),
    ).toBe(0);
    expect(
      await prisma.wishStatusHistory.count({ where: { wishId: privWish.id } }),
    ).toBe(histBefore);

    // 2) Non-Moderator (owner / workspace Admin) exceptionApproved:true -> 403 WISH_ACTION_FORBIDDEN.
    for (const candidate of [owner.actor, adminUser.actor]) {
      if (candidate === adminUser.actor) continue;
      const res = await postTransition(candidate, privWish.id, {
        toStatus: "build_ready",
        exceptionApproved: true,
        reason: "非审核员试图例外放行",
      });
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("WISH_ACTION_FORBIDDEN");
    }

    // Workspace Admin on a workspace wish also gets 403 for exceptionApproved:true.
    const ws = await createWorkspace(adminUser.actor, {
      name: "例外角色测试空间",
      slug: uniqueSlug("m3exws"),
      description: undefined,
    });
    fixture.trackWorkspace(ws.id);
    const adminWish = await makeWish(adminUser, { workspaceSlug: ws.slug });
    const adminExc = await postTransition(adminUser.actor, adminWish.id, {
      toStatus: "build_ready",
      exceptionApproved: true,
      reason: "工作区管理员尝试例外放行建造",
    });
    expect(adminExc.status).toBe(403);
    expect((await adminExc.json()).error.code).toBe("WISH_ACTION_FORBIDDEN");

    // 3) Non-build_ready target with exceptionApproved:true by Moderator on a public wish -> 400 VALIDATION_ERROR.
    const wrongTarget = await postTransition(
      mod.actor,
      (await makeWish(owner)).id,
      {
        toStatus: "triage",
        exceptionApproved: true,
        reason: "非 build_ready 却传了例外标记",
      },
    );
    expect(wrongTarget.status).toBe(400);
    expect((await wrongTarget.json()).error.code).toBe("VALIDATION_ERROR");

    // 4) Moderator exceptionApproved:true without reason on public wish -> 400 details.fields.reason, NO audit committed.
    const pubWishForNoReason = await makeWish(owner);
    const noReasonExc = await postTransition(mod.actor, pubWishForNoReason.id, {
      toStatus: "build_ready",
      exceptionApproved: true,
    });
    expect(noReasonExc.status).toBe(400);
    expect((await noReasonExc.json()).error.details.fields.reason).toBeTruthy();
    expect(
      await prisma.auditLog.count({
        where: {
          action: "wish.build_ready_exception_blocked",
          entityId: pubWishForNoReason.id,
        },
      }),
    ).toBe(0);

    // 5) Moderator with reason on PRIVATE wish: pure Moderator can't even see private wish -> 404.
    expect(
      (
        await postTransition(mod.actor, privWish.id, {
          toStatus: "build_ready",
          exceptionApproved: true,
          reason: "对私有需求尝试例外",
        })
      ).status,
    ).toBe(404);

    // 6) Moderator with reason on PUBLIC wish: 409 + exception-blocked audit COMMITTED, status & history untouched.
    const pubWish = await makeWish(owner); // public, consent present
    const beforeHistCount = await prisma.wishStatusHistory.count({
      where: { wishId: pubWish.id },
    });
    const blockedExc = await postTransition(
      mod.actor,
      pubWish.id,
      {
        toStatus: "build_ready",
        exceptionApproved: true,
        reason: "申请提前进入建造验证商业假设",
      },
      "req-exc-blocked-1",
    );
    expect(blockedExc.status).toBe(409);
    expect((await blockedExc.json()).error.code).toBe(
      "BUILD_READINESS_BLOCKED",
    );

    const committedAudit = await prisma.auditLog.findFirst({
      where: {
        action: "wish.build_ready_exception_blocked",
        entityId: pubWish.id,
      },
    });
    expect(committedAudit).toBeTruthy();
    expect(committedAudit?.actorUserId).toBe(mod.actor.id);
    expect(committedAudit?.entityType).toBe("wish");
    expect(committedAudit?.requestId).toBe("req-exc-blocked-1");
    const summary = committedAudit?.changeSummary as Record<string, unknown>;
    expect(summary.reason).toBe("申请提前进入建造验证商业假设");
    expect(summary.policyVersion).toBe("m4-v1");
    expect(Array.isArray(summary.missingConditions)).toBe(true);
    expect(summary.missingConditions).toContain("brief_not_confirmed_public");

    const pubAfter = await prisma.wish.findUnique({
      where: { id: pubWish.id },
    });
    expect(pubAfter?.status).toBe("submitted");
    expect(
      await prisma.wishStatusHistory.count({ where: { wishId: pubWish.id } }),
    ).toBe(beforeHistCount);
  });
});
