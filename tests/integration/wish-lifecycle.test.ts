import { randomUUID } from "node:crypto";

import { afterAll, afterEach, describe, expect, it } from "vitest";

import { AppError } from "@/lib/http/errors";
import { parseInput } from "@/lib/http/validation";
import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";
import { createWorkspace } from "@/modules/workspace/application/workspace-service";
import {
  getPublicWishBySlug,
  listPublicWishes,
} from "@/modules/wish/application/wish-queries";
import {
  archiveWish,
  changeWishVisibility,
  createWish,
  updateWishContent,
} from "@/modules/wish/application/wish-service";
import { WISH_CREATE_RATE_LIMIT_PER_HOUR } from "@/modules/wish/constants";
import {
  publicWishQuerySchema,
  wishCreateSchema,
} from "@/modules/wish/validation";
import {
  IntegrationFixture,
  uniqueSlug,
} from "../support/integration-fixtures";

// 2026-12-30 M2: real-PostgreSQL lifecycle, consent, idempotency, rate limit and concurrency tests.

const fixture = new IntegrationFixture();

afterEach(async () => {
  await fixture.cleanup();
});

afterAll(async () => {
  await fixture.cleanup();
  await disconnectPrisma();
});

function makeCreateInput(overrides: Record<string, unknown> = {}) {
  return parseInput(wishCreateSchema, {
    title: "自动汇总每周销售数据到报表",
    problemStatement:
      "团队每周需要花数小时手动复制多个表格里的销售数据并核对差异。",
    targetUser: "电商运营主管",
    usageScenario: "每周一上午汇总上周各平台订单数据并生成汇总表。",
    occurrenceFrequency: "weekly",
    currentSolution: "目前没有解决办法",
    visibility: "private",
    tags: ["报表"],
    ...overrides,
  });
}

async function expectAppError(
  promise: Promise<unknown>,
  status: number,
  code: string,
): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    const appError = error as AppError;
    expect(appError.status).toBe(status);
    expect(appError.code).toBe(code);
    return appError;
  }
  throw new Error(`Expected AppError ${status} ${code}`);
}

describe("wish lifecycle with real PostgreSQL (M2)", () => {
  it("creates a submitted wish with initial status history and transactional audit", async () => {
    const owner = await fixture.identity("m2creator");
    const { wish, replayed } = await createWish(
      owner.actor,
      makeCreateInput({
        categoryKey: "reporting_analytics",
        tags: ["报表", "自动化"],
      }),
      { requestId: "req-m2-create-1" },
    );

    expect(replayed).toBe(false);
    expect(wish.status).toBe("submitted");
    expect(wish.visibility).toBe("private");
    expect(wish.publicConsentAt).toBeNull();
    expect(wish.ownerUserId).toBe(owner.actor.id);
    expect(wish.categoryLabel).toBe("报表与分析");
    expect(wish.tags).toEqual(["报表", "自动化"]);

    const prisma = getPrismaClient();
    const history = await prisma.wishStatusHistory.findMany({
      where: { wishId: wish.id },
    });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      fromStatus: null,
      toStatus: "submitted",
      actorUserId: owner.actor.id,
    });

    const audits = await prisma.auditLog.findMany({
      where: { entityType: "wish", entityId: wish.id },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: "wish.created",
      actorUserId: owner.actor.id,
      workspaceId: null,
      requestId: "req-m2-create-1",
    });
    expect(JSON.stringify(audits[0]?.changeSummary)).not.toContain(
      "团队每周需要花数小时",
    );
  });

  it("enforces database CHECK invariants for consent, archive and currentSolution", async () => {
    const owner = await fixture.identity("m2check");
    const prisma = getPrismaClient();
    const ref = () =>
      `W-${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
    const slug = () => randomUUID().replace(/-/g, "").slice(0, 18);
    // Parameterized inserts to avoid quoting assumptions.
    const insertRaw = (
      visibility: string,
      status: string,
      consentSql: string,
      archivedSql: string,
      solution: string,
    ) =>
      prisma.$executeRawUnsafe(
        `INSERT INTO "wishes" ("public_ref", "slug", "title", "problem_statement", "target_user", "usage_scenario", "occurrence_frequency", "current_solution", "tags", "visibility", "status", "owner_user_id", "public_consent_at", "archived_at")
         VALUES ($1, $2, '有效标题长度测试', '这是一段满足长度要求的问题描述内容用于测试约束。', '目标用户群体', '每周使用这个场景来测试数据库约束', 'weekly', $3, ARRAY[]::text[], $4, $5, $6::uuid, ${consentSql}, ${archivedSql})`,
        ref(),
        slug(),
        solution,
        visibility,
        status,
        owner.actor.id,
      );

    await expect(
      insertRaw("public", "submitted", "NULL", "NULL", "目前没有解决办法"),
    ).rejects.toThrow();
    await expect(
      insertRaw("private", "archived", "NULL", "NULL", "目前没有解决办法"),
    ).rejects.toThrow();
    await expect(
      insertRaw("private", "submitted", "NULL", "NULL", "  "),
    ).rejects.toThrow();

    // Valid control row still inserts.
    const created = await createWish(owner.actor, makeCreateInput());
    expect(created.wish.id).toBeTruthy();
  });

  it("requires explicit consent, writes fresh consent timestamp on re-publicize, and updates audit without private text", async () => {
    const owner = await fixture.identity("m2consent");
    const prisma = getPrismaClient();
    const { wish } = await createWish(owner.actor, makeCreateInput());

    // Public creation without consent is rejected.
    await expectAppError(
      createWish(owner.actor, makeCreateInput({ visibility: "public" })),
      400,
      "PUBLIC_CONSENT_REQUIRED",
    );

    // Private -> public without consent rejected.
    await expectAppError(
      changeWishVisibility(owner.actor, wish.id, {
        visibility: "public",
        confirmPublicConsent: false,
      }),
      400,
      "PUBLIC_CONSENT_REQUIRED",
    );
    await expect(getPublicWishBySlug(wish.slug)).rejects.toMatchObject({
      code: "WISH_NOT_FOUND",
      status: 404,
    });

    // First publicize.
    const firstPublic = await changeWishVisibility(owner.actor, wish.id, {
      visibility: "public",
      confirmPublicConsent: true,
    });
    expect(firstPublic.visibility).toBe("public");
    expect(firstPublic.publicConsentAt).toBeTruthy();
    const firstConsentMs = new Date(
      firstPublic.publicConsentAt ?? "",
    ).getTime();
    expect((await getPublicWishBySlug(wish.slug)).title).toBe(wish.title);

    // Public -> private clears consent immediately and hides from public endpoints.
    const backPrivate = await changeWishVisibility(owner.actor, wish.id, {
      visibility: "private",
    });
    expect(backPrivate.visibility).toBe("private");
    expect(backPrivate.publicConsentAt).toBeNull();
    await expect(getPublicWishBySlug(wish.slug)).rejects.toMatchObject({
      status: 404,
      code: "WISH_NOT_FOUND",
    });

    // Same-value call is a no-op without extra audit.
    const auditBefore = await prisma.auditLog.count({
      where: {
        entityType: "wish",
        entityId: wish.id,
        action: "wish.visibility_changed",
      },
    });
    const noop = await changeWishVisibility(owner.actor, wish.id, {
      visibility: "private",
      confirmPublicConsent: true,
    });
    expect(noop.publicConsentAt).toBeNull();
    const auditAfterNoop = await prisma.auditLog.count({
      where: {
        entityType: "wish",
        entityId: wish.id,
        action: "wish.visibility_changed",
      },
    });
    expect(auditAfterNoop).toBe(auditBefore);

    // Re-publicize requires consent again and records a strictly newer timestamp.
    await expectAppError(
      changeWishVisibility(owner.actor, wish.id, { visibility: "public" }),
      400,
      "PUBLIC_CONSENT_REQUIRED",
    );
    const secondPublic = await changeWishVisibility(owner.actor, wish.id, {
      visibility: "public",
      confirmPublicConsent: true,
    });
    expect(
      new Date(secondPublic.publicConsentAt ?? "").getTime(),
    ).toBeGreaterThan(firstConsentMs);

    // Content PATCH audit records only field names.
    const updated = await updateWishContent(
      owner.actor,
      wish.id,
      {
        currentSolution: "目前靠实习生手工复制到 Excel",
        tags: ["报表", "报表"],
      },
      { requestId: "req-m2-update-1" },
    );
    expect(updated.currentSolution).toBe("目前靠实习生手工复制到 Excel");
    expect(updated.tags).toEqual(["报表"]);

    const updateAudit = await prisma.auditLog.findFirst({
      where: { entityType: "wish", entityId: wish.id, action: "wish.updated" },
      orderBy: { createdAt: "desc" },
    });
    expect(updateAudit).toBeTruthy();
    expect(updateAudit?.changeSummary).toEqual({
      changedFields: ["currentSolution", "tags"],
    });
    expect(JSON.stringify(updateAudit?.changeSummary)).not.toContain("实习生");
  });

  it("archives via dedicated action atomically, hides from public market, blocks repeat and concurrent archive", async () => {
    const owner = await fixture.identity("m2archive");
    const prisma = getPrismaClient();
    const { wish } = await createWish(
      owner.actor,
      makeCreateInput({ visibility: "public", confirmPublicConsent: true }),
    );

    // Two concurrent archives: exactly one wins.
    const results = await Promise.allSettled([
      archiveWish(
        owner.actor,
        wish.id,
        { reason: "问题已不再适用" },
        { requestId: "req-arch-a" },
      ),
      archiveWish(
        owner.actor,
        wish.id,
        { reason: "问题已不再适用" },
        { requestId: "req-arch-b" },
      ),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const reason = (rejected[0] as PromiseRejectedResult).reason as AppError;
    expect(reason.status).toBe(409);
    expect(reason.code).toBe("WISH_ALREADY_ARCHIVED");

    const fresh = await prisma.wish.findUnique({ where: { id: wish.id } });
    expect(fresh?.status).toBe("archived");
    expect(fresh?.archivedAt).toBeTruthy();

    const history = await prisma.wishStatusHistory.findMany({
      where: { wishId: wish.id },
      orderBy: { createdAt: "asc" },
    });
    expect(history).toHaveLength(2);
    expect(history[1]).toMatchObject({
      fromStatus: "submitted",
      toStatus: "archived",
      reason: "问题已不再适用",
    });

    const archivedAudit = await prisma.auditLog.count({
      where: { entityType: "wish", entityId: wish.id, action: "wish.archived" },
    });
    expect(archivedAudit).toBe(1);

    // Public list & detail never show archived wishes even though visibility column stayed 'public'.
    await expect(getPublicWishBySlug(wish.slug)).rejects.toMatchObject({
      status: 404,
      code: "WISH_NOT_FOUND",
    });
    const publicPage = await listPublicWishes(
      parseInput(publicWishQuerySchema, { q: wish.title, limit: 50 }),
    );
    expect(publicPage.items.some((item) => item.slug === wish.slug)).toBe(
      false,
    );

    // Archived wishes cannot be edited, re-publicized, or re-archived.
    await expectAppError(
      updateWishContent(owner.actor, wish.id, { title: "归档后改标题测试" }),
      409,
      "WISH_ALREADY_ARCHIVED",
    );
    await expectAppError(
      changeWishVisibility(owner.actor, wish.id, { visibility: "private" }),
      409,
      "WISH_ALREADY_ARCHIVED",
    );

    // Non-submitted states (future M3 states) cannot be archived in M2.
    const { wish: triageWish } = await createWish(
      owner.actor,
      makeCreateInput(),
    );
    await prisma.wish.update({
      where: { id: triageWish.id },
      data: { status: "triage" },
    });
    await expectAppError(
      archiveWish(owner.actor, triageWish.id, {}),
      409,
      "WISH_STATE_CONFLICT",
    );
  });

  it("supports idempotency replay (200-equivalent result), conflict detection, and hashed key storage", async () => {
    const owner = await fixture.identity("m2idem");
    const prisma = getPrismaClient();
    const rawKey = `idem-${randomUUID()}`;
    const input = makeCreateInput({
      visibility: "public",
      confirmPublicConsent: true,
    });

    const first = await createWish(owner.actor, input, {
      idempotencyKeyHeader: rawKey,
    });
    const replay = await createWish(
      owner.actor,
      { ...input, title: `  ${input.title}  ` },
      { idempotencyKeyHeader: `  ${rawKey}  ` },
    );

    expect(first.replayed).toBe(false);
    expect(replay.replayed).toBe(true);
    expect(replay.wish.id).toBe(first.wish.id);

    expect(
      await prisma.wish.count({ where: { ownerUserId: owner.actor.id } }),
    ).toBe(1);
    expect(
      await prisma.wishStatusHistory.count({
        where: { wishId: first.wish.id },
      }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: {
          entityType: "wish",
          entityId: first.wish.id,
          action: "wish.created",
        },
      }),
    ).toBe(1);

    // Raw key is never stored in idempotency table or audit logs.
    const idemRows = await prisma.idempotencyKey.findMany({
      where: { actorUserId: owner.actor.id },
    });
    expect(idemRows).toHaveLength(1);
    expect(idemRows[0]?.keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(idemRows[0]?.keyHash).not.toContain(rawKey);
    const audits = await prisma.auditLog.findMany({
      where: { actorUserId: owner.actor.id },
    });
    expect(JSON.stringify(audits)).not.toContain(rawKey);

    await expectAppError(
      createWish(
        owner.actor,
        makeCreateInput({ title: "完全不同的问题标题用于幂等冲突测试" }),
        { idempotencyKeyHeader: rawKey },
      ),
      409,
      "IDEMPOTENCY_CONFLICT",
    );
    expect(
      await prisma.wish.count({ where: { ownerUserId: owner.actor.id } }),
    ).toBe(1);
  });

  it("enforces hourly creation rate limit (429 + Retry-After) without blocking idempotent replays", async () => {
    const owner = await fixture.identity("m2ratelimit");
    const prisma = getPrismaClient();
    const key = `quota-replay-${randomUUID()}`;
    const originalInput = makeCreateInput();
    const first = await createWish(owner.actor, originalInput, {
      idempotencyKeyHeader: key,
    });

    const now = Date.now();
    const fillerRows = Array.from(
      { length: WISH_CREATE_RATE_LIMIT_PER_HOUR - 1 },
      (_, index) => ({
        publicRef: `W-${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
        slug: randomUUID().replace(/-/g, "").slice(0, 18),
        title: `批量构造限流测试需求标题${index}号`,
        problemStatement: "用于填充每小时创建配额窗口的测试问题描述文本内容。",
        targetUser: "测试目标用户",
        usageScenario: "用于限流验证的使用场景描述文本。",
        occurrenceFrequency: "weekly",
        currentSolution: "目前没有解决办法",
        visibility: "private",
        status: "submitted",
        ownerUserId: owner.actor.id,
        createdAt: new Date(now - index * 1000),
      }),
    );
    await prisma.wish.createMany({ data: fillerRows });

    // Idempotent replay of an already-succeeded request is still allowed.
    const replay = await createWish(owner.actor, originalInput, {
      idempotencyKeyHeader: key,
    });
    expect(replay.replayed).toBe(true);
    expect(replay.wish.id).toBe(first.wish.id);

    // New creation is rejected with 429 and Retry-After.
    const limited = await expectAppError(
      createWish(
        owner.actor,
        makeCreateInput({ title: "超限之后的新建需求标题测试" }),
      ),
      429,
      "RATE_LIMITED",
    );
    const retryAfter = Number(limited.headers?.["Retry-After"]);
    expect(retryAfter).toBeGreaterThan(0);
    expect(limited.details?.retryAfterSeconds).toBe(retryAfter);
  });

  it("associates workspace wishes with workspace_id and writes workspace-scoped audit", async () => {
    const owner = await fixture.identity("m2wscreate");
    const slug = uniqueSlug("wishws");
    const workspace = await createWorkspace(owner.actor, {
      name: "需求测试工作区",
      slug,
      description: undefined,
    });
    fixture.trackWorkspace(workspace.id);

    const { wish } = await createWish(owner.actor, {
      ...makeCreateInput(),
      workspaceSlug: slug,
    });
    expect(wish.workspaceId).toBe(workspace.id);
    expect(wish.workspaceSlug).toBe(slug);

    const audits = await getPrismaClient().auditLog.findMany({
      where: { entityType: "wish", entityId: wish.id },
    });
    expect(audits[0]?.workspaceId).toBe(workspace.id);

    await expectAppError(
      createWish(owner.actor, {
        ...makeCreateInput(),
        workspaceSlug: "nonexistent-workspace-slug",
      }),
      404,
      "WORKSPACE_NOT_FOUND",
    );
  });
});
