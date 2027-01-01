import { randomUUID } from "node:crypto";

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { POST as outboxWorkerRoute } from "@/app/api/internal/email-outbox/process/route";
import { POST as transitionRoute } from "@/app/api/v1/wishes/[wishId]/transition/route";
import { PUT as putBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/route";
import { POST as confirmBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/confirm/route";
import { POST as publishBriefRoute } from "@/app/api/v1/wishes/[wishId]/brief/publish/route";
import { POST as grantTesterRoute } from "@/app/api/v1/wishes/[wishId]/testers/route";
import { POST as applyRoute } from "@/app/api/v1/briefs/[briefId]/applications/route";
import { POST as decideRoute } from "@/app/api/v1/briefs/[briefId]/applications/[applicationId]/decision/route";
import { POST as submitDeliveryRoute } from "@/app/api/v1/build-projects/[projectId]/deliveries/route";
import { POST as reviewDeliveryRoute } from "@/app/api/v1/deliveries/[deliveryId]/review/route";
import { POST as submitFeedbackRoute } from "@/app/api/v1/deliveries/[deliveryId]/feedback/route";
import { getAppUrl } from "@/lib/config/site";
import { getPrismaClient, disconnectPrisma } from "@/lib/db/prisma";
import {
  RATE_LIMITS,
  rateLimitBucketKey,
  type RateLimitPolicy,
} from "@/lib/http/rate-limit";
import { parseInput } from "@/lib/http/validation";
import type { Actor } from "@/modules/auth/types";
import { wishCreateSchema } from "@/modules/wish/validation";
import { createWish } from "@/modules/wish/application/wish-service";
import {
  enqueueNotificationEmails,
  processEmailOutbox,
} from "@/modules/notification/outbox-service";
import { createNotifications } from "@/modules/notification/service";
import type { EmailMessage, EmailProvider } from "@/lib/providers/email/types";
import type { TestIdentity } from "../support/integration-fixtures";
import {
  IntegrationFixture,
  MemoryEmailProvider,
} from "../support/integration-fixtures";

// 2027-01-01 M6 (ADR-0008): real-PostgreSQL outbox enqueue/retry/backoff/exhaustion,
// rate limiting (429 no side effects, per-actor isolation), Idempotency-Key replay/conflict
// for applications, deliveries and feedback, and internal worker route auth.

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
    method?: "GET" | "POST" | "PUT";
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

async function apply(
  actor: Actor | null,
  briefId: string,
  body: unknown,
  idempotencyKey?: string,
) {
  authState.actor = actor;
  return applyRoute(
    apiRequest(`/api/v1/briefs/${briefId}/applications`, {
      method: "POST",
      body,
      headers: idempotencyKey
        ? { "idempotency-key": idempotencyKey }
        : undefined,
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

async function submitDelivery(
  actor: Actor | null,
  projectId: string,
  body: unknown,
  idempotencyKey?: string,
) {
  authState.actor = actor;
  return submitDeliveryRoute(
    apiRequest(`/api/v1/build-projects/${projectId}/deliveries`, {
      method: "POST",
      body,
      headers: idempotencyKey
        ? { "idempotency-key": idempotencyKey }
        : undefined,
    }),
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
  idempotencyKey?: string,
) {
  authState.actor = actor;
  return submitFeedbackRoute(
    apiRequest(`/api/v1/deliveries/${deliveryId}/feedback`, {
      method: "POST",
      body,
      headers: idempotencyKey
        ? { "idempotency-key": idempotencyKey }
        : undefined,
    }),
    { params: Promise.resolve({ deliveryId }) },
  );
}

async function errorBody(response: Response) {
  return (await response.json()) as {
    error: { code: string; details?: Record<string, unknown> };
  };
}

async function makeBuildReadyOpportunity(
  owner: TestIdentity,
  verifier: TestIdentity,
) {
  const input = parseInput(wishCreateSchema, {
    title: `订单差异自动核对工具 ${randomUUID().slice(0, 6)}`,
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
  for (const toStatus of ["triage", "validating", "validated"]) {
    const res = await transition(owner.actor, wish.id, { toStatus });
    expect(res.status, `transition to ${toStatus}`).toBe(200);
  }
  const draft = await putBrief(owner.actor, wish.id, {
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
  });
  expect(draft.status, await draft.clone().text()).toBe(200);
  const briefId = (await draft.json()).brief.id as string;
  expect((await briefAction(owner.actor, wish.id, "confirm")).status).toBe(200);
  expect((await briefAction(owner.actor, wish.id, "publish")).status).toBe(200);
  await getPrismaClient().evidence.create({
    data: {
      wishId: wish.id,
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
) {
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

async function seedRateLimit(
  policy: RateLimitPolicy,
  actorId: string,
  count: number,
) {
  const { bucketKey, windowStart } = rateLimitBucketKey(
    policy,
    actorId,
    Date.now(),
  );
  await getPrismaClient().$executeRaw`
    INSERT INTO "rate_limit_counters" ("bucket_key", "window_start", "count", "updated_at")
    VALUES (${bucketKey}, ${windowStart}, ${count}, NOW())
    ON CONFLICT ("bucket_key", "window_start")
    DO UPDATE SET "count" = ${count}, "updated_at" = NOW()
  `;
}

describe("M6 notification email outbox", () => {
  it("enqueues notification emails in the same transaction and processes them once", async () => {
    const owner = await fixture.identity("owner");
    const verifier = await fixture.identity("verifier");
    const builder = await fixture.identity("builder");
    const tester = await fixture.identity("tester");
    const prisma = getPrismaClient();

    const { wish, briefId } = await makeBuildReadyOpportunity(owner, verifier);
    await acceptApplication(owner, briefId, builder);

    const granted = await grantTester(owner.actor, wish.id, {
      userId: tester.actor.id,
    });
    expect(granted.status, await granted.clone().text()).toBe(201);

    const rows = await prisma.emailOutbox.findMany({
      where: { recipientUserId: tester.actor.id },
    });
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.eventType).toBe("tester_authorized");
    expect(row.status).toBe("pending");
    expect(row.recipientEmail).toBe(tester.email);
    expect(row.subject).toContain("[Wish to Ship]");
    expect(row.bodyText).toContain(wish.title);
    expect(row.bodyText).toContain(`${getAppUrl()}/notifications`);
    expect(row.bodyText).not.toContain(tester.email);
    expect(row.dedupeKey).toBe(`notification:${row.dedupeKey.split(":")[1]}`);

    const provider = new MemoryEmailProvider();
    const now = new Date(Date.now() + 1000);
    const first = await processEmailOutbox({ provider, now, limit: 10 });
    expect(first).toEqual({ claimed: 1, sent: 1, retried: 0, failed: 0 });
    expect(provider.messages).toHaveLength(1);
    const message = provider.messages[0]!;
    expect(message.kind).toBe("notification");
    expect(message.to).toBe(tester.email);
    expect(message.subject).toBe(row.subject);
    expect(message.text).toContain(wish.title);
    expect(message.metadata).toEqual({
      outboxId: row.id,
      eventType: "tester_authorized",
    });

    const sent = await prisma.emailOutbox.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(sent.status).toBe("sent");
    expect(sent.attempts).toBe(1);
    expect(sent.sentAt).not.toBeNull();
    expect(sent.lastError).toBeNull();

    const second = await processEmailOutbox({
      provider,
      now: new Date(Date.now() + 5000),
    });
    expect(second.claimed).toBe(0);
    expect(provider.messages).toHaveLength(1);
  });

  it("retries with backoff, redacts recipient emails, and stops at max attempts", async () => {
    const owner = await fixture.identity("owner2");
    const verifier = await fixture.identity("verifier2");
    const builder = await fixture.identity("builder2");
    const tester = await fixture.identity("tester2");
    const prisma = getPrismaClient();

    const { wish, briefId } = await makeBuildReadyOpportunity(owner, verifier);
    await acceptApplication(owner, briefId, builder);
    const granted = await grantTester(owner.actor, wish.id, {
      userId: tester.actor.id,
    });
    expect(granted.status).toBe(201);

    const row = await prisma.emailOutbox.findFirstOrThrow({
      where: { recipientUserId: tester.actor.id },
    });
    const failingProvider: EmailProvider = {
      async send(message: EmailMessage) {
        throw new Error(
          `550 ${message.to} mailbox rejected ${"x".repeat(400)}`,
        );
      },
    };

    const now = new Date(Date.now() + 1000);
    const first = await processEmailOutbox({
      provider: failingProvider,
      now,
      limit: 10,
    });
    expect(first).toEqual({ claimed: 1, sent: 0, retried: 1, failed: 0 });
    const afterFirst = await prisma.emailOutbox.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(afterFirst.status).toBe("pending");
    expect(afterFirst.attempts).toBe(1);
    expect(afterFirst.lastError).toContain("[redacted-email]");
    expect(afterFirst.lastError).not.toContain(tester.email);
    expect(afterFirst.lastError!.length).toBeLessThanOrEqual(300);
    expect(afterFirst.nextAttemptAt.getTime()).toBe(now.getTime() + 60_000);

    // Not due yet: must not be claimed again.
    const early = await processEmailOutbox({
      provider: failingProvider,
      now: new Date(now.getTime() + 30_000),
      limit: 10,
    });
    expect(early.claimed).toBe(0);

    // Drive attempts 2..5 at each scheduled time until exhausted.
    let current = afterFirst;
    for (let attempt = 2; attempt <= 5; attempt += 1) {
      const due = new Date(current.nextAttemptAt.getTime());
      const result = await processEmailOutbox({
        provider: failingProvider,
        now: due,
        limit: 10,
      });
      expect(result.claimed).toBe(1);
      expect(result.failed).toBe(attempt === 5 ? 1 : 0);
      expect(result.retried).toBe(attempt === 5 ? 0 : 1);
      current = await prisma.emailOutbox.findUniqueOrThrow({
        where: { id: row.id },
      });
      expect(current.attempts).toBe(attempt);
      expect(current.status).toBe(attempt === 5 ? "failed" : "pending");
    }

    const later = await processEmailOutbox({
      provider: failingProvider,
      now: new Date(Date.now() + 24 * 60 * 60 * 1000),
      limit: 10,
    });
    expect(later.claimed).toBe(0);
  });

  it("skips drafts without a known recipient email", async () => {
    const prisma = getPrismaClient();
    const before = await prisma.emailOutbox.count();
    await prisma.$transaction(async (tx) => {
      await enqueueNotificationEmails(tx, [
        {
          notificationId: randomUUID(),
          recipientUserId: randomUUID(),
          eventType: "tester_authorized",
          title: "未知收件人",
          body: "不应入队。",
        },
      ]);
    });
    expect(await prisma.emailOutbox.count()).toBe(before);

    const user = await fixture.identity("nooutbox");
    await prisma.$transaction(async (tx) => {
      const created = await tx.notification.create({
        data: {
          recipientUserId: user.actor.id,
          eventType: "tester_authorized",
          title: "已知收件人",
          body: "应入队。",
        },
        select: { id: true },
      });
      await createNotifications(tx, []);
      await enqueueNotificationEmails(tx, [
        {
          notificationId: created.id,
          recipientUserId: user.actor.id,
          eventType: "tester_authorized",
          title: "已知收件人",
          body: "应入队。",
        },
      ]);
    });
    const queued = await prisma.emailOutbox.findFirst({
      where: { recipientUserId: user.actor.id },
    });
    expect(queued?.dedupeKey).toMatch(/^notification:/);
  });

  it("protects the internal worker route with EMAIL_WORKER_TOKEN", async () => {
    const originalToken = process.env.EMAIL_WORKER_TOKEN;
    try {
      delete process.env.EMAIL_WORKER_TOKEN;
      const disabled = await outboxWorkerRoute(
        apiRequest("/api/internal/email-outbox/process", { method: "POST" }),
      );
      expect(disabled.status).toBe(404);

      process.env.EMAIL_WORKER_TOKEN = "integration-worker-token-123456";
      const missing = await outboxWorkerRoute(
        apiRequest("/api/internal/email-outbox/process", { method: "POST" }),
      );
      expect(missing.status).toBe(401);

      const wrong = await outboxWorkerRoute(
        apiRequest("/api/internal/email-outbox/process", {
          method: "POST",
          headers: { "x-worker-token": "wrong-token-000000000000" },
        }),
      );
      expect(wrong.status).toBe(401);

      const ok = await outboxWorkerRoute(
        apiRequest("/api/internal/email-outbox/process", {
          method: "POST",
          headers: { "x-worker-token": "integration-worker-token-123456" },
        }),
      );
      expect(ok.status, await ok.clone().text()).toBe(200);
      const body = (await ok.json()) as {
        claimed: number;
        sent: number;
        retried: number;
        failed: number;
      };
      expect(body.claimed).toBe(body.sent + body.retried + body.failed);
    } finally {
      if (originalToken === undefined) {
        delete process.env.EMAIL_WORKER_TOKEN;
      } else {
        process.env.EMAIL_WORKER_TOKEN = originalToken;
      }
    }
  });
});

describe("M6 rate limiting and idempotency", () => {
  it("returns 429 RATE_LIMITED with no side effects and isolates actors", async () => {
    const owner = await fixture.identity("owner3");
    const verifier = await fixture.identity("verifier3");
    const builder = await fixture.identity("builder3");
    const tester = await fixture.identity("tester3");
    const applicant2 = await fixture.identity("applicant3");
    const prisma = getPrismaClient();

    const { wish, briefId } = await makeBuildReadyOpportunity(owner, verifier);
    const { projectId } = await acceptApplication(owner, briefId, builder);
    const granted = await grantTester(owner.actor, wish.id, {
      userId: tester.actor.id,
    });
    expect(granted.status).toBe(201);

    // --- application.create (limit 10/hour) ---
    await seedRateLimit(RATE_LIMITS.applicationCreate, applicant2.actor.id, 9);
    const appOk = await apply(applicant2.actor, briefId, {
      proposal: PROPOSAL,
    });
    expect(appOk.status, await appOk.clone().text()).toBe(201);
    const appsBefore = await prisma.buildApplication.count({
      where: { briefId },
    });
    const auditsBefore = await prisma.auditLog.count({
      where: { action: "build_application.submitted" },
    });
    const appLimited = await apply(applicant2.actor, briefId, {
      proposal: `${PROPOSAL} 补充说明。`,
    });
    expect(appLimited.status).toBe(429);
    const appError = await errorBody(appLimited);
    expect(appError.error.code).toBe("RATE_LIMITED");
    expect(
      (appError.error.details as { retryAfterSeconds: number })
        .retryAfterSeconds,
    ).toBeGreaterThanOrEqual(1);
    expect(appLimited.headers.get("retry-after")).toBeTruthy();
    expect(await prisma.buildApplication.count({ where: { briefId } })).toBe(
      appsBefore,
    );
    expect(
      await prisma.auditLog.count({
        where: { action: "build_application.submitted" },
      }),
    ).toBe(auditsBefore);

    // --- delivery.create (limit 10/hour) ---
    const delivery1 = await submitDelivery(
      builder.actor,
      projectId,
      validDeliveryBody(),
    );
    expect(delivery1.status, await delivery1.clone().text()).toBe(201);
    const deliveryId = (await delivery1.json()).delivery.id as string;
    const changes = await reviewDelivery(owner.actor, deliveryId, {
      decision: "request_changes",
      reviewNote: "请补充演示账号说明并重新提交交付。",
    });
    expect(changes.status, await changes.clone().text()).toBe(200);

    await seedRateLimit(RATE_LIMITS.deliveryCreate, builder.actor.id, 9);
    const deliveryOk = await submitDelivery(
      builder.actor,
      projectId,
      validDeliveryBody({
        summary: "已根据审核意见补充说明并重新提交交付物。",
      }),
    );
    expect(deliveryOk.status, await deliveryOk.clone().text()).toBe(201);
    const newDeliveryId = (await deliveryOk.json()).delivery.id as string;
    const deliveriesBefore = await prisma.delivery.count({
      where: { buildProjectId: projectId },
    });
    const deliveryLimited = await submitDelivery(
      builder.actor,
      projectId,
      validDeliveryBody({
        summary: "第三次提交应当被限流拦截，不产生新交付。",
      }),
    );
    expect(deliveryLimited.status).toBe(429);
    expect((await errorBody(deliveryLimited)).error.code).toBe("RATE_LIMITED");
    expect(
      await prisma.delivery.count({ where: { buildProjectId: projectId } }),
    ).toBe(deliveriesBefore);

    // --- feedback.create (limit 20/hour) ---
    await seedRateLimit(RATE_LIMITS.feedbackCreate, owner.actor.id, 19);
    const feedbackOk = await submitFeedback(
      owner.actor,
      newDeliveryId,
      validFeedbackBody(),
    );
    expect(feedbackOk.status, await feedbackOk.clone().text()).toBe(201);
    const feedbackBefore = await prisma.adoptionFeedback.count();
    const feedbackAuditsBefore = await prisma.auditLog.count({
      where: { action: "adoption_feedback.submitted" },
    });
    const outboxBefore = await prisma.emailOutbox.count();
    const notificationBefore = await prisma.notification.count();

    const feedbackLimited = await submitFeedback(
      owner.actor,
      newDeliveryId,
      validFeedbackBody({
        feedback: "第二次提交应被限流拦截且不产生任何副作用。",
      }),
    );
    expect(feedbackLimited.status).toBe(429);
    const feedbackError = await errorBody(feedbackLimited);
    expect(feedbackError.error.code).toBe("RATE_LIMITED");
    expect(
      (feedbackError.error.details as { retryAfterSeconds: number })
        .retryAfterSeconds,
    ).toBeGreaterThanOrEqual(1);
    expect(feedbackLimited.headers.get("retry-after")).toBeTruthy();
    expect(await prisma.adoptionFeedback.count()).toBe(feedbackBefore);
    expect(
      await prisma.auditLog.count({
        where: { action: "adoption_feedback.submitted" },
      }),
    ).toBe(feedbackAuditsBefore);
    expect(await prisma.emailOutbox.count()).toBe(outboxBefore);
    expect(await prisma.notification.count()).toBe(notificationBefore);

    // A different actor (tester) is not affected by the owner's bucket.
    const testerFeedback = await submitFeedback(
      tester.actor,
      newDeliveryId,
      validFeedbackBody({
        feedback: "测试者独立试用后确认核心问题已解决，愿意继续使用。",
      }),
    );
    expect(testerFeedback.status, await testerFeedback.clone().text()).toBe(
      201,
    );
  });

  it("replays idempotent creates without duplicate side effects and rejects conflicts", async () => {
    const owner = await fixture.identity("owner4");
    const verifier = await fixture.identity("verifier4");
    const builder = await fixture.identity("builder4");
    const prisma = getPrismaClient();

    const { briefId } = await makeBuildReadyOpportunity(owner, verifier);

    // ---- application ----
    const appKey = "idem-application-0001";
    const auditBase = await prisma.auditLog.count({
      where: { action: "build_application.submitted" },
    });
    const appFirst = await apply(
      builder.actor,
      briefId,
      { proposal: PROPOSAL },
      appKey,
    );
    expect(appFirst.status, await appFirst.clone().text()).toBe(201);
    const appId = (await appFirst.json()).application.id as string;
    expect(
      await prisma.auditLog.count({
        where: { action: "build_application.submitted" },
      }),
    ).toBe(auditBase + 1);

    const appReplay = await apply(
      builder.actor,
      briefId,
      { proposal: PROPOSAL },
      appKey,
    );
    expect(appReplay.status).toBe(201);
    expect((await appReplay.json()).application.id).toBe(appId);
    expect(await prisma.buildApplication.count({ where: { briefId } })).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { action: "build_application.submitted" },
      }),
    ).toBe(auditBase + 1);

    const appConflict = await apply(
      builder.actor,
      briefId,
      { proposal: `${PROPOSAL}（不同内容）` },
      appKey,
    );
    expect(appConflict.status).toBe(409);
    expect((await errorBody(appConflict)).error.code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );
    expect(await prisma.buildApplication.count({ where: { briefId } })).toBe(1);

    const appInvalid = await apply(
      builder.actor,
      briefId,
      { proposal: PROPOSAL },
      "k".repeat(129),
    );
    expect(appInvalid.status).toBe(400);
    const invalidError = await errorBody(appInvalid);
    expect(invalidError.error.code).toBe("VALIDATION_ERROR");
    expect(
      (invalidError.error.details as { fields?: Record<string, unknown> })
        .fields?.["Idempotency-Key"],
    ).toBeTruthy();

    // ---- delivery ----
    const accepted = await decide(owner.actor, briefId, appId, {
      decision: "accept",
    });
    expect(accepted.status).toBe(200);
    const projectId = (await accepted.json()).project.id as string;

    const deliveryKey = "idem-delivery-0001";
    const deliveryAuditBase = await prisma.auditLog.count({
      where: { action: "delivery.submitted" },
    });
    const deliveryOutboxBase = await prisma.emailOutbox.count();
    const deliveryFirst = await submitDelivery(
      builder.actor,
      projectId,
      validDeliveryBody(),
      deliveryKey,
    );
    expect(deliveryFirst.status, await deliveryFirst.clone().text()).toBe(201);
    const deliveryId = (await deliveryFirst.json()).delivery.id as string;
    const afterDelivery = {
      deliveries: await prisma.delivery.count({
        where: { buildProjectId: projectId },
      }),
      audits: await prisma.auditLog.count({
        where: { action: "delivery.submitted" },
      }),
      outbox: await prisma.emailOutbox.count(),
      notifications: await prisma.notification.count(),
    };
    expect(afterDelivery.deliveries).toBe(1);
    expect(afterDelivery.audits).toBe(deliveryAuditBase + 1);
    expect(afterDelivery.outbox).toBeGreaterThan(deliveryOutboxBase);

    const deliveryReplay = await submitDelivery(
      builder.actor,
      projectId,
      validDeliveryBody(),
      deliveryKey,
    );
    expect(deliveryReplay.status).toBe(201);
    expect((await deliveryReplay.json()).delivery.id).toBe(deliveryId);
    expect(
      await prisma.delivery.count({ where: { buildProjectId: projectId } }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { action: "delivery.submitted" } }),
    ).toBe(afterDelivery.audits);
    expect(await prisma.emailOutbox.count()).toBe(afterDelivery.outbox);
    expect(await prisma.notification.count()).toBe(afterDelivery.notifications);

    const deliveryConflict = await submitDelivery(
      builder.actor,
      projectId,
      validDeliveryBody({
        summary:
          "这是不同的交付说明内容，长度足够，应当触发幂等冲突而不是校验失败。",
      }),
      deliveryKey,
    );
    expect(deliveryConflict.status).toBe(409);
    expect((await errorBody(deliveryConflict)).error.code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );

    const deliveryInvalid = await submitDelivery(
      builder.actor,
      projectId,
      validDeliveryBody(),
      "   ",
    );
    expect(deliveryInvalid.status).toBe(400);

    // ---- feedback ----
    const feedbackKey = "idem-feedback-0001";
    await seedRateLimit(RATE_LIMITS.feedbackCreate, owner.actor.id, 19);
    const feedbackFirst = await submitFeedback(
      owner.actor,
      deliveryId,
      validFeedbackBody(),
      feedbackKey,
    );
    expect(feedbackFirst.status, await feedbackFirst.clone().text()).toBe(201);
    const feedbackId = (await feedbackFirst.json()).feedback.id as string;
    const afterFeedback = {
      feedback: await prisma.adoptionFeedback.count(),
      audits: await prisma.auditLog.count({
        where: { action: "adoption_feedback.submitted" },
      }),
    };

    const feedbackReplay = await submitFeedback(
      owner.actor,
      deliveryId,
      validFeedbackBody(),
      feedbackKey,
    );
    expect(feedbackReplay.status, await feedbackReplay.clone().text()).toBe(
      201,
    );
    expect((await feedbackReplay.json()).feedback.id).toBe(feedbackId);
    expect(await prisma.adoptionFeedback.count()).toBe(afterFeedback.feedback);
    expect(
      await prisma.auditLog.count({
        where: { action: "adoption_feedback.submitted" },
      }),
    ).toBe(afterFeedback.audits);

    const feedbackConflict = await submitFeedback(
      owner.actor,
      deliveryId,
      validFeedbackBody({ feedback: "不同的反馈内容，应当触发幂等冲突。" }),
      feedbackKey,
    );
    expect(feedbackConflict.status).toBe(409);
    expect((await errorBody(feedbackConflict)).error.code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );

    const feedbackInvalid = await submitFeedback(
      owner.actor,
      deliveryId,
      validFeedbackBody(),
      "k".repeat(129),
    );
    expect(feedbackInvalid.status).toBe(400);

    // Replay did not consume the 20th quota slot; a fresh key now hits 429.
    const feedbackOver = await submitFeedback(
      owner.actor,
      deliveryId,
      validFeedbackBody({
        feedback: "新 key 的新反馈，应因限流被拒绝而不是重复。",
      }),
      "idem-feedback-0002",
    );
    expect(feedbackOver.status).toBe(429);
    expect((await errorBody(feedbackOver)).error.code).toBe("RATE_LIMITED");
  });
});
