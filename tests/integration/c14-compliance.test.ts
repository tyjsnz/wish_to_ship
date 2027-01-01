import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { POST as outboxWorkerRoute } from "@/app/api/internal/email-outbox/process/route";
import { POST as retentionRoute } from "@/app/api/internal/retention/cleanup/route";
import { GET as exportRoute } from "@/app/api/v1/account/export/route";
import { POST as deleteRoute } from "@/app/api/v1/account/delete/route";
import { getPrismaClient, disconnectPrisma } from "@/lib/db/prisma";
import { RATE_LIMITS, rateLimitBucketKey } from "@/lib/http/rate-limit";
import { RETENTION_DAYS, retentionCutoff } from "@/lib/legal/retention";
import { ensureAppUserForAuthUser } from "@/modules/auth/identity";
import type { Actor } from "@/modules/auth/types";
import { runRetentionCleanup } from "@/modules/ops/retention-service";
import { IntegrationFixture } from "../support/integration-fixtures";

// 2027-01-01 C-14 (ADR-0009): real-PostgreSQL coverage for account data
// export, self-service account deletion/anonymization, retention cleanup and
// the token-protected retention worker route.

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

async function errorBody(response: Response) {
  return (await response.json()) as {
    error: { code: string; details?: Record<string, unknown> };
  };
}

async function createWishFor(actor: Actor, title: string) {
  const prisma = getPrismaClient();
  const suffix = randomUUID().slice(0, 8);
  return prisma.wish.create({
    data: {
      publicRef: `W-${suffix.toUpperCase()}`,
      slug: `c14${randomUUID().replace(/-/g, "").slice(0, 15)}`,
      title,
      problemStatement:
        "C-14 测试需求的问题描述：需要一个足够长的字段以通过 wishes_problem_statement_check 约束（20 到 10000 字符）。",
      targetUser: "C-14 测试目标用户",
      usageScenario: "C-14 测试使用场景。",
      occurrenceFrequency: "daily",
      currentSolution: "目前用表格手工处理。",
      visibility: "public",
      status: "submitted",
      ownerUserId: actor.id,
      publicConsentAt: new Date(),
    },
  });
}

async function seedRateLimit(
  policy: (typeof RATE_LIMITS)[keyof typeof RATE_LIMITS],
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

describe("C-14 account data export", () => {
  it("exports only the actor's own data as a JSON attachment and audits the export", async () => {
    const actor = await fixture.identity("c14export");
    const other = await fixture.identity("c14other");
    const prisma = getPrismaClient();

    const otherWorkspace = await prisma.workspace.create({
      data: {
        slug: `c14ws-${randomUUID().slice(0, 8)}`,
        name: "C-14 共享工作区",
        ownerUserId: other.actor.id,
      },
      select: { id: true, slug: true },
    });
    await prisma.workspaceMembership.create({
      data: {
        workspaceId: otherWorkspace.id,
        userId: actor.actor.id,
        role: "member",
      },
    });

    const ownWish = await createWishFor(
      actor.actor,
      `C-14 导出主体需求 ${randomUUID().slice(0, 6)}`,
    );
    const otherWish = await createWishFor(
      other.actor,
      `C-14 他人机密需求 ${randomUUID().slice(0, 6)}`,
    );
    await prisma.evidence.create({
      data: {
        wishId: ownWish.id,
        actorUserId: actor.actor.id,
        evidenceType: "workflow_data",
        summary: "C-14 导出证据摘要",
        payload: {},
        consentScope: "private",
        verificationStatus: "unverified",
        sourceLabel: "C-14 访谈",
      },
    });
    await prisma.notification.create({
      data: {
        recipientUserId: actor.actor.id,
        eventType: "tester_authorized",
        title: "C-14 站内通知标题",
        body: "C-14 站内通知正文",
      },
    });
    await prisma.emailOutbox.create({
      data: {
        eventType: "tester_authorized",
        recipientUserId: actor.actor.id,
        recipientEmail: actor.email,
        subject: "[Wish to Ship] C-14 导出邮件",
        bodyText: "C-14 导出邮件正文",
        dedupeKey: `notification:${randomUUID()}`,
      },
    });
    await prisma.notification.create({
      data: {
        recipientUserId: other.actor.id,
        eventType: "tester_authorized",
        title: "C-14 他人私密通知",
        body: "不应出现在导出中",
      },
    });

    authState.actor = actor.actor;
    const response = await exportRoute(
      apiRequest("/api/v1/account/export", {
        method: "GET",
        headers: { "x-request-id": "c14-export-request" },
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="wish-to-ship-export-\d{4}-\d{2}-\d{2}\.json"$/,
    );

    const text = await response.text();
    expect(text).toContain(actor.email);
    expect(text).toContain(ownWish.title);
    expect(text).toContain("C-14 导出证据摘要");
    expect(text).toContain("C-14 站内通知标题");
    expect(text).toContain("[Wish to Ship] C-14 导出邮件");
    expect(text).toContain(otherWorkspace.slug);

    // Other users' personal data and content must never leak into the export.
    expect(text).not.toContain(other.email);
    expect(text).not.toContain(otherWish.title);
    expect(text).not.toContain("C-14 他人私密通知");
    expect(text).not.toContain("authSubject");
    expect(text).not.toContain("sessionToken");
    // Rate-limit counters and idempotency material are internal.
    expect(text).not.toContain("rate_limit");
    expect(text).not.toContain("keyHash");

    const data = JSON.parse(text) as {
      formatVersion: string;
      exportedAt: string;
      account: { email: string; displayName: string };
      workspaces: {
        memberships: Array<{ workspaceSlug: string; role: string }>;
      };
      wishes: Array<{ publicRef: string; title: string }>;
      evidence: Array<{ summary: string }>;
      notifications: Array<{ title: string }>;
      emailOutbox: Array<{ subject: string }>;
      auditEvents: Array<{ action: string }>;
    };
    expect(data.formatVersion).toBe("1.0");
    expect(Number.isNaN(Date.parse(data.exportedAt))).toBe(false);
    expect(data.account.email).toBe(actor.email);
    expect(data.workspaces.memberships).toContainEqual(
      expect.objectContaining({
        workspaceSlug: otherWorkspace.slug,
        role: "member",
      }),
    );
    expect(data.wishes.map((wish) => wish.publicRef)).toContain(
      ownWish.publicRef,
    );
    expect(data.evidence.map((row) => row.summary)).toContain(
      "C-14 导出证据摘要",
    );
    expect(data.notifications.map((row) => row.title)).toContain(
      "C-14 站内通知标题",
    );
    expect(data.emailOutbox.map((row) => row.subject)).toContain(
      "[Wish to Ship] C-14 导出邮件",
    );

    const audit = await prisma.auditLog.findFirst({
      where: {
        actorUserId: actor.actor.id,
        action: "account.data_exported",
        entityType: "account",
      },
    });
    expect(audit).not.toBeNull();
    expect(audit?.requestId).toBe("c14-export-request");

    await prisma.workspaceMembership.deleteMany({
      where: { workspaceId: otherWorkspace.id },
    });
    await prisma.workspace.delete({ where: { id: otherWorkspace.id } });
  });

  it("requires authentication", async () => {
    authState.actor = null;
    const response = await exportRoute(
      apiRequest("/api/v1/account/export", { method: "GET" }),
    );
    expect(response.status).toBe(401);
    const body = await errorBody(response);
    expect(body.error.code).toBe("AUTHENTICATION_REQUIRED");
  });

  it("rate limits exports to 5 per hour without extra audit rows", async () => {
    const actor = await fixture.identity("c14exportlimit");
    const prisma = getPrismaClient();
    await seedRateLimit(
      RATE_LIMITS.accountExport,
      actor.actor.id,
      RATE_LIMITS.accountExport.limit,
    );
    authState.actor = actor.actor;
    const response = await exportRoute(
      apiRequest("/api/v1/account/export", { method: "GET" }),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBeTruthy();
    const body = await errorBody(response);
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(
      await prisma.auditLog.count({
        where: {
          actorUserId: actor.actor.id,
          action: "account.data_exported",
        },
      }),
    ).toBe(0);
  });
});

describe("C-14 self-service account deletion", () => {
  it("rejects a mismatched confirmation email and blocks owners of shared workspaces", async () => {
    const owner = await fixture.identity("c14delowner");
    const other = await fixture.identity("c14delmember");
    const prisma = getPrismaClient();

    const workspace = await prisma.workspace.create({
      data: {
        slug: `c14shared-${randomUUID().slice(0, 8)}`,
        name: "共享工作区阻塞测试",
        ownerUserId: owner.actor.id,
      },
      select: { id: true, slug: true },
    });
    await prisma.workspaceMembership.create({
      data: {
        workspaceId: workspace.id,
        userId: owner.actor.id,
        role: "owner",
      },
    });
    await prisma.workspaceMembership.create({
      data: {
        workspaceId: workspace.id,
        userId: other.actor.id,
        role: "member",
      },
    });

    authState.actor = owner.actor;
    const mismatch = await deleteRoute(
      apiRequest("/api/v1/account/delete", {
        method: "POST",
        body: { confirmEmail: "someone-else@example.test" },
      }),
    );
    expect(mismatch.status).toBe(400);
    const mismatchBody = await errorBody(mismatch);
    expect(mismatchBody.error.code).toBe("VALIDATION_ERROR");
    expect(
      (mismatchBody.error.details as { fields?: Record<string, string[]> })
        .fields?.confirmEmail,
    ).toBeTruthy();

    const blocked = await deleteRoute(
      apiRequest("/api/v1/account/delete", {
        method: "POST",
        body: { confirmEmail: owner.email },
      }),
    );
    expect(blocked.status).toBe(409);
    const blockedBody = await errorBody(blocked);
    expect(blockedBody.error.code).toBe("ACCOUNT_DELETION_BLOCKED");
    expect(blockedBody.error.details).toMatchObject({
      workspaces: [{ slug: workspace.slug, name: "共享工作区阻塞测试" }],
    });

    const stillActive = await prisma.appUser.findUnique({
      where: { id: owner.actor.id },
      select: { email: true, deletedAt: true },
    });
    expect(stillActive).toEqual({ email: owner.email, deletedAt: null });
    expect(
      await prisma.workspaceMembership.count({
        where: { workspaceId: workspace.id },
      }),
    ).toBe(2);
  });

  it("anonymizes the account, removes credentials and lets the email sign up fresh", async () => {
    const actor = await fixture.identity("c14delete");
    const prisma = getPrismaClient();

    const workspace = await prisma.workspace.create({
      data: {
        slug: `c14solo-${randomUUID().slice(0, 8)}`,
        name: "个人工作区",
        ownerUserId: actor.actor.id,
      },
      select: { id: true },
    });
    await prisma.workspaceMembership.create({
      data: {
        workspaceId: workspace.id,
        userId: actor.actor.id,
        role: "owner",
      },
    });
    const invitation = await prisma.workspaceInvitation.create({
      data: {
        workspaceId: workspace.id,
        invitedEmail: "invitee-c14@example.test",
        invitedBy: actor.actor.id,
        role: "member",
        tokenHash: randomBytes(32).toString("hex"),
        status: "pending",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      select: { id: true },
    });
    const wish = await createWishFor(actor.actor, "注销后保留的匿名需求");
    await prisma.notification.create({
      data: {
        recipientUserId: actor.actor.id,
        eventType: "feedback_submitted",
        title: "注销前通知",
        body: "将被删除",
      },
    });
    await prisma.emailOutbox.create({
      data: {
        eventType: "feedback_submitted",
        recipientUserId: actor.actor.id,
        recipientEmail: actor.email,
        subject: "[Wish to Ship] 注销前邮件",
        bodyText: "将被删除",
        dedupeKey: `notification:${randomUUID()}`,
      },
    });
    const sessionToken = `c14-session-${randomUUID()}`;
    await prisma.session.create({
      data: {
        sessionToken,
        userId: actor.authUserId,
        expires: new Date(Date.now() + 86_400_000),
      },
    });

    authState.actor = actor.actor;
    const response = await deleteRoute(
      apiRequest("/api/v1/account/delete", {
        method: "POST",
        // Confirmation is case-insensitive.
        body: { confirmEmail: actor.email.toUpperCase() },
      }),
    );
    expect(response.status, await response.clone().text()).toBe(200);
    expect(await response.json()).toEqual({ deleted: true });

    const appUser = await prisma.appUser.findUnique({
      where: { id: actor.actor.id },
      select: {
        email: true,
        displayName: true,
        avatarUrl: true,
        bio: true,
        isPlatformModerator: true,
        deletedAt: true,
      },
    });
    expect(appUser?.deletedAt).not.toBeNull();
    expect(appUser?.email).toMatch(/^deleted\+[0-9a-f-]{36}@deleted\.invalid$/);
    expect(appUser?.email).not.toBe(actor.email);
    expect(appUser?.displayName).toBe("已注销用户");
    expect(appUser?.avatarUrl).toBeNull();
    expect(appUser?.bio).toBeNull();
    expect(appUser?.isPlatformModerator).toBe(false);

    const authUser = await prisma.user.findUnique({
      where: { id: actor.authUserId },
      select: { email: true, name: true, image: true, emailVerified: true },
    });
    expect(authUser).toEqual({
      email: null,
      name: null,
      image: null,
      emailVerified: null,
    });
    expect(
      await prisma.session.count({ where: { userId: actor.authUserId } }),
    ).toBe(0);

    expect(
      await prisma.workspaceMembership.count({
        where: { userId: actor.actor.id },
      }),
    ).toBe(0);
    expect(
      await prisma.notification.count({
        where: { recipientUserId: actor.actor.id },
      }),
    ).toBe(0);
    expect(
      await prisma.emailOutbox.count({
        where: { recipientUserId: actor.actor.id },
      }),
    ).toBe(0);
    expect(
      (
        await prisma.workspaceInvitation.findUnique({
          where: { id: invitation.id },
          select: { status: true },
        })
      )?.status,
    ).toBe("revoked");
    expect(
      await prisma.wish.findUnique({
        where: { id: wish.id },
        select: { ownerUserId: true, title: true },
      }),
    ).toEqual({ ownerUserId: actor.actor.id, title: "注销后保留的匿名需求" });

    const audit = await prisma.auditLog.findFirst({
      where: {
        actorUserId: actor.actor.id,
        action: "account.deleted",
        entityType: "account",
      },
    });
    expect(audit).not.toBeNull();
    expect(JSON.stringify(audit?.changeSummary)).not.toContain(actor.email);
    expect(JSON.stringify(audit?.changeSummary)).toContain("anonymized");

    // A stale actor object can no longer export data.
    authState.actor = actor.actor;
    const afterExport = await exportRoute(
      apiRequest("/api/v1/account/export", { method: "GET" }),
    );
    expect(afterExport.status).toBe(401);

    // The original email can register a brand-new, unrelated account.
    const newAuthUserId = `c14-new-${randomUUID().slice(0, 12)}`;
    await prisma.user.create({
      data: { id: newAuthUserId, email: actor.email },
    });
    try {
      const freshActor = await ensureAppUserForAuthUser({
        id: newAuthUserId,
        email: actor.email,
      });
      expect(freshActor.id).not.toBe(actor.actor.id);
      expect(freshActor.email).toBe(actor.email);
      expect(freshActor.displayName).not.toBe("已注销用户");
      const freshWishes = await prisma.wish.count({
        where: { ownerUserId: freshActor.id },
      });
      expect(freshWishes).toBe(0);
      await prisma.appUser.delete({ where: { id: freshActor.id } });
    } finally {
      await prisma.user.deleteMany({ where: { id: newAuthUserId } });
    }
  });

  it("rate limits deletions to 3 per hour with no side effects", async () => {
    const actor = await fixture.identity("c14dellimit");
    const prisma = getPrismaClient();
    await seedRateLimit(
      RATE_LIMITS.accountDelete,
      actor.actor.id,
      RATE_LIMITS.accountDelete.limit,
    );
    authState.actor = actor.actor;
    const response = await deleteRoute(
      apiRequest("/api/v1/account/delete", {
        method: "POST",
        body: { confirmEmail: actor.email },
      }),
    );
    expect(response.status).toBe(429);
    const body = await errorBody(response);
    expect(body.error.code).toBe("RATE_LIMITED");
    const stillActive = await prisma.appUser.findUnique({
      where: { id: actor.actor.id },
      select: { email: true, deletedAt: true },
    });
    expect(stillActive).toEqual({ email: actor.email, deletedAt: null });
  });
});

describe("C-14 retention cleanup", () => {
  it("deletes rows older than each retention period while keeping fresh and pending rows", async () => {
    const actor = await fixture.identity("c14retention");
    const prisma = getPrismaClient();
    const now = new Date("2028-06-01T00:00:00.000Z");

    const notificationCutoff = retentionCutoff(
      now,
      RETENTION_DAYS.notifications,
    );
    const outboxCutoff = retentionCutoff(now, RETENTION_DAYS.emailOutbox);
    const idempotencyCutoff = retentionCutoff(
      now,
      RETENTION_DAYS.idempotencyKeys,
    );

    const oldNotification = await prisma.notification.create({
      data: {
        recipientUserId: actor.actor.id,
        eventType: "tester_authorized",
        title: "C-14 过期通知",
        body: "过期",
        createdAt: new Date(notificationCutoff.getTime() - 1000),
      },
      select: { id: true },
    });
    const freshNotification = await prisma.notification.create({
      data: {
        recipientUserId: actor.actor.id,
        eventType: "tester_authorized",
        title: "C-14 新通知",
        body: "保留",
        createdAt: now,
      },
      select: { id: true },
    });

    const oldSent = await prisma.emailOutbox.create({
      data: {
        eventType: "tester_authorized",
        recipientUserId: actor.actor.id,
        recipientEmail: actor.email,
        subject: "过期已发送",
        bodyText: "过期",
        status: "sent",
        sentAt: new Date(outboxCutoff.getTime() - 2000),
        dedupeKey: `notification:${randomUUID()}`,
      },
      select: { id: true },
    });
    const oldFailed = await prisma.emailOutbox.create({
      data: {
        eventType: "tester_authorized",
        recipientUserId: actor.actor.id,
        recipientEmail: actor.email,
        subject: "过期失败",
        bodyText: "过期",
        status: "failed",
        dedupeKey: `notification:${randomUUID()}`,
      },
      select: { id: true },
    });
    const oldPending = await prisma.emailOutbox.create({
      data: {
        eventType: "tester_authorized",
        recipientUserId: actor.actor.id,
        recipientEmail: actor.email,
        subject: "过期待发送",
        bodyText: "待发送不得删除",
        status: "pending",
        dedupeKey: `notification:${randomUUID()}`,
      },
      select: { id: true },
    });
    const freshSent = await prisma.emailOutbox.create({
      data: {
        eventType: "tester_authorized",
        recipientUserId: actor.actor.id,
        recipientEmail: actor.email,
        subject: "新已发送",
        bodyText: "保留",
        status: "sent",
        sentAt: now,
        dedupeKey: `notification:${randomUUID()}`,
      },
      select: { id: true },
    });
    for (const id of [oldSent.id, oldFailed.id, oldPending.id]) {
      await prisma.$executeRaw`
        UPDATE "email_outbox"
        SET "updated_at" = ${new Date(outboxCutoff.getTime() - 1000)}
        WHERE "id" = ${id}::uuid
      `;
    }
    // Keep the fresh row relative to the fixed clock used by this test.
    await prisma.$executeRaw`
      UPDATE "email_outbox"
      SET "updated_at" = ${now}
      WHERE "id" = ${freshSent.id}::uuid
    `;

    const wish = await createWishFor(actor.actor, "C-14 保留清理测试需求");
    const oldIdempotency = await prisma.idempotencyKey.create({
      data: {
        actorUserId: actor.actor.id,
        scope: "c14.retention",
        keyHash: randomBytes(32).toString("hex"),
        requestHash: randomBytes(32).toString("hex"),
        wishId: wish.id,
        createdAt: new Date(idempotencyCutoff.getTime() - 1000),
      },
      select: { id: true },
    });
    const freshIdempotency = await prisma.idempotencyKey.create({
      data: {
        actorUserId: actor.actor.id,
        scope: "c14.retention",
        keyHash: randomBytes(32).toString("hex"),
        requestHash: randomBytes(32).toString("hex"),
        wishId: wish.id,
        createdAt: now,
      },
      select: { id: true },
    });

    const oldAudit = await prisma.auditLog.create({
      data: {
        actorUserId: actor.actor.id,
        action: "c14.retention.old",
        entityType: "account",
        entityId: actor.actor.id,
        changeSummary: {},
        createdAt: new Date("2025-01-01T00:00:00.000Z"),
      },
      select: { id: true },
    });
    const freshAudit = await prisma.auditLog.create({
      data: {
        actorUserId: actor.actor.id,
        action: "c14.retention.fresh",
        entityType: "account",
        entityId: actor.actor.id,
        changeSummary: {},
        createdAt: now,
      },
      select: { id: true },
    });

    const oldWindowStart = new Date(
      retentionCutoff(now, RETENTION_DAYS.rateLimitCounters).getTime() - 60_000,
    );
    const oldBucketKey = `c14.retention.old:${actor.actor.id}`;
    const freshBucketKey = `c14.retention.fresh:${actor.actor.id}`;
    await prisma.$executeRaw`
      INSERT INTO "rate_limit_counters" ("bucket_key", "window_start", "count", "updated_at")
      VALUES (${oldBucketKey}, ${oldWindowStart}, 1, NOW())
    `;
    await prisma.$executeRaw`
      INSERT INTO "rate_limit_counters" ("bucket_key", "window_start", "count", "updated_at")
      VALUES (${freshBucketKey}, ${now}, 1, NOW())
    `;

    const result = await runRetentionCleanup({ now });
    expect(result.cutoffAt).toBe(now.toISOString());
    expect(result.deleted.notifications).toBeGreaterThanOrEqual(1);
    expect(result.deleted.emailOutbox).toBeGreaterThanOrEqual(2);
    expect(result.deleted.idempotencyKeys).toBeGreaterThanOrEqual(1);
    expect(result.deleted.rateLimitCounters).toBeGreaterThanOrEqual(1);
    expect(result.deleted.auditLogs).toBeGreaterThanOrEqual(1);

    expect(
      await prisma.notification.findUnique({
        where: { id: oldNotification.id },
      }),
    ).toBeNull();
    expect(
      await prisma.notification.findUnique({
        where: { id: freshNotification.id },
      }),
    ).not.toBeNull();

    expect(
      await prisma.emailOutbox.findUnique({ where: { id: oldSent.id } }),
    ).toBeNull();
    expect(
      await prisma.emailOutbox.findUnique({ where: { id: oldFailed.id } }),
    ).toBeNull();
    expect(
      await prisma.emailOutbox.findUnique({ where: { id: oldPending.id } }),
    ).not.toBeNull();
    expect(
      await prisma.emailOutbox.findUnique({ where: { id: freshSent.id } }),
    ).not.toBeNull();

    expect(
      await prisma.idempotencyKey.findUnique({
        where: { id: oldIdempotency.id },
      }),
    ).toBeNull();
    expect(
      await prisma.idempotencyKey.findUnique({
        where: { id: freshIdempotency.id },
      }),
    ).not.toBeNull();

    expect(
      await prisma.auditLog.findUnique({ where: { id: oldAudit.id } }),
    ).toBeNull();
    expect(
      await prisma.auditLog.findUnique({ where: { id: freshAudit.id } }),
    ).not.toBeNull();

    const remainingRateRows = await prisma.$queryRaw<
      Array<{ bucket_key: string }>
    >`SELECT "bucket_key" FROM "rate_limit_counters"
      WHERE "bucket_key" IN (${oldBucketKey}, ${freshBucketKey})`;
    expect(remainingRateRows.map((row) => row.bucket_key)).toEqual([
      freshBucketKey,
    ]);
  });

  it("protects the internal retention route with EMAIL_WORKER_TOKEN and keeps outbox worker working", async () => {
    const originalToken = process.env.EMAIL_WORKER_TOKEN;
    try {
      delete process.env.EMAIL_WORKER_TOKEN;
      const disabled = await retentionRoute(
        apiRequest("/api/internal/retention/cleanup", { method: "POST" }),
      );
      expect(disabled.status).toBe(404);
      expect((await errorBody(disabled)).error.code).toBe("NOT_FOUND");

      process.env.EMAIL_WORKER_TOKEN = "integration-worker-token-123456";
      const missing = await retentionRoute(
        apiRequest("/api/internal/retention/cleanup", { method: "POST" }),
      );
      expect(missing.status).toBe(401);
      expect((await errorBody(missing)).error.code).toBe("WORKER_UNAUTHORIZED");

      const wrong = await retentionRoute(
        apiRequest("/api/internal/retention/cleanup", {
          method: "POST",
          headers: { "x-worker-token": "wrong-token-000000000000" },
        }),
      );
      expect(wrong.status).toBe(401);

      const ok = await retentionRoute(
        apiRequest("/api/internal/retention/cleanup", {
          method: "POST",
          headers: { "x-worker-token": "integration-worker-token-123456" },
        }),
      );
      expect(ok.status, await ok.clone().text()).toBe(200);
      const body = (await ok.json()) as {
        deleted: Record<string, number>;
        cutoffAt: string;
      };
      expect(Number.isNaN(Date.parse(body.cutoffAt))).toBe(false);
      for (const key of [
        "notifications",
        "emailOutbox",
        "idempotencyKeys",
        "rateLimitCounters",
        "auditLogs",
      ]) {
        expect(typeof body.deleted[key]).toBe("number");
      }

      // Shared helper must not regress the outbox worker route.
      const outboxOk = await outboxWorkerRoute(
        apiRequest("/api/internal/email-outbox/process", {
          method: "POST",
          headers: { "x-worker-token": "integration-worker-token-123456" },
        }),
      );
      expect(outboxOk.status, await outboxOk.clone().text()).toBe(200);
      const outboxBody = (await outboxOk.json()) as {
        claimed: number;
        sent: number;
        retried: number;
        failed: number;
      };
      expect(outboxBody.claimed).toBe(
        outboxBody.sent + outboxBody.retried + outboxBody.failed,
      );
    } finally {
      if (originalToken === undefined) {
        delete process.env.EMAIL_WORKER_TOKEN;
      } else {
        process.env.EMAIL_WORKER_TOKEN = originalToken;
      }
    }
  });
});
