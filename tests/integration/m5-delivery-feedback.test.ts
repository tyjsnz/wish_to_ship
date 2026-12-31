import { randomUUID } from "node:crypto";

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import {
  GET as listTestersRoute,
  POST as grantTesterRoute,
} from "@/app/api/v1/wishes/[wishId]/testers/route";
import { POST as revokeTesterRoute } from "@/app/api/v1/wishes/[wishId]/testers/[testerId]/revoke/route";
import {
  GET as listUpdatesRoute,
  POST as addUpdateRoute,
} from "@/app/api/v1/build-projects/[projectId]/updates/route";
import {
  GET as listDeliveriesRoute,
  POST as submitDeliveryRoute,
} from "@/app/api/v1/build-projects/[projectId]/deliveries/route";
import { POST as reviewDeliveryRoute } from "@/app/api/v1/deliveries/[deliveryId]/review/route";
import {
  GET as listFeedbackRoute,
  POST as submitFeedbackRoute,
} from "@/app/api/v1/deliveries/[deliveryId]/feedback/route";
import { POST as withdrawFeedbackRoute } from "@/app/api/v1/adoption-feedback/[feedbackId]/withdraw/route";
import { GET as publicShippedListRoute } from "@/app/api/v1/public/shipped/route";
import { GET as publicShippedDetailRoute } from "@/app/api/v1/public/shipped/[slug]/route";
import { GET as notificationsRoute } from "@/app/api/v1/notifications/route";
import { POST as markNotificationReadRoute } from "@/app/api/v1/notifications/[notificationId]/read/route";
import { PUT as putBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/route";
import { POST as confirmBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/confirm/route";
import { POST as publishBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/publish/route";
import { POST as applyRoute } from "@/app/api/v1/briefs/[briefId]/applications/route";
import { POST as decideRoute } from "@/app/api/v1/briefs/[briefId]/applications/[applicationId]/decision/route";
import { POST as transitionRoute } from "@/app/api/v1/wishes/[wishId]/transition/route";
import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";
import { parseInput } from "@/lib/http/validation";
import type { Actor } from "@/modules/auth/types";
import { wishCreateSchema } from "@/modules/wish/validation";
import { createWish } from "@/modules/wish/application/wish-service";
import type { TestIdentity } from "../support/integration-fixtures";
import { IntegrationFixture } from "../support/integration-fixtures";

// 2026-12-31 M5: real-PostgreSQL delivery, review, tester authorization, trial feedback,
// AdoptionPolicy m5-v1, automatic adopted→shipped rollback, public shipped cases, notifications
// and multi-project aggregate mapping (AT-016–AT-020, AT-022).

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

async function transition(actor: Actor | null, wishId: string, body: unknown) {
  authState.actor = actor;
  return transitionRoute(
    apiRequest(`/api/v1/wishes/${wishId}/transition`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ wishId }) },
  );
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
  action: "confirm" | "publish",
) {
  authState.actor = actor;
  const route = action === "confirm" ? confirmBriefRoute : publishBriefRoute;
  return route(
    apiRequest(`/api/v1/wishes/${wishId}/brief/${action}`, {
      method: "POST",
      body: {},
    }),
    { params: Promise.resolve({ wishId }) },
  );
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

async function decide(
  actor: Actor | null,
  briefId: string,
  applicationId: string,
  body: unknown,
) {
  authState.actor = actor;
  return decideRoute(
    apiRequest(
      `/api/v1/briefs/${briefId}/applications/${applicationId}/decision`,
      { method: "POST", body },
    ),
    { params: Promise.resolve({ briefId, applicationId }) },
  );
}

async function listTesters(actor: Actor | null, wishId: string) {
  authState.actor = actor;
  return listTestersRoute(apiRequest(`/api/v1/wishes/${wishId}/testers`), {
    params: Promise.resolve({ wishId }),
  });
}

async function grantTester(actor: Actor | null, wishId: string, body: unknown) {
  authState.actor = actor;
  return grantTesterRoute(
    apiRequest(`/api/v1/wishes/${wishId}/testers`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ wishId }) },
  );
}

async function revokeTester(
  actor: Actor | null,
  wishId: string,
  testerId: string,
  body: unknown,
) {
  authState.actor = actor;
  return revokeTesterRoute(
    apiRequest(`/api/v1/wishes/${wishId}/testers/${testerId}/revoke`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ wishId, testerId }) },
  );
}

async function addUpdate(
  actor: Actor | null,
  projectId: string,
  body: unknown,
) {
  authState.actor = actor;
  return addUpdateRoute(
    apiRequest(`/api/v1/build-projects/${projectId}/updates`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ projectId }) },
  );
}

async function listUpdates(actor: Actor | null, projectId: string) {
  authState.actor = actor;
  return listUpdatesRoute(
    apiRequest(`/api/v1/build-projects/${projectId}/updates`),
    { params: Promise.resolve({ projectId }) },
  );
}

async function submitDelivery(
  actor: Actor | null,
  projectId: string,
  body: unknown,
) {
  authState.actor = actor;
  return submitDeliveryRoute(
    apiRequest(`/api/v1/build-projects/${projectId}/deliveries`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ projectId }) },
  );
}

async function listDeliveries(actor: Actor | null, projectId: string) {
  authState.actor = actor;
  return listDeliveriesRoute(
    apiRequest(`/api/v1/build-projects/${projectId}/deliveries`),
    { params: Promise.resolve({ projectId }) },
  );
}

async function reviewDelivery(
  actor: Actor | null,
  deliveryId: string,
  body: unknown,
) {
  authState.actor = actor;
  return reviewDeliveryRoute(
    apiRequest(`/api/v1/deliveries/${deliveryId}/review`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ deliveryId }) },
  );
}

async function submitFeedback(
  actor: Actor | null,
  deliveryId: string,
  body: unknown,
) {
  authState.actor = actor;
  return submitFeedbackRoute(
    apiRequest(`/api/v1/deliveries/${deliveryId}/feedback`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ deliveryId }) },
  );
}

async function listFeedback(actor: Actor | null, deliveryId: string) {
  authState.actor = actor;
  return listFeedbackRoute(
    apiRequest(`/api/v1/deliveries/${deliveryId}/feedback`),
    { params: Promise.resolve({ deliveryId }) },
  );
}

async function withdrawFeedback(
  actor: Actor | null,
  feedbackId: string,
  body: unknown,
) {
  authState.actor = actor;
  return withdrawFeedbackRoute(
    apiRequest(`/api/v1/adoption-feedback/${feedbackId}/withdraw`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ feedbackId }) },
  );
}

async function listShipped(query = "") {
  authState.actor = null;
  return publicShippedListRoute(apiRequest(`/api/v1/public/shipped${query}`));
}

async function getShipped(slug: string) {
  authState.actor = null;
  return publicShippedDetailRoute(
    apiRequest(`/api/v1/public/shipped/${slug}`),
    { params: Promise.resolve({ slug }) },
  );
}

async function listNotifications(actor: Actor | null) {
  authState.actor = actor;
  return notificationsRoute(apiRequest(`/api/v1/notifications`));
}

async function markNotificationRead(
  actor: Actor | null,
  notificationId: string,
) {
  authState.actor = actor;
  return markNotificationReadRoute(
    apiRequest(`/api/v1/notifications/${notificationId}/read`, {
      method: "POST",
      body: {},
    }),
    { params: Promise.resolve({ notificationId }) },
  );
}

async function makeWish(owner: TestIdentity) {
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
  });
  const { wish } = await createWish(owner.actor, input);
  return wish;
}

function completeBrief() {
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
  };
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

async function addTrialOptInEvidence(wishId: string, actorId: string) {
  await getPrismaClient().evidence.create({
    data: {
      wishId,
      actorUserId: actorId,
      evidenceType: "trial_opt_in",
      summary: "愿意在交付后参与试用并反馈",
      payload: {},
      consentScope: "public",
      verificationStatus: "unverified",
      sourceLabel: "候选测试者",
    },
  });
}

/** Public Wish in build_ready with a confirmed + published Brief. */
async function makeBuildReadyOpportunity(
  owner: TestIdentity,
  verifier: TestIdentity,
) {
  const wish = await makeWish(owner);
  for (const toStatus of ["triage", "validating", "validated"]) {
    const res = await transition(owner.actor, wish.id, { toStatus });
    expect(res.status, `transition to ${toStatus}`).toBe(200);
  }
  const draft = await putBrief(owner.actor, wish.id, completeBrief());
  expect(draft.status, await draft.clone().text()).toBe(200);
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

const PROPOSAL =
  "我会用 Next.js 与 PostgreSQL 实现订单导入、字段映射与差异核对，并在一周内交付可试用版本。";

async function acceptApplication(
  owner: TestIdentity,
  briefId: string,
  builder: TestIdentity,
): Promise<{ projectId: string; applicationId: string }> {
  const applied = await apply(builder.actor, briefId, { proposal: PROPOSAL });
  expect(applied.status, await applied.clone().text()).toBe(201);
  const applicationId = (await applied.json()).application.id as string;
  const accepted = await decide(owner.actor, briefId, applicationId, {
    decision: "accept",
  });
  expect(accepted.status, await accepted.clone().text()).toBe(200);
  const projectId = (await accepted.json()).project.id as string;
  return { projectId, applicationId };
}

function validDeliveryBody(overrides: Record<string, unknown> = {}) {
  return {
    demoUrl: "https://example.com/demo",
    summary:
      "已实现订单导入与差异核对核心流程，并附上逐项验收结果供测试者复核。",
    knownLimitations: "暂不支持批量导入历史数据",
    runInstructions: "打开演示链接使用演示账号登录即可体验全部核心流程",
    acceptanceResults: [{ criterionIndex: 0, passed: true }],
    ...overrides,
  };
}

function validFeedbackBody(overrides: Record<string, unknown> = {}) {
  return {
    triedProduct: true,
    solvedCoreProblem: true,
    continuedUseIntent: "yes",
    feedback: "完成了订单导入与差异核对试用，核对结果准确，愿意继续使用。",
    ...overrides,
  };
}

const DELIVERY_KEYS = [
  "id",
  "projectId",
  "briefVersion",
  "demoUrl",
  "releaseUrl",
  "sourceUrl",
  "documentationUrl",
  "summary",
  "knownLimitations",
  "runInstructions",
  "acceptanceResults",
  "status",
  "reviewNote",
  "reviewedAt",
  "createdAt",
].sort();

const FEEDBACK_KEYS = [
  "id",
  "deliveryId",
  "wishId",
  "submittedByDisplayName",
  "testerBasis",
  "triedProduct",
  "solvedCoreProblem",
  "continuedUseIntent",
  "feedback",
  "createdAt",
  "withdrawnAt",
  "withdrawalReason",
].sort();

const SHIPPED_SUMMARY_KEYS = [
  "wishPublicRef",
  "wishSlug",
  "title",
  "summary",
  "categoryKey",
  "categoryLabel",
  "tags",
  "adoptedAt",
].sort();

const SHIPPED_DETAIL_KEYS = [
  ...SHIPPED_SUMMARY_KEYS,
  "builderDisplayName",
  "delivery",
  "positiveTesterCount",
  "trialTesterCount",
].sort();

describe("M5 full delivery → feedback → adopted → shipped flow (AT-016–AT-020, AT-022)", () => {
  it("runs the full lifecycle with authorization, notifications, audit and automatic rollback", async () => {
    const owner = await fixture.identity("m5owner");
    const verifier = await fixture.identity("m5verifier");
    const builder = await fixture.identity("m5builder");
    const tester = await fixture.identity("m5tester");
    const outsider = await fixture.identity("m5outsider");
    const moderator = await fixture.identity("m5mod");
    await getPrismaClient().appUser.update({
      where: { id: moderator.actor.id },
      data: { isPlatformModerator: true },
    });
    const modActor: Actor = { ...moderator.actor, isPlatformModerator: true };

    const { wish, briefId } = await makeBuildReadyOpportunity(owner, verifier);
    const { projectId } = await acceptApplication(owner, briefId, builder);

    const prisma = getPrismaClient();
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("building");

    // ---- Progress updates (AT-016) ----
    expect(
      (await addUpdate(builder.actor, projectId, { body: "短" })).status,
    ).toBe(400);
    expect(
      (
        await addUpdate(owner.actor, projectId, {
          body: "负责人不应该能提交进度",
        })
      ).status,
    ).toBe(403);
    expect(
      (await addUpdate(outsider.actor, projectId, { body: "无关用户不能提交" }))
        .status,
    ).toBe(404);

    const updateRes = await addUpdate(builder.actor, projectId, {
      statusLabel: "核心完成",
      body: "已完成订单导入与差异核对，正在补充导出功能",
    });
    expect(updateRes.status).toBe(201);
    const update = (await updateRes.json()).update;
    expect(update).toMatchObject({
      projectId,
      authorDisplayName: builder.actor.displayName,
      statusLabel: "核心完成",
    });

    const managerUpdates = await listUpdates(owner.actor, projectId);
    expect(managerUpdates.status).toBe(200);
    expect((await managerUpdates.json()).items).toHaveLength(1);
    expect((await listUpdates(outsider.actor, projectId)).status).toBe(404);

    // ---- Delivery validation & submission (AT-017) ----
    expect(
      (
        await submitDelivery(
          builder.actor,
          projectId,
          validDeliveryBody({ demoUrl: undefined }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await submitDelivery(
          builder.actor,
          projectId,
          validDeliveryBody({ demoUrl: "javascript:alert(1)" }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await submitDelivery(
          builder.actor,
          projectId,
          validDeliveryBody({ runInstructions: " " }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await submitDelivery(
          builder.actor,
          projectId,
          validDeliveryBody({ acceptanceResults: [] }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await submitDelivery(
          builder.actor,
          projectId,
          validDeliveryBody({
            acceptanceResults: [{ criterionIndex: 0, passed: false }],
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await submitDelivery(
          builder.actor,
          projectId,
          validDeliveryBody({
            acceptanceResults: [
              { criterionIndex: 0, passed: true },
              { criterionIndex: 0, passed: true },
            ],
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await submitDelivery(builder.actor, projectId, {
          ...validDeliveryBody(),
          status: "accepted",
        })
      ).status,
    ).toBe(400);
    expect(
      (await submitDelivery(owner.actor, projectId, validDeliveryBody()))
        .status,
    ).toBe(403);
    expect(
      (await submitDelivery(outsider.actor, projectId, validDeliveryBody()))
        .status,
    ).toBe(404);

    const submitRes = await submitDelivery(
      builder.actor,
      projectId,
      validDeliveryBody(),
    );
    expect(submitRes.status, await submitRes.clone().text()).toBe(201);
    const submitBody = await submitRes.json();
    const delivery = submitBody.delivery;
    expect(Object.keys(delivery).sort()).toEqual(DELIVERY_KEYS);
    expect(delivery).toMatchObject({
      projectId,
      briefVersion: 1,
      status: "submitted",
      acceptanceResults: [
        {
          criterionIndex: 0,
          given: "两个平台存在同一订单金额不一致",
          when: "运营专员点击开始核对",
          then: "差异订单被高亮并显示两边金额",
          passed: true,
          note: null,
        },
      ],
    });
    expect(submitBody.project).toMatchObject({
      id: projectId,
      status: "submitted",
    });

    let wishRow = await prisma.wish.findUniqueOrThrow({
      where: { id: wish.id },
    });
    expect(wishRow.status).toBe("shipped");

    const deliveries = await listDeliveries(builder.actor, projectId);
    expect(deliveries.status).toBe(200);
    expect((await deliveries.json()).items).toHaveLength(1);

    // Audit + notification for submission.
    const submitAudits = await prisma.auditLog.findMany({
      where: { action: "delivery.submitted", entityId: delivery.id },
    });
    expect(submitAudits).toHaveLength(1);
    const ownerDeliveryNotifications = await prisma.notification.findMany({
      where: {
        recipientUserId: owner.actor.id,
        eventType: "delivery_submitted",
      },
    });
    expect(ownerDeliveryNotifications).toHaveLength(1);
    expect(
      await prisma.notification.count({
        where: {
          recipientUserId: builder.actor.id,
          eventType: "delivery_submitted",
        },
      }),
    ).toBe(0);

    // ---- Manager review: accept (does NOT adopt) ----
    expect(
      (
        await reviewDelivery(owner.actor, delivery.id, {
          decision: "request_changes",
        })
      ).status,
    ).toBe(400);
    expect(
      (await reviewDelivery(builder.actor, delivery.id, { decision: "accept" }))
        .status,
    ).toBe(403);
    expect(
      (await reviewDelivery(modActor, delivery.id, { decision: "accept" }))
        .status,
    ).toBe(403);
    expect(
      (
        await reviewDelivery(outsider.actor, delivery.id, {
          decision: "accept",
        })
      ).status,
    ).toBe(404);
    expect(
      (await reviewDelivery(owner.actor, randomUUID(), { decision: "accept" }))
        .status,
    ).toBe(404);

    const acceptRes = await reviewDelivery(owner.actor, delivery.id, {
      decision: "accept",
      reviewNote: "交付完整，可进入试用",
    });
    expect(acceptRes.status, await acceptRes.clone().text()).toBe(200);
    const acceptBody = await acceptRes.json();
    expect(acceptBody.delivery).toMatchObject({ status: "accepted" });
    expect(acceptBody.project).toMatchObject({ status: "accepted" });
    wishRow = await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } });
    expect(wishRow.status).toBe("shipped");
    expect(
      await prisma.notification.count({
        where: {
          recipientUserId: builder.actor.id,
          eventType: "delivery_accepted",
        },
      }),
    ).toBe(1);

    // Re-review rejected with state conflict.
    const reReview = await reviewDelivery(owner.actor, delivery.id, {
      decision: "accept",
    });
    expect(reReview.status).toBe(409);
    expect((await reReview.json()).error.code).toBe("DELIVERY_STATE_CONFLICT");

    // ---- adopted without feedback is rejected (AT-018) ----
    const earlyAdopt = await transition(owner.actor, wish.id, {
      toStatus: "adopted",
    });
    expect(earlyAdopt.status).toBe(409);
    const earlyBody = await earlyAdopt.json();
    expect(earlyBody.error).toMatchObject({
      code: "ADOPTION_NOT_READY",
      details: {
        policyVersion: "m5-v1",
        missingRequirements: ["authorized_positive_feedback"],
      },
    });
    for (const actor of [builder.actor, tester.actor, modActor]) {
      const res = await transition(actor, wish.id, { toStatus: "adopted" });
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("WISH_ACTION_FORBIDDEN");
    }

    // ---- Tester authorization (readiness + panel) ----
    await addTrialOptInEvidence(wish.id, tester.actor.id);
    expect((await listTesters(builder.actor, wish.id)).status).toBe(404);
    expect((await listTesters(modActor, wish.id)).status).toBe(403);

    const panelBefore = await listTesters(owner.actor, wish.id);
    expect(panelBefore.status).toBe(200);
    const panelBeforeBody = await panelBefore.json();
    expect(panelBeforeBody.owner.userId).toBe(owner.actor.id);
    expect(panelBeforeBody.testers).toEqual([]);
    expect(
      panelBeforeBody.candidates.map((c: { userId: string }) => c.userId),
    ).toEqual([tester.actor.id]);

    expect(
      (await grantTester(owner.actor, wish.id, { userId: "not-a-uuid" }))
        .status,
    ).toBe(400);
    expect(
      (await grantTester(owner.actor, wish.id, { userId: owner.actor.id }))
        .status,
    ).toBe(400);
    expect(
      (
        await grantTester(owner.actor, wish.id, {
          userId: randomUUID(),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await grantTester(owner.actor, wish.id, {
          userId: tester.actor.id,
          isAuthorizedTester: true,
        })
      ).status,
    ).toBe(400);

    const grantRes = await grantTester(owner.actor, wish.id, {
      userId: tester.actor.id,
      note: "参与过访谈，熟悉场景",
    });
    expect(grantRes.status, await grantRes.clone().text()).toBe(201);
    const testerAuth = (await grantRes.json()).tester;
    expect(testerAuth).toMatchObject({
      userId: tester.actor.id,
      displayName: tester.actor.displayName,
      status: "active",
      note: "参与过访谈，熟悉场景",
    });
    expect(testerAuth).not.toHaveProperty("email");

    const dupGrant = await grantTester(owner.actor, wish.id, {
      userId: tester.actor.id,
    });
    expect(dupGrant.status).toBe(409);
    expect((await dupGrant.json()).error.code).toBe(
      "TESTER_ALREADY_AUTHORIZED",
    );

    expect(
      await prisma.notification.count({
        where: {
          recipientUserId: tester.actor.id,
          eventType: "tester_authorized",
        },
      }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { action: "wish.tester_authorized", entityId: testerAuth.id },
      }),
    ).toBe(1);

    const panelAfter = await (await listTesters(owner.actor, wish.id)).json();
    expect(panelAfter.testers).toHaveLength(1);
    expect(panelAfter.candidates).toEqual([]);

    // ---- Feedback submission guards (AT-019) ----
    expect(
      (await submitFeedback(outsider.actor, delivery.id, validFeedbackBody()))
        .status,
    ).toBe(404);
    expect(
      (await submitFeedback(builder.actor, delivery.id, validFeedbackBody()))
        .status,
    ).toBe(403);
    const modFeedback = await submitFeedback(
      modActor,
      delivery.id,
      validFeedbackBody(),
    );
    expect(modFeedback.status).toBe(403);
    expect((await modFeedback.json()).error.code).toBe(
      "BUILD_ACTION_FORBIDDEN",
    );
    expect(
      (
        await submitFeedback(tester.actor, delivery.id, {
          ...validFeedbackBody(),
          isAuthorizedTester: true,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await submitFeedback(tester.actor, delivery.id, {
          ...validFeedbackBody(),
          triedProduct: false,
          solvedCoreProblem: true,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await submitFeedback(
          tester.actor,
          delivery.id,
          validFeedbackBody({ feedback: "太短" }),
        )
      ).status,
    ).toBe(400);

    const testerFeedbackRes = await submitFeedback(
      tester.actor,
      delivery.id,
      validFeedbackBody(),
    );
    expect(
      testerFeedbackRes.status,
      await testerFeedbackRes.clone().text(),
    ).toBe(201);
    const testerFeedback = (await testerFeedbackRes.json()).feedback;
    expect(Object.keys(testerFeedback).sort()).toEqual(FEEDBACK_KEYS);
    expect(testerFeedback).toMatchObject({
      deliveryId: delivery.id,
      wishId: wish.id,
      submittedByDisplayName: tester.actor.displayName,
      testerBasis: "authorized_tester",
      triedProduct: true,
      solvedCoreProblem: true,
      continuedUseIntent: "yes",
      withdrawnAt: null,
      withdrawalReason: null,
    });
    expect(JSON.stringify(testerFeedback)).not.toContain(tester.actor.id);
    expect(JSON.stringify(testerFeedback)).not.toContain(tester.actor.email);

    const storedTesterFeedback =
      await prisma.adoptionFeedback.findUniqueOrThrow({
        where: { id: testerFeedback.id },
      });
    expect(storedTesterFeedback.testerAuthorizationId).toBe(testerAuth.id);

    const dupFeedback = await submitFeedback(
      tester.actor,
      delivery.id,
      validFeedbackBody(),
    );
    expect(dupFeedback.status).toBe(409);
    expect((await dupFeedback.json()).error.code).toBe("FEEDBACK_DUPLICATE");

    // Owner feedback: implicit wish_owner basis, no authorization reference.
    const ownerFeedbackRes = await submitFeedback(
      owner.actor,
      delivery.id,
      validFeedbackBody({
        continuedUseIntent: "maybe",
        feedback: "作为原始需求者试用后确认核心问题已解决，希望补充导出格式。",
      }),
    );
    expect(ownerFeedbackRes.status).toBe(201);
    const ownerFeedback = (await ownerFeedbackRes.json()).feedback;
    expect(ownerFeedback.testerBasis).toBe("wish_owner");
    const storedOwnerFeedback = await prisma.adoptionFeedback.findUniqueOrThrow(
      {
        where: { id: ownerFeedback.id },
      },
    );
    expect(storedOwnerFeedback.testerAuthorizationId).toBeNull();

    // Feedback reads are scoped.
    const managerFeedback = await listFeedback(owner.actor, delivery.id);
    expect(managerFeedback.status).toBe(200);
    expect((await managerFeedback.json()).items).toHaveLength(2);
    const testerFeedbackList = await listFeedback(tester.actor, delivery.id);
    expect(testerFeedbackList.status).toBe(200);
    expect(
      (await testerFeedbackList.json()).items.map((f: { id: string }) => f.id),
    ).toEqual([testerFeedback.id]);
    expect((await listFeedback(builder.actor, delivery.id)).status).toBe(403);
    expect((await listFeedback(outsider.actor, delivery.id)).status).toBe(404);
    expect((await listFeedback(modActor, delivery.id)).status).toBe(403);

    // Submitting feedback notified the owner (manager receives feedback_submitted for both).
    expect(
      await prisma.notification.count({
        where: {
          recipientUserId: owner.actor.id,
          eventType: "feedback_submitted",
        },
      }),
    ).toBe(1);

    // ---- adopted with valid positive feedback (AT-020) ----
    const adoptRes = await transition(owner.actor, wish.id, {
      toStatus: "adopted",
      reason: "已完成试用并有正向反馈",
    });
    expect(adoptRes.status, await adoptRes.clone().text()).toBe(200);
    wishRow = await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } });
    expect(wishRow.status).toBe("adopted");

    const adoptedHistory = await prisma.wishStatusHistory.findFirstOrThrow({
      where: { wishId: wish.id, fromStatus: "shipped", toStatus: "adopted" },
      orderBy: { createdAt: "desc" },
    });
    const adoptedMetadata = adoptedHistory.metadata as {
      policyVersion: string;
      adoptedByFeedbackIds: string[];
      positiveTesterCount: number;
    };
    expect(adoptedMetadata.policyVersion).toBe("m5-v1");
    expect(adoptedMetadata.positiveTesterCount).toBe(2);
    expect([...adoptedMetadata.adoptedByFeedbackIds].sort()).toEqual(
      [testerFeedback.id, ownerFeedback.id].sort(),
    );
    const adoptedAudit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "wish.transitioned", entityId: wish.id },
      orderBy: { createdAt: "desc" },
    });
    expect(adoptedAudit.changeSummary).toMatchObject({
      fromStatus: "shipped",
      toStatus: "adopted",
      trigger: "adoption_verified",
      policyVersion: "m5-v1",
      positiveTesterCount: 2,
    });

    expect(
      await prisma.notification.count({
        where: { recipientUserId: builder.actor.id, eventType: "wish_adopted" },
      }),
    ).toBe(1);
    expect(
      await prisma.notification.count({
        where: { recipientUserId: tester.actor.id, eventType: "wish_adopted" },
      }),
    ).toBe(1);
    expect(
      await prisma.notification.count({
        where: { recipientUserId: owner.actor.id, eventType: "wish_adopted" },
      }),
    ).toBe(0);

    // ---- Public shipped list/detail (only allowlisted fields) ----
    const shippedListRes = await listShipped();
    expect(shippedListRes.status).toBe(200);
    const shippedList = await shippedListRes.json();
    const shippedItem = shippedList.items.find(
      (item: { wishSlug: string }) => item.wishSlug === wish.slug,
    );
    expect(shippedItem).toBeTruthy();
    expect(Object.keys(shippedItem).sort()).toEqual(SHIPPED_SUMMARY_KEYS);

    const shippedDetailRes = await getShipped(wish.slug);
    expect(shippedDetailRes.status).toBe(200);
    const shippedDetail = (await shippedDetailRes.json()).shippedCase;
    expect(Object.keys(shippedDetail).sort()).toEqual(SHIPPED_DETAIL_KEYS);
    expect(shippedDetail).toMatchObject({
      wishPublicRef: wish.publicRef,
      wishSlug: wish.slug,
      builderDisplayName: builder.actor.displayName,
      positiveTesterCount: 2,
      trialTesterCount: 2,
    });
    expect(Object.keys(shippedDetail.delivery).sort()).toEqual(
      [
        "demoUrl",
        "releaseUrl",
        "sourceUrl",
        "documentationUrl",
        "summary",
        "knownLimitations",
        "reviewedAt",
      ].sort(),
    );
    expect(shippedDetail.delivery.reviewedAt).toBeTruthy();
    expect(JSON.stringify(shippedDetail)).not.toContain(tester.actor.email);
    expect(JSON.stringify(shippedDetail)).not.toContain(
      "完成了订单导入与差异核对试用",
    );

    // ---- Withdrawal permissions & re-evaluation ----
    expect(
      (
        await withdrawFeedback(owner.actor, testerFeedback.id, {
          reason: "经理不能代撤回",
        })
      ).status,
    ).toBe(403);
    expect(
      (await withdrawFeedback(outsider.actor, testerFeedback.id, {})).status,
    ).toBe(404);
    expect(
      (await withdrawFeedback(modActor, testerFeedback.id, {})).status,
    ).toBe(403);

    // Tester withdraws: owner's positive feedback still supports adopted.
    const withdrawTester = await withdrawFeedback(
      tester.actor,
      testerFeedback.id,
      {},
    );
    expect(withdrawTester.status, await withdrawTester.clone().text()).toBe(
      200,
    );
    const withdrawTesterBody = await withdrawTester.json();
    expect(withdrawTesterBody.feedback.withdrawnAt).toBeTruthy();
    expect(withdrawTesterBody.wish.status).toBe("adopted");
    // Idempotent repeat.
    const repeatTester = await withdrawFeedback(
      tester.actor,
      testerFeedback.id,
      {},
    );
    expect(repeatTester.status).toBe(200);
    expect((await repeatTester.json()).wish.status).toBe("adopted");
    expect(
      await prisma.auditLog.count({
        where: {
          action: "adoption_feedback.withdrawn",
          entityId: testerFeedback.id,
        },
      }),
    ).toBe(1);

    // Owner withdraws the last positive feedback → automatic adopted → shipped.
    const withdrawOwner = await withdrawFeedback(
      owner.actor,
      ownerFeedback.id,
      {
        reason: "试用后发现关键场景未覆盖",
      },
    );
    expect(withdrawOwner.status, await withdrawOwner.clone().text()).toBe(200);
    const withdrawOwnerBody = await withdrawOwner.json();
    expect(withdrawOwnerBody.wish.status).toBe("shipped");
    wishRow = await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } });
    expect(wishRow.status).toBe("shipped");

    const rollbackHistory = await prisma.wishStatusHistory.findFirstOrThrow({
      where: { wishId: wish.id, fromStatus: "adopted", toStatus: "shipped" },
      orderBy: { createdAt: "desc" },
    });
    expect(rollbackHistory.actorUserId).toBeNull();
    expect(rollbackHistory.metadata).toEqual({
      trigger: "feedback_withdrawn",
      withdrawnFeedbackId: ownerFeedback.id,
      policyVersion: "m5-v1",
    });
    const rollbackAudit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "wish.transitioned", entityId: wish.id },
      orderBy: { createdAt: "desc" },
    });
    expect(rollbackAudit.actorUserId).toBeNull();
    expect(rollbackAudit.changeSummary).toMatchObject({
      fromStatus: "adopted",
      toStatus: "shipped",
      trigger: "feedback_withdrawn",
      withdrawnFeedbackId: ownerFeedback.id,
      policyVersion: "m5-v1",
    });

    // Shipped case is delisted immediately.
    const shippedAfter = await listShipped();
    expect(
      (await shippedAfter.json()).items.some(
        (item: { wishSlug: string }) => item.wishSlug === wish.slug,
      ),
    ).toBe(false);
    expect((await getShipped(wish.slug)).status).toBe(404);

    // Cannot re-adopt without a new valid positive feedback.
    const reAdopt = await transition(owner.actor, wish.id, {
      toStatus: "adopted",
      reason: "尝试无正向反馈重新采用",
    });
    expect(reAdopt.status).toBe(409);
    expect((await reAdopt.json()).error.code).toBe("ADOPTION_NOT_READY");

    // ---- Notifications API ----
    const testerNotifications = await listNotifications(tester.actor);
    expect(testerNotifications.status).toBe(200);
    const testerNotificationsBody = await testerNotifications.json();
    expect(testerNotificationsBody.unreadCount).toBeGreaterThanOrEqual(2);
    const unread = testerNotificationsBody.items.find(
      (item: { readAt: string | null; eventType: string }) =>
        item.readAt === null && item.eventType === "wish_adopted",
    );
    expect(unread).toBeTruthy();
    expect((await markNotificationRead(owner.actor, unread.id)).status).toBe(
      404,
    );
    const readRes = await markNotificationRead(tester.actor, unread.id);
    expect(readRes.status).toBe(200);
    expect((await readRes.json()).notification.readAt).toBeTruthy();
    const readAgain = await markNotificationRead(tester.actor, unread.id);
    expect(readAgain.status).toBe(200);

    // ---- Authorization revoke stays soft; no retroactive invalidation ----
    const revokeRes = await revokeTester(owner.actor, wish.id, testerAuth.id, {
      reason: "试用阶段结束",
    });
    expect(revokeRes.status).toBe(200);
    expect((await revokeRes.json()).tester).toMatchObject({
      id: testerAuth.id,
      status: "revoked",
    });
    const revokeAgain = await revokeTester(
      owner.actor,
      wish.id,
      testerAuth.id,
      {},
    );
    expect(revokeAgain.status).toBe(200);
    // Existing (withdrawn) feedback reference is untouched.
    const storedAfterRevoke =
      await prisma.testerAuthorization.findUniqueOrThrow({
        where: { id: testerAuth.id },
      });
    expect(storedAfterRevoke.revokedAt).toBeTruthy();
    expect(
      await prisma.adoptionFeedback.count({
        where: { testerAuthorizationId: testerAuth.id },
      }),
    ).toBe(1);
  });
});

describe("M5 multi-project aggregate mapping and delivery state conflicts", () => {
  it("keeps building while any project is in progress, flips shipped on last delivery and back on request_changes", async () => {
    const owner = await fixture.identity("m5multiowner");
    const verifier = await fixture.identity("m5multiverifier");
    const builder1 = await fixture.identity("m5multib1");
    const builder2 = await fixture.identity("m5multib2");
    const prisma = getPrismaClient();

    const { wish, briefId } = await makeBuildReadyOpportunity(owner, verifier);
    const { projectId: project1 } = await acceptApplication(
      owner,
      briefId,
      builder1,
    );
    const { projectId: project2 } = await acceptApplication(
      owner,
      briefId,
      builder2,
    );
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("building");

    // Project 1 delivers and is accepted, but project 2 is still in progress.
    const d1Res = await submitDelivery(
      builder1.actor,
      project1,
      validDeliveryBody(),
    );
    expect(d1Res.status).toBe(201);
    const d1 = (await d1Res.json()).delivery;
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("building");
    expect(
      (await reviewDelivery(owner.actor, d1.id, { decision: "accept" })).status,
    ).toBe(200);
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("building");

    // Project 2 delivers → wish becomes shipped.
    const d2Res = await submitDelivery(
      builder2.actor,
      project2,
      validDeliveryBody(),
    );
    expect(d2Res.status).toBe(201);
    const d2 = (await d2Res.json()).delivery;
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("shipped");

    // request_changes rolls project 2 back to in_progress and wish back to building.
    const changesRes = await reviewDelivery(owner.actor, d2.id, {
      decision: "request_changes",
      reviewNote: "请补充导入失败时的错误提示与重试方式",
    });
    expect(changesRes.status, await changesRes.clone().text()).toBe(200);
    const changesBody = await changesRes.json();
    expect(changesBody.delivery.status).toBe("changes_requested");
    expect(changesBody.project.status).toBe("in_progress");
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("building");

    // Feedback on a changes_requested delivery is a state conflict.
    const ownerFeedbackBlocked = await submitFeedback(
      owner.actor,
      d2.id,
      validFeedbackBody(),
    );
    expect(ownerFeedbackBlocked.status).toBe(409);
    expect((await ownerFeedbackBlocked.json()).error.code).toBe(
      "DELIVERY_STATE_CONFLICT",
    );

    // Builder resubmits; wish returns to shipped.
    const d3Res = await submitDelivery(
      builder2.actor,
      project2,
      validDeliveryBody({ demoUrl: "https://example.com/demo-v2" }),
    );
    expect(d3Res.status, await d3Res.clone().text()).toBe(201);
    const d3 = (await d3Res.json()).delivery;
    expect(
      (await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } })).status,
    ).toBe("shipped");

    // Old delivery (d2) is no longer the latest → feedback conflicts.
    const oldDeliveryFeedback = await submitFeedback(
      owner.actor,
      d2.id,
      validFeedbackBody(),
    );
    expect(oldDeliveryFeedback.status).toBe(409);
    expect((await oldDeliveryFeedback.json()).error.code).toBe(
      "DELIVERY_STATE_CONFLICT",
    );
    // Feedback on the latest delivery works.
    const latestFeedback = await submitFeedback(
      owner.actor,
      d3.id,
      validFeedbackBody(),
    );
    expect(latestFeedback.status).toBe(201);

    // Old delivery cannot be reviewed again (only latest delivery).
    const reviewOld = await reviewDelivery(owner.actor, d2.id, {
      decision: "accept",
    });
    expect(reviewOld.status).toBe(409);
    expect((await reviewOld.json()).error.code).toBe("DELIVERY_STATE_CONFLICT");

    // Archived wish blocks new tester authorizations.
    const archiveRes = await transition(owner.actor, wish.id, {
      toStatus: "archived",
      reason: "需求验证完成，归档",
    });
    expect(archiveRes.status, await archiveRes.clone().text()).toBe(200);
    const tester = await fixture.identity("m5multitester");
    const grantBlocked = await grantTester(owner.actor, wish.id, {
      userId: tester.actor.id,
    });
    expect(grantBlocked.status).toBe(409);
    expect((await grantBlocked.json()).error.code).toBe("WISH_STATE_CONFLICT");
  });
});

describe("M5 tester authorization guards", () => {
  it("allows grants from build_ready, keeps history across revoke/re-grant and rejects early states", async () => {
    const owner = await fixture.identity("m5guardowner");
    const verifier = await fixture.identity("m5guardverifier");
    const tester = await fixture.identity("m5guardtester");
    const prisma = getPrismaClient();

    const { wish } = await makeBuildReadyOpportunity(owner, verifier);
    const first = await grantTester(owner.actor, wish.id, {
      userId: tester.actor.id,
    });
    expect(first.status).toBe(201);
    const firstAuth = (await first.json()).tester;
    expect(
      (await revokeTester(owner.actor, wish.id, firstAuth.id, {})).status,
    ).toBe(200);
    const second = await grantTester(owner.actor, wish.id, {
      userId: tester.actor.id,
      note: "重新授权参与第二轮试用",
    });
    expect(second.status).toBe(201);
    const secondAuth = (await second.json()).tester;
    expect(secondAuth.id).not.toBe(firstAuth.id);

    const panel = await (await listTesters(owner.actor, wish.id)).json();
    expect(panel.testers).toHaveLength(2);
    expect(
      panel.testers.map((t: { status: string }) => t.status).sort(),
    ).toEqual(["active", "revoked"]);

    // Revoke of an unknown or foreign tester record → 404 TESTER_NOT_FOUND.
    expect(
      (await revokeTester(owner.actor, wish.id, randomUUID(), {})).status,
    ).toBe(404);
    expect(
      (await revokeTester(owner.actor, "not-a-uuid", firstAuth.id, {})).status,
    ).toBe(403);
    expect(
      await prisma.auditLog.count({
        where: { action: "wish.tester_revoked", entityId: firstAuth.id },
      }),
    ).toBe(1);

    // Early states (triage) reject grants with WISH_STATE_CONFLICT.
    const early = await makeWish(owner);
    expect(
      (await transition(owner.actor, early.id, { toStatus: "triage" })).status,
    ).toBe(200);
    const blocked = await grantTester(owner.actor, early.id, {
      userId: tester.actor.id,
    });
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error.code).toBe("WISH_STATE_CONFLICT");
  });
});
