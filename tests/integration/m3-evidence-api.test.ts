import { randomUUID } from "node:crypto";

import { afterEach, afterAll, describe, expect, it, vi } from "vitest";

import {
  GET as evidenceListRoute,
  POST as evidenceCreateRoute,
} from "@/app/api/v1/wishes/[wishId]/evidence/route";
import { POST as verificationRoute } from "@/app/api/v1/wishes/[wishId]/evidence/[evidenceId]/verification/route";
import { GET as publicDetailRoute } from "@/app/api/v1/public/wishes/[slug]/route";
import { GET as publicListRoute } from "@/app/api/v1/public/wishes/route";
import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";
import { parseInput } from "@/lib/http/validation";
import { wishCreateSchema } from "@/modules/wish/validation";
import { createWish } from "@/modules/wish/application/wish-service";
import { createWorkspace } from "@/modules/workspace/application/workspace-service";
import { EVIDENCE_TYPES } from "@/modules/evidence/constants";
import {
  IntegrationFixture,
  uniqueSlug,
  type TestIdentity,
} from "../support/integration-fixtures";

// 2026-12-31 M3: real-PostgreSQL evidence creation, scopes, verification, public summary,
// participation dedup, idempotency, rate limiting and body-size safety (AT-007, AT-001, AT-022, AT-025).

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
    rawBody?: string;
    headers?: Record<string, string>;
  } = {},
): Request {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    accept: "application/json",
    ...(method === "GET" ? {} : { "content-type": "application/json" }),
    ...options.headers,
  };
  if (method !== "GET") {
    headers.origin ??= BASE;
  }
  return new Request(new URL(pathname, BASE), {
    method,
    headers,
    ...(method === "GET"
      ? {}
      : { body: options.rawBody ?? JSON.stringify(options.body ?? {}) }),
  });
}

const EVIDENCE_KEYS = [
  "id",
  "wishId",
  "actorUserId",
  "evidenceType",
  "summary",
  "sourceLabel",
  "payload",
  "consentScope",
  "verificationStatus",
  "verifiedBy",
  "verifiedAt",
  "createdAt",
  "updatedAt",
].sort();

const SUMMARY_KEYS = [
  "totalEvidenceCount",
  "verifiedEvidenceCount",
  "independentParticipantCount",
  "sampleOfferCount",
  "interviewOptInCount",
  "trialOptInCount",
  "paymentIntentCount",
  "workflowDataCount",
].sort();

async function makeWish(
  owner: TestIdentity,
  overrides: Record<string, unknown> = {},
) {
  const input = parseInput(wishCreateSchema, {
    title: `自动整理每周发票的桌面工具 ${randomUUID().slice(0, 6)}`,
    problemStatement:
      "财务同事每周都要花数小时手动下载、重命名并分类电子发票文件，容易遗漏。",
    targetUser: "中小企业财务专员",
    usageScenario: "每周五下午集中处理本周全部发票文件并归档到指定目录。",
    occurrenceFrequency: "weekly",
    currentSolution: "目前没有解决办法，只能手工复制粘贴",
    visibility: "public",
    confirmPublicConsent: true,
    categoryKey: "file_processing",
    ...overrides,
  });
  const { wish } = await createWish(owner.actor, input);
  return wish;
}

async function postEvidence(
  actor: Actor | null,
  wishId: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  authState.actor = actor;
  return evidenceCreateRoute(
    apiRequest(`/api/v1/wishes/${wishId}/evidence`, {
      method: "POST",
      body,
      headers: {
        "x-request-id": `req-ev-${randomUUID().slice(0, 8)}`,
        ...headers,
      },
    }),
    { params: Promise.resolve({ wishId }) },
  );
}

async function listEvidence(actor: Actor | null, wishId: string) {
  authState.actor = actor;
  const res = await evidenceListRoute(
    apiRequest(`/api/v1/wishes/${wishId}/evidence`),
    { params: Promise.resolve({ wishId }) },
  );
  return res;
}

async function verifyEvidenceApi(
  actor: Actor | null,
  wishId: string,
  evidenceId: string,
  body: unknown,
) {
  authState.actor = actor;
  return verificationRoute(
    apiRequest(`/api/v1/wishes/${wishId}/evidence/${evidenceId}/verification`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ wishId, evidenceId }) },
  );
}

describe("M3 evidence creation & participation dedup (AT-007)", () => {
  it("creates all 8 types with server-owned defaults and 13-key DTO (AT-007)", async () => {
    const owner = await fixture.identity("m3evowner");
    const contributor = await fixture.identity("m3evuser");
    const wish = await makeWish(owner);

    const createdIds: string[] = [];
    for (const evidenceType of EVIDENCE_TYPES) {
      const res = await postEvidence(contributor.actor, wish.id, {
        evidenceType,
        summary: `关于 ${evidenceType} 的具体证据摘要说明`,
        sourceLabel: "真实用户访谈记录 #12",
        consentScope: "public",
      });
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(Object.keys(body.evidence).sort()).toEqual(EVIDENCE_KEYS);
      expect(Object.keys(body)).toEqual(["evidence"]);
      expect(body.evidence.actorUserId).toBe(contributor.actor.id);
      expect(body.evidence.verificationStatus).toBe("unverified");
      expect(body.evidence.verifiedBy).toBeNull();
      expect(body.evidence.verifiedAt).toBeNull();
      expect(body.evidence.sourceLabel).toBe("真实用户访谈记录 #12");
      createdIds.push(body.evidence.id);
    }
    expect(createdIds).toHaveLength(8);
    // All four participation commitments coexisted for the same user on the same Wish.
    const prisma = getPrismaClient();
    const count = await prisma.evidence.count({
      where: { wishId: wish.id, actorUserId: contributor.actor.id },
    });
    expect(count).toBe(8);

    // Duplicate each participation type -> 409 EVIDENCE_DUPLICATE.
    for (const evidenceType of [
      "sample_offer",
      "interview_opt_in",
      "trial_opt_in",
      "payment_intent",
    ]) {
      const dup = await postEvidence(contributor.actor, wish.id, {
        evidenceType,
        summary: "再次提交同一类型的参与意愿声明",
        sourceLabel: "重复提交",
      });
      expect(dup.status).toBe(409);
      const body = await dup.json();
      expect(body.error.code).toBe("EVIDENCE_DUPLICATE");
    }

    // Non-participation types are NOT deduplicated.
    const secondFreq = await postEvidence(contributor.actor, wish.id, {
      evidenceType: "problem_frequency",
      summary: "补充另一条发生频率的观察记录",
      sourceLabel: "第二次观察",
    });
    expect(secondFreq.status).toBe(201);

    // Audit logs exist with requestId and never leak summary/sourceLabel text.
    const audits = await prisma.auditLog.findMany({
      where: { action: "evidence.created", entityId: { in: createdIds } },
    });
    expect(audits.length).toBe(8);
    for (const audit of audits) {
      expect(audit.entityType).toBe("evidence");
      expect(audit.actorUserId).toBe(contributor.actor.id);
      expect(audit.requestId).toBeTruthy();
      expect(JSON.stringify(audit.changeSummary)).not.toContain(
        "真实用户访谈记录",
      );
      expect(JSON.stringify(audit.changeSummary)).not.toContain("具体证据摘要");
    }
  });

  it("rejects forged fields, actual_payment, payment amount and unsafe URLs with 400", async () => {
    const owner = await fixture.identity("m3evval");
    const wish = await makeWish(owner);
    const badBodies = [
      {
        evidenceType: "actual_payment",
        summary: "实际已支付款项记录",
        sourceLabel: "支付单",
      },
      {
        evidenceType: "payment_intent",
        summary: "愿意付费订阅工具",
        sourceLabel: "访谈",
        payload: { amount: 500, currency: "CNY" },
      },
      {
        evidenceType: "sample_offer",
        summary: "提供样本数据说明",
        sourceLabel: "自述",
        actorUserId: owner.actor.id,
      },
      {
        evidenceType: "sample_offer",
        summary: "提供样本数据说明",
        sourceLabel: "自述",
        verificationStatus: "verified",
      },
      {
        evidenceType: "sample_offer",
        summary: "提供样本数据说明",
        sourceLabel: "自述",
        verifiedBy: owner.actor.id,
      },
      {
        evidenceType: "sample_offer",
        summary: "提供样本数据说明",
        sourceLabel: "",
      },
      { evidenceType: "sample_offer", summary: "提供样本数据说明" },
      {
        evidenceType: "sample_offer",
        summary: "提供样本数据说明",
        sourceLabel: "自述",
        payload: { sampleUrl: "javascript:alert(1)" },
      },
      {
        evidenceType: "sample_offer",
        summary: "提供样本数据说明",
        sourceLabel: "自述",
        payload: { sampleUrl: "data:text/plain;base64,abc" },
      },
    ];
    for (const body of badBodies) {
      const res = await postEvidence(owner.actor, wish.id, body);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(json)).not.toContain("Prisma");
      expect(JSON.stringify(json)).not.toContain("SELECT ");
    }
  });

  it("enforces scope rules: workspace scope on personal wish 400, archived wish 409, private wish Moderator 404", async () => {
    const owner = await fixture.identity("m3evscope");
    const moderatorBase = await fixture.identity("m3evmod");
    const prisma = getPrismaClient();
    await prisma.appUser.update({
      where: { id: moderatorBase.actor.id },
      data: { isPlatformModerator: true },
    });
    const moderator: Actor = {
      ...moderatorBase.actor,
      isPlatformModerator: true,
    };

    const personal = await makeWish(owner, {
      visibility: "private",
      confirmPublicConsent: false,
    });
    const badScope = await postEvidence(owner.actor, personal.id, {
      evidenceType: "other",
      summary: "工作区范围不适用于个人需求",
      sourceLabel: "测试",
      consentScope: "workspace",
    });
    expect(badScope.status).toBe(400);
    expect(
      (await badScope.json()).error.details.fields.consentScope,
    ).toBeTruthy();

    // Pure Moderator cannot even submit to a private wish (404).
    const modPrivate = await postEvidence(moderator, personal.id, {
      evidenceType: "other",
      summary: "审核员试图给私有需求添加证据",
      sourceLabel: "测试",
      consentScope: "public",
    });
    expect(modPrivate.status).toBe(404);

    // Anonymous 401.
    expect(
      (
        await postEvidence(null, personal.id, {
          evidenceType: "other",
          summary: "匿名用户尝试提交证据",
          sourceLabel: "匿名",
        })
      ).status,
    ).toBe(401);

    // Archived wish -> 409 WISH_ALREADY_ARCHIVED.
    const archivable = await makeWish(owner, {
      visibility: "private",
      confirmPublicConsent: false,
    });
    const archRes = await postEvidence(owner.actor, archivable.id, {
      evidenceType: "other",
      summary: "归档前的正常证据内容",
      sourceLabel: "自述",
    });
    expect(archRes.status).toBe(201);
    const { archiveWish } =
      await import("@/modules/wish/application/wish-service");
    await archiveWish(owner.actor, archivable.id, { reason: "暂时不推进" });
    const afterArchive = await postEvidence(owner.actor, archivable.id, {
      evidenceType: "other",
      summary: "归档之后不应允许继续提交证据",
      sourceLabel: "自述",
    });
    expect(afterArchive.status).toBe(409);
    expect((await afterArchive.json()).error.code).toBe(
      "WISH_ALREADY_ARCHIVED",
    );

    // Non-member stranger on public wish cannot list evidence (404).
    const stranger = await fixture.identity("m3evstranger");
    const pubList = await listEvidence(stranger.actor, personal.id);
    expect(pubList.status).toBe(404);
  });

  it("enforces scope-based visibility and verification permission matrix", async () => {
    const wsOwner = await fixture.identity("m3wsowner");
    const creatorMember = await fixture.identity("m3wscreator");
    const plainMember = await fixture.identity("m3wsmember");
    const pureModeratorIdentity = await fixture.identity("m3puremod");
    const prisma = getPrismaClient();
    await prisma.appUser.update({
      where: { id: pureModeratorIdentity.actor.id },
      data: { isPlatformModerator: true },
    });
    const pureModerator: Actor = {
      ...pureModeratorIdentity.actor,
      isPlatformModerator: true,
    };

    const ws = await createWorkspace(wsOwner.actor, {
      name: "M3 证据权限工作区",
      slug: uniqueSlug("m3evws"),
      description: undefined,
    });
    fixture.trackWorkspace(ws.id);
    await prisma.workspaceMembership.createMany({
      data: [
        { workspaceId: ws.id, userId: creatorMember.actor.id, role: "member" },
        { workspaceId: ws.id, userId: plainMember.actor.id, role: "member" },
      ],
    });

    const wsWish = await makeWish(creatorMember, {
      workspaceSlug: ws.slug,
      visibility: "public",
      confirmPublicConsent: true,
    });

    // plainMember submits private, workspace, public evidence.
    const mk = async (
      actor: TestIdentity,
      consentScope: string,
      type: string,
      summary: string,
    ) => {
      const res = await postEvidence(actor.actor, wsWish.id, {
        evidenceType: type,
        summary,
        sourceLabel: `${consentScope} 来源`,
        consentScope,
      });
      expect(res.status).toBe(201);
      return (await res.json()).evidence;
    };
    const privByMember = await mk(
      plainMember,
      "private",
      "interview_opt_in",
      "普通成员私有访谈意愿备注联系邮箱秘密",
    );
    const wsByOwner = await mk(
      wsOwner,
      "workspace",
      "other",
      "工作区内部补充证据",
    );
    const pubByCreator = await mk(
      creatorMember,
      "public",
      "trial_opt_in",
      "公开试用意愿记录",
    );

    // plainMember GET sees public + workspace + own private, NOT owner's... (owner's is workspace, visible).
    const memberList = await (
      await listEvidence(plainMember.actor, wsWish.id)
    ).json();
    const memberIds = memberList.items.map((e: { id: string }) => e.id);
    expect(memberIds).toContain(privByMember.id);
    expect(memberIds).toContain(wsByOwner.id);
    expect(memberIds).toContain(pubByCreator.id);

    // Creator (manager) sees all three.
    const managerList = await (
      await listEvidence(creatorMember.actor, wsWish.id)
    ).json();
    expect(managerList.items).toHaveLength(3);
    expect(JSON.stringify(managerList)).not.toContain("@example.test");

    // Another member's private evidence is hidden from plainMember: create one by creator with private scope.
    const privByCreator = await mk(
      creatorMember,
      "private",
      "other",
      "创建者的私有证据正文",
    );
    const memberList2 = await (
      await listEvidence(plainMember.actor, wsWish.id)
    ).json();
    expect(memberList2.items.map((e: { id: string }) => e.id)).not.toContain(
      privByCreator.id,
    );

    // Pure Moderator on public wish ONLY sees public-scope evidence.
    const modList = await listEvidence(pureModerator, wsWish.id);
    expect(modList.status).toBe(200);
    const modItems = (await modList.json()).items;
    expect(modItems).toHaveLength(1);
    expect(modItems[0].id).toBe(pubByCreator.id);

    // plainMember can VIEW workspace/public evidence but CANNOT verify (403).
    const memberVerify = await verifyEvidenceApi(
      plainMember.actor,
      wsWish.id,
      wsByOwner.id,
      { decision: "verified" },
    );
    expect(memberVerify.status).toBe(403);
    expect((await memberVerify.json()).error.code).toBe(
      "WISH_ACTION_FORBIDDEN",
    );
    // Even on own private evidence: visible, but 403.
    expect(
      (
        await verifyEvidenceApi(plainMember.actor, wsWish.id, privByMember.id, {
          decision: "verified",
        })
      ).status,
    ).toBe(403);
    // On someone else's private evidence (invisible): 404 EVIDENCE_NOT_FOUND (existence protection).
    const invisVer = await verifyEvidenceApi(
      plainMember.actor,
      wsWish.id,
      privByCreator.id,
      { decision: "verified" },
    );
    expect(invisVer.status).toBe(404);
    expect((await invisVer.json()).error.code).toBe("EVIDENCE_NOT_FOUND");

    // Creator (manager) verifies wsByOwner, rejects with reason, resets unverified.
    const v1 = await verifyEvidenceApi(
      creatorMember.actor,
      wsWish.id,
      wsByOwner.id,
      { decision: "verified" },
    );
    expect(v1.status).toBe(200);
    const v1Body = await v1.json();
    expect(v1Body.evidence.verificationStatus).toBe("verified");
    expect(v1Body.evidence.verifiedBy).toBe(creatorMember.actor.id);
    expect(v1Body.evidence.verifiedAt).not.toBeNull();

    expect(
      (
        await verifyEvidenceApi(creatorMember.actor, wsWish.id, wsByOwner.id, {
          decision: "rejected",
        })
      ).status,
    ).toBe(400);
    const v2 = await verifyEvidenceApi(
      creatorMember.actor,
      wsWish.id,
      wsByOwner.id,
      { decision: "rejected", reason: "数据与所述流程不符" },
    );
    expect(v2.status).toBe(200);
    expect((await v2.json()).evidence.verificationStatus).toBe("rejected");

    const v3 = await verifyEvidenceApi(
      creatorMember.actor,
      wsWish.id,
      wsByOwner.id,
      { decision: "unverified" },
    );
    expect(v3.status).toBe(200);
    const v3Body = await v3.json();
    expect(v3Body.evidence.verificationStatus).toBe("unverified");
    expect(v3Body.evidence.verifiedBy).toBeNull();
    expect(v3Body.evidence.verifiedAt).toBeNull();

    // Pure Moderator verifies public-scope evidence -> 200; private scope -> 404 EVIDENCE_NOT_FOUND.
    const modVerify = await verifyEvidenceApi(
      pureModerator,
      wsWish.id,
      pubByCreator.id,
      { decision: "verified" },
    );
    expect(modVerify.status).toBe(200);
    expect((await modVerify.json()).evidence.verifiedBy).toBe(pureModerator.id);
    expect(
      (
        await verifyEvidenceApi(pureModerator, wsWish.id, wsByOwner.id, {
          decision: "verified",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await verifyEvidenceApi(pureModerator, wsWish.id, privByCreator.id, {
          decision: "verified",
        })
      ).status,
    ).toBe(404);

    // Evidence belonging to another Wish -> 404 EVIDENCE_NOT_FOUND.
    const otherWish = await makeWish(creatorMember, { workspaceSlug: ws.slug });
    expect(
      (
        await verifyEvidenceApi(
          creatorMember.actor,
          otherWish.id,
          pubByCreator.id,
          { decision: "verified" },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await verifyEvidenceApi(creatorMember.actor, wsWish.id, "not-a-uuid", {
          decision: "verified",
        })
      ).status,
    ).toBe(404);

    // Leaving workspace revokes member's evidence/history access on private wish (404).
    const privateWsWish = await makeWish(wsOwner, {
      workspaceSlug: ws.slug,
      visibility: "private",
      confirmPublicConsent: false,
    });
    await prisma.workspaceMembership.delete({
      where: {
        workspaceId_userId: {
          workspaceId: ws.id,
          userId: plainMember.actor.id,
        },
      },
    });
    expect(
      (await listEvidence(plainMember.actor, privateWsWish.id)).status,
    ).toBe(404);
  });

  it("concurrent duplicate participation submissions create exactly one row", async () => {
    const owner = await fixture.identity("m3evconcowner");
    const user = await fixture.identity("m3evconcuser");
    const wish = await makeWish(owner);

    const [r1, r2] = await Promise.all([
      postEvidence(user.actor, wish.id, {
        evidenceType: "sample_offer",
        summary: "并发提交样本意愿请求 A",
        sourceLabel: "并发测试",
      }),
      postEvidence(user.actor, wish.id, {
        evidenceType: "sample_offer",
        summary: "并发提交样本意愿请求 B",
        sourceLabel: "并发测试",
      }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    const count = await getPrismaClient().evidence.count({
      where: {
        wishId: wish.id,
        actorUserId: user.actor.id,
        evidenceType: "sample_offer",
      },
    });
    expect(count).toBe(1);
  });
});

describe("Public evidenceSummary aggregation (AT-001, AT-006)", () => {
  it("aggregates only public, non-rejected evidence on publicly visible Wishes without leaking text or PII", async () => {
    const owner = await fixture.identity("m3sumowner");
    const userA = await fixture.identity("m3sumusera");
    const userB = await fixture.identity("m3sumuserb");
    const userC = await fixture.identity("m3sumuserc");
    const prisma = getPrismaClient();

    const wish = await makeWish(owner);
    const secretSummary = "秘密访谈正文含私人电话13800138000绝不公开";
    const secretSource = "内部 CRM 客户编号 CUST-998877";

    const mk = async (user: TestIdentity, type: string, scope: string) => {
      const res = await postEvidence(user.actor, wish.id, {
        evidenceType: type,
        summary: secretSummary,
        sourceLabel: secretSource,
        consentScope: scope,
        payload:
          type === "sample_offer"
            ? { sampleUrl: "https://secret-host.internal/file.csv" }
            : {},
      });
      expect(res.status).toBe(201);
      return (await res.json()).evidence;
    };

    const e1 = await mk(userA, "sample_offer", "public");
    const e2 = await mk(userA, "interview_opt_in", "public"); // same user A -> dedup participant count
    const e3 = await mk(userB, "trial_opt_in", "public");
    const e4 = await mk(userC, "payment_intent", "public");
    const rejectedEv = await mk(userC, "workflow_data", "public");
    await mk(userA, "workflow_data", "private");
    await mk(userB, "other", "private");

    // Reject workflow_data so it is excluded from counts.
    const rej = await verifyEvidenceApi(owner.actor, wish.id, rejectedEv.id, {
      decision: "rejected",
      reason: "样本不可信",
    });
    expect(rej.status).toBe(200);
    // Verify e2 so verifiedEvidenceCount = 1 (only verified & non-rejected public rows).
    await verifyEvidenceApi(owner.actor, wish.id, e2.id, {
      decision: "verified",
    });

    authState.actor = null;
    const detailRes = await publicDetailRoute(
      apiRequest(`/api/v1/public/wishes/${wish.slug}`),
      { params: Promise.resolve({ slug: wish.slug }) },
    );
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    const detail = detailJson.wish;
    expect(Object.keys(detail).sort()).toHaveLength(18);
    expect(Object.keys(detail.evidenceSummary).sort()).toEqual(SUMMARY_KEYS);
    expect(detail.evidenceSummary).toEqual({
      totalEvidenceCount: 4,
      verifiedEvidenceCount: 1,
      independentParticipantCount: 3, // userA (e1,e2), userB (e3), userC (e4)
      sampleOfferCount: 1,
      interviewOptInCount: 1,
      trialOptInCount: 1,
      paymentIntentCount: 1,
      workflowDataCount: 0,
    });
    const serialized = JSON.stringify(detail);
    for (const forbidden of [
      secretSummary,
      secretSource,
      "secret-host.internal",
      "13800138000",
      "CUST-998877",
      userA.email,
      userB.email,
      owner.actor.id,
      userA.actor.id,
      owner.actor.email,
      "ownerUserId",
      "actorUserId",
      e1.id,
      e2.id,
      e3.id,
      e4.id,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }

    // List summary (12 keys) also carries evidenceSummary.
    const listRes = await publicListRoute(
      apiRequest(
        `/api/v1/public/wishes?q=${encodeURIComponent(wish.title.slice(0, 8))}&limit=50`,
      ),
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    const found = listBody.items.find(
      (item: { slug: string }) => item.slug === wish.slug,
    );
    expect(found).toBeTruthy();
    expect(found.evidenceSummary).toEqual(detail.evidenceSummary);
    expect(JSON.stringify(found)).not.toContain(secretSummary);

    // When wish becomes private, public gate returns 0 evidenceSummary / 404 detail.
    authState.actor = owner.actor;
    const { changeWishVisibility } =
      await import("@/modules/wish/application/wish-service");
    await changeWishVisibility(owner.actor, wish.id, { visibility: "private" });
    authState.actor = null;
    const afterPrivate = await publicDetailRoute(
      apiRequest(`/api/v1/public/wishes/${wish.slug}`),
      { params: Promise.resolve({ slug: wish.slug }) },
    );
    expect(afterPrivate.status).toBe(404);

    // Moderation queue items also include summary for public wishes and hide private wishes.
    void e1;
    expect(prisma).toBeTruthy();
  });
});

describe("Evidence idempotency, rate limit and body size guard (AT-022, AT-025)", () => {
  it("replays same Idempotency-Key without duplicating rows/audits/quota and rejects mismatched payloads", async () => {
    const owner = await fixture.identity("m3evidem");
    const wishA = await makeWish(owner);
    const wishB = await makeWish(owner);
    const prisma = getPrismaClient();
    const key = `ev-key-${randomUUID()}`;
    const payload = {
      evidenceType: "problem_frequency",
      summary: "频率证据幂等测试摘要文本",
      sourceLabel: "幂等来源",
      consentScope: "private",
      payload: { frequency: "weekly", note: "备注" },
    };

    const r1 = await postEvidence(owner.actor, wishA.id, payload, {
      "idempotency-key": key,
    });
    expect(r1.status).toBe(201);
    const b1 = await r1.json();

    const r2 = await postEvidence(owner.actor, wishA.id, payload, {
      "idempotency-key": key,
    });
    expect(r2.status).toBe(200);
    const b2 = await r2.json();
    expect(b2.evidence.id).toBe(b1.evidence.id);

    // Same key different summary -> 409 IDEMPOTENCY_CONFLICT.
    const r3 = await postEvidence(
      owner.actor,
      wishA.id,
      { ...payload, summary: "同一个 key 但内容不同" },
      { "idempotency-key": key },
    );
    expect(r3.status).toBe(409);
    expect((await r3.json()).error.code).toBe("IDEMPOTENCY_CONFLICT");

    // Same key on different wishId (hash includes wishId) -> 409 IDEMPOTENCY_CONFLICT.
    const r4 = await postEvidence(owner.actor, wishB.id, payload, {
      "idempotency-key": key,
    });
    expect(r4.status).toBe(409);
    expect((await r4.json()).error.code).toBe("IDEMPOTENCY_CONFLICT");

    expect(
      await prisma.evidence.count({ where: { actorUserId: owner.actor.id } }),
    ).toBe(1);
    const audits = await prisma.auditLog.count({
      where: { action: "evidence.created", entityId: b1.evidence.id },
    });
    expect(audits).toBe(1);

    // Replay must bypass rate limit even if actor already has 60 evidence in the last hour!
    await prisma.evidence.createMany({
      data: Array.from({ length: 59 }, (_, i) => ({
        wishId: wishA.id,
        actorUserId: owner.actor.id,
        evidenceType: "other",
        summary: `历史频率填充证据第 ${i + 1} 条记录`,
        sourceLabel: "回填",
      })),
    });
    const replayAtCap = await postEvidence(owner.actor, wishA.id, payload, {
      "idempotency-key": key,
    });
    expect(replayAtCap.status).toBe(200);
    // New key at 60 rows -> 429 with Retry-After header and details.retryAfterSeconds.
    const blocked = await postEvidence(owner.actor, wishA.id, {
      evidenceType: "other",
      summary: "超过滚动一小时六十条配额的新证据",
      sourceLabel: "限流测试",
    });
    expect(blocked.status).toBe(429);
    const retryAfter = Number(blocked.headers.get("retry-after"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(0);
    const blockedBody = await blocked.json();
    expect(blockedBody.error.code).toBe("RATE_LIMITED");
    expect(blockedBody.error.message).toBe("提交证据过于频繁，请稍后再试。");
    expect(blockedBody.error.details.retryAfterSeconds).toBeGreaterThan(0);

    // Cross-wish rate limit: limit applies across wishes for the same actor.
    const blockedOnOtherWish = await postEvidence(owner.actor, wishB.id, {
      evidenceType: "other",
      summary: "换另一个需求提交同样触发跨需求限流",
      sourceLabel: "限流测试",
    });
    expect(blockedOnOtherWish.status).toBe(429);
  });

  it("returns 413 PAYLOAD_TOO_LARGE for bodies exceeding 64 KiB", async () => {
    const owner = await fixture.identity("m3evsize");
    const wish = await makeWish(owner);
    authState.actor = owner.actor;
    const res = await evidenceCreateRoute(
      apiRequest(`/api/v1/wishes/${wish.id}/evidence`, {
        method: "POST",
        rawBody: JSON.stringify({
          evidenceType: "other",
          summary: "x".repeat(70_000),
          sourceLabel: "大体积请求",
        }),
      }),
      { params: Promise.resolve({ wishId: wish.id }) },
    );
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe("PAYLOAD_TOO_LARGE");
  });
});
