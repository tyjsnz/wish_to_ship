import { randomUUID } from "node:crypto";

import { afterEach, afterAll, describe, expect, it, vi } from "vitest";

import {
  GET as assessmentListRoute,
  POST as assessmentCreateRoute,
} from "@/app/api/v1/wishes/[wishId]/assessment/route";
import { POST as transitionRoute } from "@/app/api/v1/wishes/[wishId]/transition/route";
import { GET as readinessRoute } from "@/app/api/v1/wishes/[wishId]/readiness/route";
import { GET as privateDetailRoute } from "@/app/api/v1/wishes/[wishId]/route";
import { GET as publicDetailRoute } from "@/app/api/v1/public/wishes/[slug]/route";
import { GET as publicListRoute } from "@/app/api/v1/public/wishes/route";
import { POST as evidenceCreateRoute } from "@/app/api/v1/wishes/[wishId]/evidence/route";
import { POST as verificationRoute } from "@/app/api/v1/wishes/[wishId]/evidence/[evidenceId]/verification/route";
import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";
import { parseInput } from "@/lib/http/validation";
import { wishCreateSchema } from "@/modules/wish/validation";
import { createWish } from "@/modules/wish/application/wish-service";
import { createWorkspace } from "@/modules/workspace/application/workspace-service";
import { ASSESSMENT_DIMENSION_KEYS } from "@/modules/assessment/constants";
import {
  IntegrationFixture,
  uniqueSlug,
  type TestIdentity,
} from "../support/integration-fixtures";

// 2026-12-31 M3: real-PostgreSQL versioned five-dimension assessment, readiness evidence
// semantics and public visibility gate for validated wishes (AT-011, AT-009, AT-001, AT-022).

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
    method?: "GET" | "POST";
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

async function makeWish(
  owner: TestIdentity,
  overrides: Record<string, unknown> = {},
) {
  const input = parseInput(wishCreateSchema, {
    title: `车间设备点检异常提醒助手 ${randomUUID().slice(0, 6)}`,
    problemStatement:
      "一线班组长每天纸质点检设备后手工录入 Excel，漏检和迟报情况频繁发生。",
    targetUser: "制造车间班组长与设备主管",
    usageScenario: "早班与晚班交接时按路线完成设备点检并即时上报异常。",
    occurrenceFrequency: "daily",
    currentSolution: "目前没有解决办法，纸质表单加微信群拍照",
    visibility: "public",
    confirmPublicConsent: true,
    categoryKey: "reporting_analytics",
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

async function postEvidence(
  actor: Actor | null,
  wishId: string,
  body: unknown,
) {
  authState.actor = actor;
  const res = await evidenceCreateRoute(
    apiRequest(`/api/v1/wishes/${wishId}/evidence`, { method: "POST", body }),
    { params: Promise.resolve({ wishId }) },
  );
  expect(res.status).toBe(201);
  return (await res.json()).evidence as { id: string };
}

async function verifyEvidence(
  actor: Actor,
  wishId: string,
  evidenceId: string,
  decision: "verified" | "rejected" | "unverified",
  reason?: string,
) {
  authState.actor = actor;
  return verificationRoute(
    apiRequest(`/api/v1/wishes/${wishId}/evidence/${evidenceId}/verification`, {
      method: "POST",
      body: { decision, ...(reason ? { reason } : {}) },
    }),
    { params: Promise.resolve({ wishId, evidenceId }) },
  );
}

async function getReadinessJson(actor: Actor, wishId: string) {
  authState.actor = actor;
  const res = await readinessRoute(
    apiRequest(`/api/v1/wishes/${wishId}/readiness`),
    {
      params: Promise.resolve({ wishId }),
    },
  );
  expect(res.status).toBe(200);
  return (await res.json()).readiness;
}

async function postTransition(actor: Actor, wishId: string, body: unknown) {
  authState.actor = actor;
  return transitionRoute(
    apiRequest(`/api/v1/wishes/${wishId}/transition`, { method: "POST", body }),
    { params: Promise.resolve({ wishId }) },
  );
}

function dimension(
  rating: string,
  rationale: string,
  evidenceRefs: string[] = [],
) {
  return { rating, rationale, evidenceRefs };
}

function baseAssessmentBody(evidenceId?: string) {
  const refs = evidenceId ? [evidenceId] : [];
  const r = (withRef: string, withoutRef: string) =>
    evidenceId ? withRef : `证据不足：${withoutRef}`;
  return {
    problemStrength: dimension(
      "high",
      r("多名班组长反馈漏检频繁", "仅有初步访谈印象"),
      refs,
    ),
    evidenceQuality: dimension(
      "medium",
      r("包含部分现场记录", "仍需现场数据"),
      refs,
    ),
    solutionGap: dimension(
      "medium",
      r("现有通用表单工具不支持离线扫码且已有替代对比", "缺乏替代品对比访谈"),
      refs,
    ),
    mvpFeasibility: dimension(
      "medium",
      r("可用 H5 扫码加本地缓存实现最小闭环", "未验证车间离线网络环境"),
      refs,
    ),
    sustainability: dimension("unknown", "证据不足，付费模式尚待验证", []),
    recommendation: "continue_validation",
    overallRationale:
      "问题真实存在但高质量流程数据仍不足，建议继续收集现场点检数据。",
    paymentIntentNote: "",
  };
}

async function postAssessment(
  actor: Actor | null,
  wishId: string,
  body: unknown,
  requestId?: string,
) {
  authState.actor = actor;
  return assessmentCreateRoute(
    apiRequest(`/api/v1/wishes/${wishId}/assessment`, {
      method: "POST",
      body,
      headers: requestId ? { "x-request-id": requestId } : undefined,
    }),
    { params: Promise.resolve({ wishId }) },
  );
}

async function listAssessments(actor: Actor | null, wishId: string) {
  authState.actor = actor;
  return assessmentListRoute(
    apiRequest(`/api/v1/wishes/${wishId}/assessment`),
    {
      params: Promise.resolve({ wishId }),
    },
  );
}

const ASSESSMENT_KEYS = [
  "id",
  "wishId",
  "version",
  "problemStrength",
  "evidenceQuality",
  "solutionGap",
  "mvpFeasibility",
  "sustainability",
  "paymentIntentNote",
  "recommendation",
  "overallRationale",
  "assessedBy",
  "createdAt",
].sort();

describe("Versioned five-dimension assessment (AT-011)", () => {
  it("creates append-only versions, injects assessedBy server-side and never computes total scores", async () => {
    const owner = await fixture.identity("m3asmowner");
    const contributor = await fixture.identity("m3asmcontrib");
    const wish = await makeWish(owner);
    const prisma = getPrismaClient();

    const ev = await postEvidence(contributor.actor, wish.id, {
      evidenceType: "problem_frequency",
      summary: "班组长确认每周至少三次漏填点检表",
      sourceLabel: "一对一访谈",
      consentScope: "private",
      payload: { frequency: "weekly" },
    });

    const body1 = baseAssessmentBody(ev.id);
    body1.sustainability = dimension(
      "low",
      "证据不足，但受访者表示有预算意向",
      [ev.id],
    );
    // Duplicate refs are deduplicated by schema transform.
    body1.problemStrength.evidenceRefs = [ev.id, ev.id];
    const r1 = await postAssessment(owner.actor, wish.id, body1, "req-asm-v1");
    expect(r1.status).toBe(201);
    const a1 = (await r1.json()).assessment;
    expect(Object.keys(a1).sort()).toEqual(ASSESSMENT_KEYS);
    expect(a1.version).toBe(1);
    expect(a1.assessedBy).toBe(owner.actor.id);
    expect(a1.paymentIntentNote).toBeNull();
    expect(a1.problemStrength.evidenceRefs).toEqual([ev.id]);
    expect("score" in a1 && "totalScore" in a1).toBe(false);

    // Second version with different recommendation/rating — version 1 stays unchanged in DB.
    const body2 = {
      ...baseAssessmentBody(ev.id),
      recommendation: "ready_for_brief",
      overallRationale: "补充现场样本后认为问题强度高，建议准备 Brief 草案。",
      paymentIntentNote: "两家工厂愿意按车间付费试点（非实际付款）",
    };
    const r2 = await postAssessment(owner.actor, wish.id, body2);
    expect(r2.status).toBe(201);
    const a2 = (await r2.json()).assessment;
    expect(a2.version).toBe(2);

    const listRes = await listAssessments(owner.actor, wish.id);
    expect(listRes.status).toBe(200);
    const items = (await listRes.json()).items;
    expect(items.map((item: { version: number }) => item.version)).toEqual([
      2, 1,
    ]);
    expect(items[1].problemStrength.rationale).toBe(
      a1.problemStrength.rationale,
    );
    expect(items[1].overallRationale).toBe(body1.overallRationale);

    // Audit never contains rationale text.
    const audits = await prisma.auditLog.findMany({
      where: {
        action: "opportunity_assessment.created",
        entityType: "opportunity_assessment",
      },
    });
    expect(audits.length).toBe(2);
    for (const audit of audits) {
      expect(JSON.stringify(audit.changeSummary)).not.toContain(
        "多名班组长反馈",
      );
      expect(JSON.stringify(audit.changeSummary)).not.toContain(
        "准备 Brief 草案",
      );
      expect(audit.changeSummary).toMatchObject({
        ratings: expect.objectContaining({
          problemStrength: expect.any(String),
        }),
      });
    }
  });

  it("rejects forged fields, total scores, insufficient-evidence rationales without marker and foreign/invisible evidenceRefs", async () => {
    const owner = await fixture.identity("m3asmvalowner");
    const contributor = await fixture.identity("m3asmvaluser");
    const wishA = await makeWish(owner);
    const wishB = await makeWish(owner);
    const other = await fixture.identity("m3asmvalother");

    const evA = await postEvidence(contributor.actor, wishA.id, {
      evidenceType: "workflow_data",
      summary: "公开授权的流程耗时统计数据",
      sourceLabel: "公开数据",
      consentScope: "public",
    });
    const evB = await postEvidence(owner.actor, wishB.id, {
      evidenceType: "other",
      summary: "属于另一个需求的证据",
      sourceLabel: "另一需求",
      consentScope: "public",
    });
    // Private evidence of contributor on wishA — owner CAN see it (manager), but pure Moderator CANNOT.
    const evPrivate = await postEvidence(contributor.actor, wishA.id, {
      evidenceType: "other",
      summary: "贡献者私有备注不可给纯审核员看",
      sourceLabel: "私有来源",
      consentScope: "private",
    });

    for (const extra of [
      { assessedBy: contributor.actor.id },
      { version: 99 },
      { score: 88 },
      { totalScore: 90 },
      { problemStrength: { ...dimension("high", "理由充分"), weight: 0.3 } },
    ]) {
      const res = await postAssessment(owner.actor, wishA.id, {
        ...baseAssessmentBody(evA.id),
        ...extra,
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("VALIDATION_ERROR");
    }

    // Empty evidenceRefs without "证据不足" -> 400 details.fields["problemStrength.rationale"].
    const missingMarker = await postAssessment(owner.actor, wishA.id, {
      ...baseAssessmentBody(),
      problemStrength: dimension("high", "我觉得这个问题很强烈但没有引用证据"),
    });
    expect(missingMarker.status).toBe(400);
    const mmBody = await missingMarker.json();
    expect(
      mmBody.error.details.fields["problemStrength.rationale"],
    ).toBeTruthy();

    // Cross-wish evidence ref -> 400 details.fields["evidenceQuality.evidenceRefs"].
    const crossWishBody = baseAssessmentBody(evA.id);
    crossWishBody.evidenceQuality = dimension(
      "medium",
      "引用了别的需求的证据",
      [evB.id],
    );
    const crossRes = await postAssessment(owner.actor, wishA.id, crossWishBody);
    expect(crossRes.status).toBe(400);
    expect(
      (await crossRes.json()).error.details.fields[
        "evidenceQuality.evidenceRefs"
      ],
    ).toBeTruthy();

    // Pure Moderator referencing contributor's private-scope evidence on public wish -> 400 (not visible to Moderator).
    const mod = await makeModerator("m3asmvalmod");
    const modBody = baseAssessmentBody(evA.id);
    modBody.solutionGap = dimension("medium", "引用贡献者私有证据", [
      evPrivate.id,
    ]);
    const modRefRes = await postAssessment(mod.actor, wishA.id, modBody);
    expect(modRefRes.status).toBe(400);
    expect(
      (await modRefRes.json()).error.details.fields["solutionGap.evidenceRefs"],
    ).toBeTruthy();

    // Non-existent UUID ref -> 400.
    const ghost = baseAssessmentBody(randomUUID());
    expect((await postAssessment(owner.actor, wishA.id, ghost)).status).toBe(
      400,
    );

    // Nothing persisted from failed attempts.
    expect(
      await getPrismaClient().opportunityAssessment.count({
        where: { wishId: wishA.id },
      }),
    ).toBe(0);
    void other;
  });

  it("enforces assessment create/read permission matrix including concurrent version serialization", async () => {
    const wsOwner = await fixture.identity("m3asmwsowner");
    const plainMember = await fixture.identity("m3asmplain");
    const outsider = await fixture.identity("m3asmoutsider");
    const mod = await makeModerator("m3asmmod");
    const prisma = getPrismaClient();

    const ws = await createWorkspace(wsOwner.actor, {
      name: "评估权限工作区",
      slug: uniqueSlug("m3asmws"),
      description: undefined,
    });
    fixture.trackWorkspace(ws.id);
    await prisma.workspaceMembership.create({
      data: {
        workspaceId: ws.id,
        userId: plainMember.actor.id,
        role: "member",
      },
    });
    const pubWish = await makeWish(wsOwner, {
      workspaceSlug: ws.slug,
      visibility: "public",
      confirmPublicConsent: true,
    });
    const privWish = await makeWish(wsOwner, {
      workspaceSlug: ws.slug,
      visibility: "private",
      confirmPublicConsent: false,
    });

    // Plain workspace member can READ assessments on workspace wishes (private reader) but CANNOT create (403).
    expect(
      (
        await postAssessment(
          plainMember.actor,
          pubWish.id,
          baseAssessmentBody(),
        )
      ).status,
    ).toBe(403);
    expect((await listAssessments(plainMember.actor, pubWish.id)).status).toBe(
      200,
    );

    // Outsider non-reader gets 404 on both GET and POST (even on public wish).
    expect(
      (await postAssessment(outsider.actor, pubWish.id, baseAssessmentBody()))
        .status,
    ).toBe(404);
    expect((await listAssessments(outsider.actor, pubWish.id)).status).toBe(
      404,
    );
    expect(
      (await postAssessment(null, pubWish.id, baseAssessmentBody())).status,
    ).toBe(401);
    expect((await listAssessments(null, pubWish.id)).status).toBe(401);

    // Pure Moderator can create and read on public wish, gets 404 on private wish.
    expect(
      (await postAssessment(mod.actor, pubWish.id, baseAssessmentBody()))
        .status,
    ).toBe(201);
    expect((await listAssessments(mod.actor, pubWish.id)).status).toBe(200);
    expect(
      (await postAssessment(mod.actor, privWish.id, baseAssessmentBody()))
        .status,
    ).toBe(404);
    expect((await listAssessments(mod.actor, privWish.id)).status).toBe(404);

    // Concurrent creation by manager and Moderator produces unique sequential versions (lockWishRow).
    const [c1, c2] = await Promise.all([
      postAssessment(wsOwner.actor, pubWish.id, baseAssessmentBody()),
      postAssessment(mod.actor, pubWish.id, baseAssessmentBody()),
    ]);
    expect(c1.status).toBe(201);
    expect(c2.status).toBe(201);
    const versions = [
      (await c1.json()).assessment.version,
      (await c2.json()).assessment.version,
    ].sort();
    expect(versions).toEqual([2, 3]);
  });
});

describe("Readiness evidence semantics & public validated gate", () => {
  it("computes independent actors and high-quality workflow_data with either-or threshold", async () => {
    const owner = await fixture.identity("m3rdsemowner");
    const u1 = await fixture.identity("m3rdsemu1");
    const u2 = await fixture.identity("m3rdsemu2");
    const wish = await makeWish(owner);

    // Owner's own verified workflow_data does NOT count toward independent or high-quality.
    const ownEv = await postEvidence(owner.actor, wish.id, {
      evidenceType: "workflow_data",
      summary: "需求提出者自己整理的历史点检表格",
      sourceLabel: "自述数据",
      consentScope: "public",
    });
    await verifyEvidence(owner.actor, wish.id, ownEv.id, "verified");
    const rd0 = await getReadinessJson(owner.actor, wish.id);
    expect(rd0.missingConditions).toContain(
      "independent_evidence_insufficient",
    );
    expect(rd0.missingConditions).toContain("high_quality_evidence_missing");

    // Rejected non-owner evidence is also ignored.
    const rejEv = await postEvidence(u1.actor, wish.id, {
      evidenceType: "workflow_data",
      summary: "无法核实来源的导出截图",
      sourceLabel: "群聊转发",
      consentScope: "public",
    });
    await verifyEvidence(
      owner.actor,
      wish.id,
      rejEv.id,
      "rejected",
      "无法核实来源",
    );
    expect(
      (await getReadinessJson(owner.actor, wish.id)).missingConditions,
    ).toContain("independent_evidence_insufficient");

    // Two distinct non-owner actors with private-scope unverified evidence satisfy independent threshold
    // (ADR-0005 §6: readiness counts non-rejected evidence regardless of consentScope).
    await postEvidence(u1.actor, wish.id, {
      evidenceType: "problem_frequency",
      summary: "第一位一线用户反馈每天漏检",
      sourceLabel: "私聊访谈",
      consentScope: "private",
    });
    await postEvidence(u2.actor, wish.id, {
      evidenceType: "interview_opt_in",
      summary: "第二位设备主管愿意参加访谈",
      sourceLabel: "电话回访",
      consentScope: "private",
    });
    const rdIndep = await getReadinessJson(owner.actor, wish.id);
    expect(rdIndep.missingConditions).not.toContain(
      "independent_evidence_insufficient",
    );
    expect(rdIndep.missingConditions).not.toContain(
      "high_quality_evidence_missing",
    );
    expect(
      rdIndep.checks.find(
        (c: { code: string }) => c.code === "independent_evidence_insufficient",
      ).satisfied,
    ).toBe(true);
    expect(
      rdIndep.checks.find(
        (c: { code: string }) => c.code === "high_quality_evidence_missing",
      ).satisfied,
    ).toBe(false);
    // Those private-scope evidence rows are still NOT in public evidenceSummary (still 1 public non-rejected ownEv).
    authState.actor = null;
    const pubDetail = await (
      await publicDetailRoute(
        apiRequest(`/api/v1/public/wishes/${wish.slug}`),
        { params: Promise.resolve({ slug: wish.slug }) },
      )
    ).json();
    expect(pubDetail.wish.evidenceSummary.totalEvidenceCount).toBe(1);
    expect(
      pubDetail.wish.evidenceSummary.rejectedEvidenceCount,
    ).toBeUndefined();

    // Non-owner verified workflow_data alone satisfies high-quality threshold even without 2 independent actors.
    const wish2 = await makeWish(owner);
    const wfEv = await postEvidence(u1.actor, wish2.id, {
      evidenceType: "workflow_data",
      summary: "提供一周脱敏点检时长统计表",
      sourceLabel: "企业数据导出",
      consentScope: "private",
    });
    await verifyEvidence(owner.actor, wish2.id, wfEv.id, "verified");
    const rdHq = await getReadinessJson(owner.actor, wish2.id);
    expect(rdHq.missingConditions).not.toContain(
      "high_quality_evidence_missing",
    );
    expect(rdHq.missingConditions).not.toContain(
      "independent_evidence_insufficient",
    );
    expect(
      rdHq.checks.find(
        (c: { code: string }) => c.code === "independent_evidence_insufficient",
      ).satisfied,
    ).toBe(false);
    expect(
      rdHq.checks.find(
        (c: { code: string }) => c.code === "high_quality_evidence_missing",
      ).satisfied,
    ).toBe(true);

    // Verified sample_offer does NOT count as high-quality workflow_data.
    const wish3 = await makeWish(owner);
    const sampleEv = await postEvidence(u1.actor, wish3.id, {
      evidenceType: "sample_offer",
      summary: "愿意提供点检照片样本",
      sourceLabel: "访谈承诺",
    });
    await verifyEvidence(owner.actor, wish3.id, sampleEv.id, "verified");
    expect(
      (await getReadinessJson(owner.actor, wish3.id)).missingConditions,
    ).toContain("high_quality_evidence_missing");
  });

  it("transitions to validated and surfaces on public list/detail with evidenceSummary until archived or made private", async () => {
    const owner = await fixture.identity("m3valpubowner");
    const participant = await fixture.identity("m3valpubuser");

    const wish = await makeWish(owner, { occurrenceFrequency: "unknown" });
    // occurrenceFrequency unknown -> problem_fields_incomplete waivable=true.
    const rdUnknown = await getReadinessJson(owner.actor, wish.id);
    expect(rdUnknown.missingConditions).toContain("problem_fields_incomplete");
    expect(
      rdUnknown.checks.find(
        (c: { code: string }) => c.code === "problem_fields_incomplete",
      ).waivable,
    ).toBe(true);

    const ev = await postEvidence(participant.actor, wish.id, {
      evidenceType: "trial_opt_in",
      summary: "愿意在车间试用最小版本",
      sourceLabel: "公开报名",
      consentScope: "public",
    });
    await verifyEvidence(owner.actor, wish.id, ev.id, "verified");

    // Private detail DTO remains 26 keys with 3 permission keys and NO evidenceSummary.
    authState.actor = owner.actor;
    const privDetail = await (
      await privateDetailRoute(apiRequest(`/api/v1/wishes/${wish.id}`), {
        params: Promise.resolve({ wishId: wish.id }),
      })
    ).json();
    expect(Object.keys(privDetail.wish)).toHaveLength(26);
    expect(Object.keys(privDetail.wish.permissions)).toHaveLength(3);
    expect("evidenceSummary" in privDetail.wish).toBe(false);

    // Two-step AT-008 then validated.
    expect(
      (await postTransition(owner.actor, wish.id, { toStatus: "triage" }))
        .status,
    ).toBe(200);
    expect(
      (await postTransition(owner.actor, wish.id, { toStatus: "validating" }))
        .status,
    ).toBe(200);
    expect(
      (await postTransition(owner.actor, wish.id, { toStatus: "validated" }))
        .status,
    ).toBe(200);

    authState.actor = null;
    const listRes = await publicListRoute(
      apiRequest(
        `/api/v1/public/wishes?status=validated&q=${encodeURIComponent(wish.title)}&limit=10`,
      ),
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(
      listBody.items.some(
        (item: { id?: string; slug: string }) =>
          item.slug === wish.slug && !("id" in item),
      ),
    ).toBe(true);
    const card = listBody.items.find(
      (item: { slug: string }) => item.slug === wish.slug,
    );
    expect(card.evidenceSummary).toMatchObject({
      totalEvidenceCount: 1,
      verifiedEvidenceCount: 1,
      independentParticipantCount: 1,
      trialOptInCount: 1,
    });

    // Archive via /transition with reason -> removed from public gate immediately.
    authState.actor = owner.actor;
    expect(
      (
        await postTransition(owner.actor, wish.id, {
          toStatus: "archived",
          reason: "验证完成后归档留档",
        })
      ).status,
    ).toBe(200);
    authState.actor = null;
    expect(
      (
        await publicDetailRoute(
          apiRequest(`/api/v1/public/wishes/${wish.slug}`),
          { params: Promise.resolve({ slug: wish.slug }) },
        )
      ).status,
    ).toBe(404);
    const listAfter = await (
      await publicListRoute(
        apiRequest(
          `/api/v1/public/wishes?status=validated&q=${encodeURIComponent(wish.title)}`,
        ),
      )
    ).json();
    expect(listAfter.items).toHaveLength(0);
    void ASSESSMENT_DIMENSION_KEYS;
  });
});
