import { randomUUID } from "node:crypto";

import { afterEach, afterAll, describe, expect, it, vi } from "vitest";

import {
  GET as getBriefRoute,
  PUT as putBriefRoute,
} from "@/app/api/v1/wishes/[wishId]/brief/route";
import { POST as confirmBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/confirm/route";
import { POST as publishBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/publish/route";
import { POST as unpublishBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/unpublish/route";
import { GET as exportBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/export/route";
import {
  GET as listApplicationsRoute,
  POST as applyRoute,
} from "@/app/api/v1/briefs/[briefId]/applications/route";
import { POST as decideRoute } from "@/app/api/v1/briefs/[briefId]/applications/[applicationId]/decision/route";
import { GET as publicOpportunitiesRoute } from "@/app/api/v1/public/build-opportunities/route";
import { GET as publicOpportunityRoute } from "@/app/api/v1/public/build-opportunities/[briefId]/route";
import { GET as myProjectsRoute } from "@/app/api/v1/build-projects/route";
import { GET as projectDetailRoute } from "@/app/api/v1/build-projects/[projectId]/route";
import { POST as transitionRoute } from "@/app/api/v1/wishes/[wishId]/transition/route";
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

// 2026-12-31 M4: real-PostgreSQL Brief lifecycle, public opportunity gate, applications,
// accept/reject atomicity, BuildProject access and m4-v1 readiness (AT-012–AT-015, AT-009/010).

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
    method?: "GET" | "POST" | "PUT" | "PATCH";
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

async function transition(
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

async function getBrief(actor: Actor | null, wishId: string) {
  authState.actor = actor;
  return getBriefRoute(apiRequest(`/api/v1/wishes/${wishId}/brief`), {
    params: Promise.resolve({ wishId }),
  });
}

async function putBrief(actor: Actor | null, wishId: string, body: unknown) {
  authState.actor = actor;
  return putBriefRoute(
    apiRequest(`/api/v1/wishes/${wishId}/brief`, { method: "PUT", body }),
    { params: Promise.resolve({ wishId }) },
  );
}

async function briefAction(
  actor: Actor | null,
  wishId: string,
  action: "confirm" | "publish" | "unpublish",
) {
  authState.actor = actor;
  const route =
    action === "confirm"
      ? confirmBriefRoute
      : action === "publish"
        ? publishBriefRoute
        : unpublishBriefRoute;
  return route(
    apiRequest(`/api/v1/wishes/${wishId}/brief/${action}`, {
      method: "POST",
      body: {},
    }),
    { params: Promise.resolve({ wishId }) },
  );
}

async function exportBrief(actor: Actor | null, wishId: string) {
  authState.actor = actor;
  return exportBriefRoute(apiRequest(`/api/v1/wishes/${wishId}/brief/export`), {
    params: Promise.resolve({ wishId }),
  });
}

async function apply(actor: Actor | null, briefId: string, body: unknown) {
  authState.actor = actor;
  return applyRoute(
    apiRequest(`/api/v1/briefs/${briefId}/applications`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ briefId }) },
  );
}

async function listApplications(actor: Actor | null, briefId: string) {
  authState.actor = actor;
  return listApplicationsRoute(
    apiRequest(`/api/v1/briefs/${briefId}/applications`),
    { params: Promise.resolve({ briefId }) },
  );
}

async function decide(
  actor: Actor | null,
  briefId: string,
  applicationId: string,
  body: unknown,
  requestId?: string,
) {
  authState.actor = actor;
  return decideRoute(
    apiRequest(
      `/api/v1/briefs/${briefId}/applications/${applicationId}/decision`,
      {
        method: "POST",
        body,
        headers: requestId ? { "x-request-id": requestId } : undefined,
      },
    ),
    { params: Promise.resolve({ briefId, applicationId }) },
  );
}

async function listOpportunities(query = "") {
  authState.actor = null;
  return publicOpportunitiesRoute(
    apiRequest(`/api/v1/public/build-opportunities${query ? `?${query}` : ""}`),
  );
}

async function getOpportunity(briefId: string) {
  authState.actor = null;
  return publicOpportunityRoute(
    apiRequest(`/api/v1/public/build-opportunities/${briefId}`),
    { params: Promise.resolve({ briefId }) },
  );
}

async function listProjects(actor: Actor | null) {
  authState.actor = actor;
  return myProjectsRoute(apiRequest(`/api/v1/build-projects`));
}

async function getProject(actor: Actor | null, projectId: string) {
  authState.actor = actor;
  return projectDetailRoute(apiRequest(`/api/v1/build-projects/${projectId}`), {
    params: Promise.resolve({ projectId }),
  });
}

async function makeWish(
  owner: TestIdentity,
  overrides: Record<string, unknown> = {},
) {
  const input = parseInput(wishCreateSchema, {
    title: `多平台订单自动对账工具 ${randomUUID().slice(0, 6)}`,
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
  return {
    ...identity,
    actor: { ...identity.actor, isPlatformModerator: true },
  };
}

function completeBrief(overrides: Record<string, unknown> = {}) {
  return {
    title: "订单差异自动核对工具",
    problemContext:
      "运营团队每天需要从五个平台导出订单表手工核对差异，耗时且经常出错。",
    targetUsers: "电商运营主管与运营专员",
    goals: "自动汇总各渠道订单并标记金额或数量差异，将人工核对时间缩短一半。",
    mvpScope: ["导入五个平台的订单导出表", "按订单号比对并高亮差异"],
    nonGoals: ["不做自动退款", "不直接写入财务系统"],
    userScenarios: [
      "运营专员每天上午上传各平台订单表并查看差异清单。",
      "主管复核差异后导出结果发给财务。",
    ],
    functionalRequirements: ["支持上传 CSV 与 Excel", "差异结果可导出"],
    acceptanceCriteria: [
      {
        given: "两个平台存在同一订单金额不一致",
        when: "运营专员点击开始核对",
        then: "差异订单被高亮并显示两边金额",
      },
    ],
    risks: ["不同平台导出字段命名不一致导致匹配失败"],
    referenceLinks: [
      { label: "示例订单表", url: "https://example.com/orders" },
    ],
    openQuestions: ["是否需要保存历史核对记录？"],
    ...overrides,
  };
}

function emptyDraft(overrides: Record<string, unknown> = {}) {
  return {
    title: "草稿",
    problemContext: "",
    targetUsers: "",
    goals: "",
    mvpScope: [],
    nonGoals: [],
    userScenarios: [],
    functionalRequirements: [],
    acceptanceCriteria: [],
    risks: [],
    referenceLinks: [],
    openQuestions: [],
    ...overrides,
  };
}

async function advanceToValidated(owner: TestIdentity, wishId: string) {
  for (const toStatus of ["triage", "validating", "validated"]) {
    const res = await transition(owner.actor, wishId, { toStatus });
    expect(res.status, `transition to ${toStatus}`).toBe(200);
  }
}

async function addVerifiedWorkflowEvidence(
  wishId: string,
  verifier: TestIdentity,
) {
  await getPrismaClient().evidence.create({
    data: {
      wishId,
      actorUserId: verifier.actor.id,
      evidenceType: "workflow_data",
      summary: "提供了真实订单核对流程截图与字段说明",
      payload: {},
      consentScope: "public",
      verificationStatus: "verified",
      verifiedBy: verifier.actor.id,
      verifiedAt: new Date(),
      sourceLabel: "运营团队访谈",
    },
  });
}

/** Creates a public Wish in build_ready with a published confirmed Brief. */
async function makeBuildReadyOpportunity(
  owner: TestIdentity,
  verifier: TestIdentity,
  overrides: Record<string, unknown> = {},
) {
  const wish = await makeWish(owner, overrides);
  await advanceToValidated(owner, wish.id);
  const draft = await putBrief(owner.actor, wish.id, completeBrief());
  expect(draft.status).toBe(200);
  const briefId = (await draft.json()).brief.id as string;
  expect((await briefAction(owner.actor, wish.id, "confirm")).status).toBe(200);
  expect((await briefAction(owner.actor, wish.id, "publish")).status).toBe(200);
  await addVerifiedWorkflowEvidence(wish.id, verifier);
  const ready = await transition(owner.actor, wish.id, {
    toStatus: "build_ready",
  });
  expect(ready.status, await ready.clone().text()).toBe(200);
  return { wish, briefId };
}

const APPLICATION_KEYS = [
  "id",
  "briefId",
  "proposal",
  "estimatedDuration",
  "portfolioUrls",
  "status",
  "decisionReason",
  "decidedAt",
  "createdAt",
  "updatedAt",
  "applicantDisplayName",
  "projectId",
].sort();

const PROJECT_KEYS = [
  "id",
  "briefId",
  "applicationId",
  "title",
  "status",
  "builderUserId",
  "builderDisplayName",
  "wishPublicRef",
  "wishSlug",
  "createdAt",
  "updatedAt",
].sort();

const OPPORTUNITY_SUMMARY_KEYS = [
  "briefId",
  "wishPublicRef",
  "wishSlug",
  "title",
  "summary",
  "categoryKey",
  "categoryLabel",
  "tags",
  "version",
  "publishedAt",
].sort();

const OPPORTUNITY_DETAIL_KEYS = [
  "briefId",
  "wishPublicRef",
  "wishSlug",
  "title",
  "problemContext",
  "targetUsers",
  "goals",
  "mvpScope",
  "nonGoals",
  "userScenarios",
  "functionalRequirements",
  "acceptanceCriteria",
  "risks",
  "referenceLinks",
  "openQuestions",
  "version",
  "evidenceSummary",
  "publishedAt",
].sort();

const BRIEF_KEYS = [
  "id",
  "wishId",
  "title",
  "status",
  "visibility",
  "currentVersion",
  "confirmedVersion",
  "confirmedAt",
  "createdAt",
  "updatedAt",
  "content",
  "versions",
].sort();

describe("M4 Brief lifecycle & Markdown export (AT-012, AT-013)", () => {
  it("creates a draft from validated (auto brief_draft), enforces completeness, versions, publish/withdraw and exports Markdown", async () => {
    const owner = await fixture.identity("m4briefowner");
    const stranger = await fixture.identity("m4briefstranger");
    const prisma = getPrismaClient();
    const wish = await makeWish(owner, {
      visibility: "public",
      confirmPublicConsent: true,
    });

    // Before validation no Brief can be created.
    const early = await putBrief(owner.actor, wish.id, completeBrief());
    expect(early.status).toBe(409);
    expect((await early.json()).error.code).toBe("BRIEF_STATE_CONFLICT");

    await advanceToValidated(owner, wish.id);
    const empty = await getBrief(owner.actor, wish.id);
    expect(empty.status).toBe(200);
    expect((await empty.json()).brief).toBeNull();

    // Create an incomplete draft -> auto validated -> brief_draft with history + audit.
    const draftRes = await putBrief(owner.actor, wish.id, emptyDraft());
    expect(draftRes.status).toBe(200);
    const draft = (await draftRes.json()).brief;
    expect(Object.keys(draft).sort()).toEqual(BRIEF_KEYS);
    expect(draft).toMatchObject({
      wishId: wish.id,
      status: "draft",
      visibility: "private",
      currentVersion: 1,
      confirmedVersion: null,
      confirmedAt: null,
    });
    expect(draft.versions).toHaveLength(1);

    const wishAfterDraft = await prisma.wish.findUnique({
      where: { id: wish.id },
    });
    expect(wishAfterDraft?.status).toBe("brief_draft");
    const autoHistory = await prisma.wishStatusHistory.findFirst({
      where: { wishId: wish.id, toStatus: "brief_draft" },
      orderBy: { createdAt: "desc" },
    });
    expect(autoHistory).toMatchObject({
      fromStatus: "validated",
      toStatus: "brief_draft",
      actorUserId: owner.actor.id,
      exceptionApproved: false,
    });
    const autoAudit = await prisma.auditLog.findFirst({
      where: { action: "wish.transitioned", entityId: wish.id },
      orderBy: { createdAt: "desc" },
    });
    expect(autoAudit?.changeSummary).toMatchObject({
      fromStatus: "validated",
      toStatus: "brief_draft",
      trigger: "brief_created",
    });
    const createdAudit = await prisma.auditLog.findFirst({
      where: { action: "brief.created", entityId: draft.id },
    });
    expect(createdAudit?.entityType).toBe("brief");

    // Confirm incomplete draft -> 400 VALIDATION_ERROR with field list, nothing changes.
    const badConfirm = await briefAction(owner.actor, wish.id, "confirm");
    expect(badConfirm.status).toBe(400);
    const badConfirmBody = await badConfirm.json();
    expect(badConfirmBody.error.code).toBe("VALIDATION_ERROR");
    expect(badConfirmBody.error.details.fields.problemContext).toBeTruthy();
    expect(badConfirmBody.error.details.fields.acceptanceCriteria).toBeTruthy();
    expect(
      (await prisma.brief.findUniqueOrThrow({ where: { wishId: wish.id } }))
        .confirmedVersion,
    ).toBeNull();

    // Publish before confirm -> 409 BRIEF_STATE_CONFLICT.
    const earlyPublish = await briefAction(owner.actor, wish.id, "publish");
    expect(earlyPublish.status).toBe(409);
    expect((await earlyPublish.json()).error.code).toBe("BRIEF_STATE_CONFLICT");

    // Save complete content on the still-unconfirmed draft -> same version, in place.
    const saved = await putBrief(owner.actor, wish.id, completeBrief());
    expect(saved.status).toBe(200);
    const savedBrief = (await saved.json()).brief;
    expect(savedBrief.currentVersion).toBe(1);
    expect(savedBrief.versions).toHaveLength(1);
    expect(savedBrief.content.mvpScope).toHaveLength(2);
    expect(savedBrief.content.acceptanceCriteria[0]).toEqual({
      given: "两个平台存在同一订单金额不一致",
      when: "运营专员点击开始核对",
      then: "差异订单被高亮并显示两边金额",
    });

    // Confirm complete version -> confirmedVersion=1; Wish status unchanged.
    const confirmed = await briefAction(owner.actor, wish.id, "confirm");
    expect(confirmed.status).toBe(200);
    const confirmedBrief = (await confirmed.json()).brief;
    expect(confirmedBrief.confirmedVersion).toBe(1);
    expect(confirmedBrief.confirmedAt).not.toBeNull();
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("brief_draft");
    expect(
      await prisma.auditLog.count({
        where: { action: "brief.confirmed", entityId: draft.id },
      }),
    ).toBe(1);

    // Publish -> published + public.
    const published = await briefAction(owner.actor, wish.id, "publish");
    expect(published.status).toBe(200);
    const publishedBrief = (await published.json()).brief;
    expect(publishedBrief.status).toBe("published");
    expect(publishedBrief.visibility).toBe("public");
    expect(
      await prisma.auditLog.count({
        where: { action: "brief.published", entityId: draft.id },
      }),
    ).toBe(1);

    // Editing after publish creates v2, resets draft/private and clears confirmation.
    const revised = await putBrief(
      owner.actor,
      wish.id,
      completeBrief({ goals: "将人工核对时间缩短到原来的三分之一。" }),
    );
    expect(revised.status).toBe(200);
    const v2 = (await revised.json()).brief;
    expect(v2.currentVersion).toBe(2);
    expect(v2.status).toBe("draft");
    expect(v2.visibility).toBe("private");
    expect(v2.confirmedVersion).toBeNull();
    expect(v2.versions).toHaveLength(2);
    expect(
      v2.versions.map((item: { version: number }) => item.version),
    ).toEqual([1, 2]);
    // Public opportunity disappears while v2 is unconfirmed.
    expect((await getOpportunity(draft.id)).status).toBe(404);

    // Re-confirm v2 and publish again (Wish still brief_draft).
    expect((await briefAction(owner.actor, wish.id, "confirm")).status).toBe(
      200,
    );
    const republished = await briefAction(owner.actor, wish.id, "publish");
    expect(republished.status).toBe(200);
    expect((await republished.json()).brief.status).toBe("published");

    // Export Markdown (AT-013): headers, version, content, no private identifiers.
    const exported = await exportBrief(owner.actor, wish.id);
    expect(exported.status).toBe(200);
    expect(exported.headers.get("content-type")).toContain("text/markdown");
    expect(exported.headers.get("content-disposition")).toContain(
      `attachment; filename="brief-${wish.publicRef}-v2.md"`,
    );
    const markdown = await exported.text();
    expect(markdown).toContain("# 订单差异自动核对工具");
    expect(markdown).toContain("Brief 版本：v2");
    expect(markdown).toContain("## MVP 范围");
    expect(markdown).toContain("## 非目标");
    expect(markdown).toContain("**Given** 两个平台存在同一订单金额不一致");
    expect(markdown).toContain("## 证据摘要（公开范围聚合计数）");
    expect(markdown).not.toContain(owner.email);
    expect(markdown).not.toContain(owner.actor.id);
    expect(markdown).not.toContain("workspace");

    // Stranger cannot read or export the Brief of a personal wish (uniform 404).
    expect((await getBrief(stranger.actor, wish.id)).status).toBe(404);
    expect((await exportBrief(stranger.actor, wish.id)).status).toBe(404);

    // Withdraw -> draft/private, opportunity hidden again.
    const withdrawn = await briefAction(owner.actor, wish.id, "unpublish");
    expect(withdrawn.status).toBe(200);
    const withdrawnBrief = (await withdrawn.json()).brief;
    expect(withdrawnBrief.status).toBe("draft");
    expect(withdrawnBrief.visibility).toBe("private");
    expect(withdrawnBrief.confirmedVersion).toBe(2);
    expect((await getOpportunity(draft.id)).status).toBe(404);
  });

  it("enforces manager-only permissions: plain workspace member 403, platform moderator 403 on public wish", async () => {
    const wsOwner = await fixture.identity("m4briefwsowner");
    const creator = await fixture.identity("m4briefcreator");
    const member = await fixture.identity("m4briefmember");
    const mod = await makeModerator("m4briefmod");
    const prisma = getPrismaClient();
    const ws = await createWorkspace(wsOwner.actor, {
      name: "Brief 权限空间",
      slug: uniqueSlug("m4briefws"),
      description: undefined,
    });
    fixture.trackWorkspace(ws.id);
    await prisma.workspaceMembership.createMany({
      data: [
        { workspaceId: ws.id, userId: creator.actor.id, role: "member" },
        { workspaceId: ws.id, userId: member.actor.id, role: "member" },
      ],
    });
    const wish = await makeWish(creator, {
      workspaceSlug: ws.slug,
      visibility: "public",
      confirmPublicConsent: true,
    });
    await advanceToValidated(creator, wish.id);
    const created = await putBrief(creator.actor, wish.id, completeBrief());
    expect(created.status).toBe(200);
    const briefId = (await created.json()).brief.id as string;

    // Plain workspace member can read the Wish privately but never its Brief.
    const memberRead = await getBrief(member.actor, wish.id);
    expect(memberRead.status).toBe(403);
    expect((await memberRead.json()).error.code).toBe("WISH_ACTION_FORBIDDEN");
    expect(
      (await putBrief(member.actor, wish.id, completeBrief())).status,
    ).toBe(403);
    expect((await briefAction(member.actor, wish.id, "confirm")).status).toBe(
      403,
    );

    // Platform moderator governs public content but gets 403 on Brief management.
    expect((await getBrief(mod.actor, wish.id)).status).toBe(403);
    expect((await briefAction(mod.actor, wish.id, "publish")).status).toBe(403);

    // Workspace owner (manager) and creator member can manage.
    expect((await getBrief(wsOwner.actor, wish.id)).status).toBe(200);
    expect((await getBrief(creator.actor, wish.id)).status).toBe(200);

    // Unauthenticated -> 401.
    expect((await getBrief(null, wish.id)).status).toBe(401);
    expect((await listApplications(null, briefId)).status).toBe(401);
  });
});

describe("M4 public build opportunities (AT-014)", () => {
  it("only lists Briefs that are published+public+confirmed on a public build_ready Wish with consent", async () => {
    const owner = await fixture.identity("m4oppowner");
    const verifier = await fixture.identity("m4oppverifier");
    const baselineRes = await listOpportunities();
    const baselineTotal = (await baselineRes.json()).total as number;
    const baselineAutomationRes = await listOpportunities(
      "category=automation",
    );
    const baselineAutomation = (await baselineAutomationRes.json())
      .total as number;
    const baselineDataSyncRes = await listOpportunities("category=data_sync");
    const baselineDataSync = (await baselineDataSyncRes.json()).total as number;

    // A: validated, no Brief.
    const wishA = await makeWish(owner);
    await advanceToValidated(owner, wishA.id);

    // B: Brief created + confirmed but NOT published (draft/private).
    const wishB = await makeWish(owner, {
      title: `未发布草稿机会 ${randomUUID().slice(0, 6)}`,
    });
    await advanceToValidated(owner, wishB.id);
    const briefBRes = await putBrief(owner.actor, wishB.id, completeBrief());
    const briefB = (await briefBRes.json()).brief.id as string;
    expect((await briefAction(owner.actor, wishB.id, "confirm")).status).toBe(
      200,
    );

    // C: Brief published but Wish still brief_draft (not build_ready).
    const wishC = await makeWish(owner, {
      title: `未准入机会 ${randomUUID().slice(0, 6)}`,
    });
    await advanceToValidated(owner, wishC.id);
    const briefCRes = await putBrief(owner.actor, wishC.id, completeBrief());
    const briefC = (await briefCRes.json()).brief.id as string;
    await briefAction(owner.actor, wishC.id, "confirm");
    expect((await briefAction(owner.actor, wishC.id, "publish")).status).toBe(
      200,
    );

    // D: full opportunity (public, build_ready, published+public+confirmed Brief, consent).
    const { wish: wishD, briefId: briefD } = await makeBuildReadyOpportunity(
      owner,
      verifier,
      {
        title: `自动核对订单差异机会 ${randomUUID().slice(0, 6)}`,
        categoryKey: "automation",
      },
    );

    const list = await listOpportunities();
    expect(list.status).toBe(200);
    const listBody = await list.json();
    // Pre-existing published opportunities (e.g. curated content) may coexist.
    expect(listBody.total).toBe(baselineTotal + 1);
    const target = listBody.items.find(
      (item: { briefId: string }) => item.briefId === briefD,
    );
    expect(target).toBeDefined();
    expect(
      listBody.items.some(
        (item: { briefId: string }) => item.briefId === briefB,
      ),
    ).toBe(false);
    expect(
      listBody.items.some(
        (item: { briefId: string }) => item.briefId === briefC,
      ),
    ).toBe(false);
    expect(Object.keys(target).sort()).toEqual(OPPORTUNITY_SUMMARY_KEYS);
    expect(JSON.stringify(listBody)).not.toContain(owner.email);
    expect(JSON.stringify(listBody)).not.toContain(owner.actor.id);
    expect(JSON.stringify(listBody)).not.toContain("ownerUserId");

    // Draft/private C and B never appear even with search.
    for (const hiddenId of [briefB, briefC]) {
      const res = await getOpportunity(hiddenId);
      expect(res.status).toBe(404);
      expect((await res.json()).error.code).toBe("OPPORTUNITY_NOT_FOUND");
    }
    expect((await getOpportunity("not-a-uuid")).status).toBe(404);

    // Detail has exactly the 18 public keys with full Brief content + live evidence summary.
    const detailRes = await getOpportunity(briefD);
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()).opportunity;
    expect(Object.keys(detail).sort()).toEqual(OPPORTUNITY_DETAIL_KEYS);
    expect(detail).toMatchObject({
      briefId: briefD,
      wishPublicRef: wishD.publicRef,
      wishSlug: wishD.slug,
      title: "订单差异自动核对工具",
      version: 1,
    });
    expect(detail.acceptanceCriteria).toHaveLength(1);
    expect(detail.evidenceSummary.workflowDataCount).toBe(1);
    expect(detail.evidenceSummary.verifiedEvidenceCount).toBe(1);
    expect(JSON.stringify(detail)).not.toContain(owner.email);
    expect(JSON.stringify(detail)).not.toContain(owner.actor.id);
    expect(JSON.stringify(detail)).not.toContain("workspaceId");

    // Query/search + category filters.
    const qUnique = await listOpportunities(
      `q=${encodeURIComponent("订单差异自动核对")}`,
    );
    expect((await qUnique.json()).total).toBe(1);
    const qMiss = await listOpportunities(
      `q=${encodeURIComponent("完全不存在的关键词xyz")}`,
    );
    expect((await qMiss.json()).total).toBe(0);
    const catMatch = await listOpportunities("category=automation");
    expect((await catMatch.json()).total).toBe(baselineAutomation + 1);
    const catMiss = await listOpportunities("category=data_sync");
    expect((await catMiss.json()).total).toBe(baselineDataSync);
    // Invalid category -> 400 VALIDATION_ERROR.
    expect((await listOpportunities("category=BAD!")).status).toBe(400);

    // Archiving the build_ready Wish hides the opportunity and its detail.
    const archived = await transition(owner.actor, wishD.id, {
      toStatus: "archived",
      reason: "测试结束后归档",
    });
    expect(archived.status).toBe(200);
    expect((await (await listOpportunities()).json()).total).toBe(
      baselineTotal,
    );
    expect((await getOpportunity(briefD)).status).toBe(404);
  });
});

describe("M4 applications, decisions & BuildProject (AT-015)", () => {
  it("keeps pending applications inert, then accept atomically creates project/history and moves Wish to building; rejects stay reason-only", async () => {
    const owner = await fixture.identity("m4appowner");
    const verifier = await fixture.identity("m4appverifier");
    const builder1 = await fixture.identity("m4appfrank");
    const builder2 = await fixture.identity("m4appgrace");
    const builder3 = await fixture.identity("m4apphenry");
    const stranger = await fixture.identity("m4appstranger");
    const mod = await makeModerator("m4appmod");
    const prisma = getPrismaClient();
    const { wish, briefId } = await makeBuildReadyOpportunity(owner, verifier);

    const proposal =
      "我会先实现订单表导入与字段映射，再按订单号比对差异并导出结果，两周内交付可试用版本。";

    // Owner cannot apply to own Wish.
    const ownApply = await apply(owner.actor, briefId, { proposal });
    expect(ownApply.status).toBe(403);
    expect((await ownApply.json()).error.code).toBe("BUILD_ACTION_FORBIDDEN");

    // Validation: short proposal, injected status, unauthenticated.
    expect(
      (await apply(builder1.actor, briefId, { proposal: "太短" })).status,
    ).toBe(400);
    expect(
      (
        await apply(builder1.actor, briefId, {
          proposal,
          status: "accepted",
        })
      ).status,
    ).toBe(400);
    expect((await apply(null, briefId, { proposal })).status).toBe(401);
    // Non-existent / non-public brief -> 404 OPPORTUNITY_NOT_FOUND.
    expect(
      (await apply(builder1.actor, randomUUID(), { proposal })).status,
    ).toBe(404);
    expect(
      (await apply(builder1.actor, "not-a-uuid", { proposal })).status,
    ).toBe(404);

    // Frank applies -> 201 pending, no project, Wish unchanged.
    const apply1 = await apply(builder1.actor, briefId, {
      proposal,
      estimatedDuration: "2 周",
      portfolioUrls: ["https://example.com/frank"],
    });
    expect(apply1.status).toBe(201);
    const application1 = (await apply1.json()).application;
    expect(Object.keys(application1).sort()).toEqual(APPLICATION_KEYS);
    expect(application1).toMatchObject({
      briefId,
      status: "pending",
      estimatedDuration: "2 周",
      portfolioUrls: ["https://example.com/frank"],
      applicantDisplayName: builder1.actor.displayName,
      projectId: null,
      decisionReason: null,
      decidedAt: null,
    });
    expect(JSON.stringify(application1).includes(builder1.actor.id)).toBe(
      false,
    );
    expect(JSON.stringify(application1).includes(builder1.email)).toBe(false);
    expect(await prisma.buildProject.count({ where: { briefId } })).toBe(0);
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("build_ready");
    expect(
      await prisma.auditLog.count({
        where: {
          action: "build_application.submitted",
          entityId: application1.id,
        },
      }),
    ).toBe(1);

    // Duplicate application by same user -> 409 APPLICATION_DUPLICATE.
    const dup = await apply(builder1.actor, briefId, { proposal });
    expect(dup.status).toBe(409);
    expect((await dup.json()).error.code).toBe("APPLICATION_DUPLICATE");

    // Manager sees the application list (12 keys, display name only).
    const listRes = await listApplications(owner.actor, briefId);
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.items).toHaveLength(1);
    expect(Object.keys(listBody.items[0]).sort()).toEqual(APPLICATION_KEYS);
    expect(listBody.items[0].applicantDisplayName).toBe(
      builder1.actor.displayName,
    );

    // Non-managers cannot review applications.
    expect((await listApplications(builder1.actor, briefId)).status).toBe(404);
    expect((await listApplications(mod.actor, briefId)).status).toBe(403);

    // Owner accepts: same transaction updates the application, creates the project,
    // writes the first project status history row and moves the Wish to building.
    const accept1 = await decide(owner.actor, briefId, application1.id, {
      decision: "accept",
    });
    expect(accept1.status).toBe(200);
    const accept1Body = await accept1.json();
    expect(Object.keys(accept1Body.application).sort()).toEqual(
      APPLICATION_KEYS,
    );
    expect(Object.keys(accept1Body.project).sort()).toEqual(PROJECT_KEYS);
    expect(accept1Body.application).toMatchObject({
      id: application1.id,
      status: "accepted",
      decisionReason: null,
      projectId: accept1Body.project.id,
    });
    expect(accept1Body.project).toMatchObject({
      briefId,
      applicationId: application1.id,
      title: "订单差异自动核对工具",
      status: "in_progress",
      builderUserId: builder1.actor.id,
      builderDisplayName: builder1.actor.displayName,
      wishPublicRef: wish.publicRef,
    });
    expect(accept1Body.application.decidedAt).not.toBeNull();
    // Unrelated users cannot decide (Wish invisible to them -> 404).
    expect(
      (
        await decide(stranger.actor, briefId, application1.id, {
          decision: "accept",
        })
      ).status,
    ).toBe(404);

    const project1 = await prisma.buildProject.findFirstOrThrow({
      where: { briefId },
    });
    expect(project1.id).toBe(accept1Body.project.id);
    expect(project1.status).toBe("in_progress");
    expect(project1.builderUserId).toBe(builder1.actor.id);
    expect(project1.applicationId).toBe(application1.id);

    // The accepted application is now non-pending; accepting again is 409.
    const repeat = await decide(owner.actor, briefId, application1.id, {
      decision: "accept",
    });
    expect(repeat.status).toBe(409);
    expect((await repeat.json()).error.code).toBe("APPLICATION_NOT_PENDING");

    // Exactly one project, one project status history row and one build_ready->building history.
    expect(await prisma.buildProject.count({ where: { briefId } })).toBe(1);
    const projectHistory = await prisma.buildProjectStatusHistory.findMany({
      where: { buildProjectId: project1.id },
    });
    expect(projectHistory).toHaveLength(1);
    expect(projectHistory[0]).toMatchObject({
      fromStatus: null,
      toStatus: "in_progress",
      actorUserId: owner.actor.id,
    });
    const buildingHistory = await prisma.wishStatusHistory.findMany({
      where: { wishId: wish.id, toStatus: "building" },
    });
    expect(buildingHistory).toHaveLength(1);
    expect(buildingHistory[0]).toMatchObject({
      fromStatus: "build_ready",
      toStatus: "building",
      actorUserId: owner.actor.id,
      exceptionApproved: false,
    });
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("building");
    const transitionAudit = await prisma.auditLog.findFirst({
      where: {
        action: "wish.transitioned",
        entityId: wish.id,
        changeSummary: { path: ["trigger"], equals: "application_accepted" },
      },
    });
    expect(transitionAudit).toBeTruthy();
    expect(transitionAudit?.changeSummary).toMatchObject({
      fromStatus: "build_ready",
      toStatus: "building",
      trigger: "application_accepted",
    });
    expect(
      await prisma.auditLog.count({
        where: { action: "build_project.created", entityId: project1.id },
      }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: {
          action: "build_application.decided",
          entityId: application1.id,
        },
      }),
    ).toBe(1);

    // A second builder can still apply while Wish is building and be accepted (multiple projects).
    const apply2 = await apply(builder2.actor, briefId, {
      proposal: `第二个独立实现方案：${proposal}`,
    });
    expect(apply2.status).toBe(201);
    const application2 = (await apply2.json()).application;
    const accept2 = await decide(owner.actor, briefId, application2.id, {
      decision: "accept",
    });
    expect(accept2.status).toBe(200);
    const accept2Body = await accept2.json();
    expect(accept2Body.project.id).not.toBe(project1.id);
    expect(accept2Body.application.projectId).toBe(accept2Body.project.id);
    expect(await prisma.buildProject.count({ where: { briefId } })).toBe(2);
    // Second accept does not write another Wish transition.
    expect(
      await prisma.wishStatusHistory.count({
        where: { wishId: wish.id, toStatus: "building" },
      }),
    ).toBe(1);

    // Reject flow: reason required; rejection creates no project.
    const apply3 = await apply(builder3.actor, briefId, {
      proposal: `第三个申请方案：${proposal}`,
    });
    expect(apply3.status).toBe(201);
    const application3 = (await apply3.json()).application;
    const rejectNoReason = await decide(owner.actor, briefId, application3.id, {
      decision: "reject",
    });
    expect(rejectNoReason.status).toBe(400);
    expect(
      (await rejectNoReason.json()).error.details.fields.reason,
    ).toBeTruthy();
    const rejectShort = await decide(owner.actor, briefId, application3.id, {
      decision: "reject",
      reason: "x",
    });
    expect(rejectShort.status).toBe(400);
    const rejectOk = await decide(owner.actor, briefId, application3.id, {
      decision: "reject",
      reason: "方案范围与 Brief 的非目标冲突",
    });
    expect(rejectOk.status).toBe(200);
    const rejected = (await rejectOk.json()).application;
    expect(rejected).toMatchObject({
      status: "rejected",
      decisionReason: "方案范围与 Brief 的非目标冲突",
      projectId: null,
    });
    expect(rejected.decidedAt).not.toBeNull();
    expect(await prisma.buildProject.count({ where: { briefId } })).toBe(2);
    expect(
      await prisma.auditLog.count({
        where: {
          action: "build_application.decided",
          entityId: application3.id,
        },
      }),
    ).toBe(1);

    // Build project reads: builder sees own list/detail; Wish manager sees detail;
    // unrelated users and moderators get 404; unauthenticated 401.
    const frankProjects = await listProjects(builder1.actor);
    expect(frankProjects.status).toBe(200);
    const frankList = (await frankProjects.json()).items;
    expect(frankList).toHaveLength(1);
    expect(Object.keys(frankList[0]).sort()).toEqual(PROJECT_KEYS);
    expect(frankList[0]).toMatchObject({
      id: project1.id,
      briefId,
      applicationId: application1.id,
      title: "订单差异自动核对工具",
      status: "in_progress",
      builderUserId: builder1.actor.id,
      wishPublicRef: wish.publicRef,
    });
    expect((await listProjects(null)).status).toBe(401);

    expect((await getProject(builder1.actor, project1.id)).status).toBe(200);
    expect((await getProject(owner.actor, project1.id)).status).toBe(200);
    expect((await getProject(builder2.actor, project1.id)).status).toBe(404);
    expect((await getProject(mod.actor, project1.id)).status).toBe(404);
    expect((await getProject(stranger.actor, project1.id)).status).toBe(404);
    expect((await getProject(builder1.actor, "not-a-uuid")).status).toBe(404);

    // Brief is locked once the Wish is building.
    const lockedEdit = await putBrief(owner.actor, wish.id, completeBrief());
    expect(lockedEdit.status).toBe(409);
    expect((await lockedEdit.json()).error.code).toBe("BRIEF_STATE_CONFLICT");
    expect((await briefAction(owner.actor, wish.id, "unpublish")).status).toBe(
      409,
    );
  });
});

describe("M4 readiness m4-v1 & build_ready exceptions (AT-009/AT-010)", () => {
  it("allows build_ready from brief_draft only when m4-v1 passes and records real exceptions for waivable gaps", async () => {
    const owner = await fixture.identity("m4rdyowner");
    const verifier = await fixture.identity("m4rdyverifier");
    const mod = await makeModerator("m4rdymod");
    const prisma = getPrismaClient();

    // 1) Full readiness -> build_ready without exception; policyVersion m4-v1 in audit.
    const { wish: readyWish } = await makeBuildReadyOpportunity(
      owner,
      verifier,
    );
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: readyWish.id } }))
        .status,
    ).toBe("build_ready");
    const readyHistory = await prisma.wishStatusHistory.findFirstOrThrow({
      where: { wishId: readyWish.id, toStatus: "build_ready" },
    });
    expect(readyHistory.exceptionApproved).toBe(false);
    const readyAudit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "wish.transitioned", entityId: readyWish.id },
      orderBy: { createdAt: "desc" },
    });
    expect(readyAudit.changeSummary).toMatchObject({
      fromStatus: "brief_draft",
      toStatus: "build_ready",
      exceptionApproved: false,
      policyVersion: "m4-v1",
    });

    // 2) Missing waivable evidence only: owner cannot self-approve; moderator exception succeeds.
    const wishGap = await makeWish(owner);
    await advanceToValidated(owner, wishGap.id);
    const gapDraft = await putBrief(owner.actor, wishGap.id, completeBrief());
    const gapBriefId = (await gapDraft.json()).brief.id as string;
    await briefAction(owner.actor, wishGap.id, "confirm");
    expect((await briefAction(owner.actor, wishGap.id, "publish")).status).toBe(
      200,
    );

    const ownerNoException = await transition(owner.actor, wishGap.id, {
      toStatus: "build_ready",
    });
    expect(ownerNoException.status).toBe(409);
    const noExcBody = await ownerNoException.json();
    expect(noExcBody.error.code).toBe("BUILD_READINESS_BLOCKED");
    expect(noExcBody.error.details.policyVersion).toBe("m4-v1");
    expect(noExcBody.error.details.missingConditions).toEqual(
      expect.arrayContaining([
        "independent_evidence_insufficient",
        "high_quality_evidence_missing",
      ]),
    );
    expect(noExcBody.error.details.missingConditions).not.toContain(
      "mvp_scope_missing",
    );
    expect(noExcBody.error.details.missingConditions).not.toContain(
      "acceptance_criteria_missing",
    );
    expect(noExcBody.error.details.missingConditions).not.toContain(
      "brief_not_confirmed_public",
    );
    expect(noExcBody.error.details.waivableMissingConditions).toEqual(
      expect.arrayContaining([
        "independent_evidence_insufficient",
        "high_quality_evidence_missing",
      ]),
    );

    // Non-moderator exceptionApproved=true is always 403.
    const ownerExc = await transition(owner.actor, wishGap.id, {
      toStatus: "build_ready",
      exceptionApproved: true,
      reason: "负责人试图自行豁免证据",
    });
    expect(ownerExc.status).toBe(403);
    expect((await ownerExc.json()).error.code).toBe("WISH_ACTION_FORBIDDEN");

    // Moderator with reason waives waivable gaps -> build_ready + exceptionApproved=true.
    const modExc = await transition(
      mod.actor,
      wishGap.id,
      {
        toStatus: "build_ready",
        exceptionApproved: true,
        reason: "已有线下访谈记录，允许先行进入建造验证",
      },
      "req-m4-exc-ok",
    );
    expect(modExc.status, await modExc.clone().text()).toBe(200);
    const gapHistory = await prisma.wishStatusHistory.findFirstOrThrow({
      where: { wishId: wishGap.id, toStatus: "build_ready" },
    });
    expect(gapHistory).toMatchObject({
      fromStatus: "brief_draft",
      toStatus: "build_ready",
      exceptionApproved: true,
      actorUserId: mod.actor.id,
    });
    const gapAudit = await prisma.auditLog.findFirstOrThrow({
      where: {
        action: "wish.transitioned",
        entityId: wishGap.id,
        requestId: "req-m4-exc-ok",
      },
    });
    expect(gapAudit.changeSummary).toMatchObject({
      exceptionApproved: true,
      policyVersion: "m4-v1",
    });

    // 3) Hard precondition (Brief not published) cannot be waived even with moderator exception.
    const wishHard = await makeWish(owner);
    await advanceToValidated(owner, wishHard.id);
    await putBrief(owner.actor, wishHard.id, completeBrief());
    // Note: Brief created but NOT confirmed/published -> Wish is brief_draft.
    const hardBlocked = await transition(mod.actor, wishHard.id, {
      toStatus: "build_ready",
      exceptionApproved: true,
      reason: "试图豁免未发布 Brief 的硬前提",
    });
    expect(hardBlocked.status).toBe(409);
    const hardBody = await hardBlocked.json();
    expect(hardBody.error.code).toBe("BUILD_READINESS_BLOCKED");
    expect(hardBody.error.details.missingConditions).toContain(
      "brief_not_confirmed_public",
    );
    expect(hardBody.error.details.waivableMissingConditions).not.toContain(
      "brief_not_confirmed_public",
    );
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wishHard.id } }))
        .status,
    ).toBe("brief_draft");
    expect(
      await prisma.auditLog.count({
        where: {
          action: "wish.build_ready_exception_blocked",
          entityId: wishHard.id,
        },
      }),
    ).toBe(1);

    // 4) Skip-level guard: validated wish cannot jump directly to build_ready even if Brief exists.
    // Roll back brief_draft -> validated via /transition first.
    const rollback = await transition(owner.actor, wishHard.id, {
      toStatus: "validated",
    });
    expect(rollback.status).toBe(200);
    // Publishing is not possible from validated; the Brief remains draft/private,
    // so readiness is blocked by hard preconditions rather than graph order.
    const skipLevel = await transition(owner.actor, wishHard.id, {
      toStatus: "build_ready",
    });
    expect(skipLevel.status).toBe(409);
    expect((await skipLevel.json()).error.code).toBe("BUILD_READINESS_BLOCKED");
    void gapBriefId;
  });
});
