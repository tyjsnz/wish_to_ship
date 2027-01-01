import { Prisma } from "@/lib/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { hasPrismaErrorCode } from "@/lib/db/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/http/rate-limit";
import { parseInput, validationError } from "@/lib/http/validation";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import {
  getActiveWorkspaceRole,
  isUuid,
  loadAccessibleWish,
  lockWishRow,
  wishRelationsInclude,
  type WishDbClient,
  type WishWithRelations,
} from "@/modules/wish/application/access";
import { canManageWish } from "@/modules/wish/application/policy";
import { wishActionForbidden, wishStateConflict } from "@/modules/wish/errors";
import { AppError } from "@/lib/http/errors";
import { createNotifications } from "@/modules/notification/service";
import {
  TESTER_AUTHORIZABLE_WISH_STATUSES,
  type TesterBasis,
} from "../constants";
import {
  testerAlreadyAuthorized,
  testerNotFound,
  testerUserNotFound,
} from "../errors";
import type {
  TesterCandidateDto,
  TesterPanelView,
  WishTesterDto,
} from "../dto";
import {
  testerGrantSchema,
  testerRevokeSchema,
  type TesterGrantInput,
  type TesterRevokeInput,
} from "../validation";

// 2026-12-31 M5 (ADR-0007 §2.1–2.3): Wish-level tester authorizations. The owner is implicitly
// authorized; everyone else must be granted explicitly by a Wish manager and is audited.

type TesterRow = {
  id: string;
  testerUserId: string;
  grantedAt: Date;
  note: string | null;
  revokedAt: Date | null;
  tester: { displayName: string };
};

function toWishTesterDto(row: TesterRow): WishTesterDto {
  return {
    id: row.id,
    userId: row.testerUserId,
    displayName: row.tester.displayName,
    status: row.revokedAt ? "revoked" : "active",
    note: row.note,
    grantedAt: row.grantedAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
  };
}

const authorizationInclude = {
  tester: { select: { displayName: true } },
} satisfies Prisma.TesterAuthorizationInclude;

type AuthorizationWithTester = Prisma.TesterAuthorizationGetPayload<{
  include: typeof authorizationInclude;
}>;

/**
 * Load a Wish for manager-only operations. Invisible → identical 404. A pure platform Moderator
 * targeting a live public Wish gets 403 (governance never grants tester/Brief management).
 */
export async function loadWishForManagerAction(
  db: WishDbClient,
  actor: Actor,
  wishId: string,
): Promise<{
  wish: WishWithRelations;
  workspaceRole: Awaited<ReturnType<typeof getActiveWorkspaceRole>>;
}> {
  if (!isUuid(wishId)) {
    throw wishActionForbidden();
  }
  try {
    const { wish, workspaceRole } = await loadAccessibleWish(
      db,
      wishId,
      actor.id,
    );
    if (!canManageWish(wish, actor.id, workspaceRole)) {
      throw wishActionForbidden();
    }
    return { wish, workspaceRole };
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== "WISH_NOT_FOUND") {
      throw error;
    }
    if (actor.isPlatformModerator) {
      const publicWish = await db.wish.findUnique({
        where: { id: wishId },
        include: wishRelationsInclude,
      });
      if (
        publicWish &&
        publicWish.visibility === "public" &&
        publicWish.archivedAt === null
      ) {
        throw wishActionForbidden();
      }
    }
    throw error;
  }
}

function isAuthorizableStatus(status: string): boolean {
  return (TESTER_AUTHORIZABLE_WISH_STATUSES as readonly string[]).includes(
    status,
  );
}

export async function getTesterPanelForActor(
  actor: Actor,
  wishId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<TesterPanelView> {
  const { wish } = await loadWishForManagerAction(db, actor, wishId);
  const [owner, authorizations, trialEvidence] = await Promise.all([
    db.appUser.findUnique({
      where: { id: wish.ownerUserId },
      select: { id: true, displayName: true },
    }),
    db.testerAuthorization.findMany({
      where: { wishId: wish.id },
      include: authorizationInclude,
      orderBy: [{ grantedAt: "desc" }, { id: "desc" }],
    }),
    db.evidence.findMany({
      where: { wishId: wish.id, evidenceType: "trial_opt_in" },
      select: {
        actorUserId: true,
        actor: { select: { displayName: true } },
      },
      orderBy: [{ createdAt: "asc" }],
      take: 200,
    }),
  ]);
  const activeTesterIds = new Set(
    authorizations
      .filter((row) => row.revokedAt === null)
      .map((row) => row.testerUserId),
  );
  const candidatesMap = new Map<string, TesterCandidateDto>();
  for (const row of trialEvidence) {
    if (row.actorUserId === wish.ownerUserId) continue;
    if (activeTesterIds.has(row.actorUserId)) continue;
    if (!candidatesMap.has(row.actorUserId)) {
      candidatesMap.set(row.actorUserId, {
        userId: row.actorUserId,
        displayName: row.actor.displayName,
      });
    }
  }
  return {
    owner: {
      userId: wish.ownerUserId,
      displayName: owner?.displayName ?? "原始需求者",
    },
    testers: authorizations.map(toWishTesterDto),
    candidates: [...candidatesMap.values()],
  };
}

export async function authorizeTester(
  actor: Actor,
  wishId: string,
  input: unknown,
  meta: { requestId?: string } = {},
): Promise<{ tester: WishTesterDto }> {
  const parsed: TesterGrantInput = parseInput(testerGrantSchema, input);
  if (!isUuid(wishId)) {
    throw wishActionForbidden();
  }
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    await enforceRateLimit(tx, actor.id, RATE_LIMITS.testerAuthorize);
    try {
      await lockWishRow(tx, wishId);
    } catch {
      throw wishActionForbidden();
    }
    const { wish } = await loadWishForManagerAction(tx, actor, wishId);
    if (!isAuthorizableStatus(wish.status) || wish.archivedAt !== null) {
      throw wishStateConflict(
        "需求进入建造阶段（待建造及之后）后才能授权测试者。",
      );
    }
    if (!isUuid(parsed.userId)) {
      throw validationError({
        issues: [{ path: ["userId"], message: "请选择要授权的已注册用户" }],
      });
    }
    if (parsed.userId === wish.ownerUserId) {
      throw validationError({
        issues: [
          {
            path: ["userId"],
            message: "原始需求者默认具备测试者资格，无需重复授权",
          },
        ],
      });
    }
    const targetUser = await tx.appUser.findUnique({
      where: { id: parsed.userId },
      select: { id: true, displayName: true },
    });
    if (!targetUser) {
      throw testerUserNotFound();
    }
    const existing = await tx.testerAuthorization.findFirst({
      where: {
        wishId: wish.id,
        testerUserId: parsed.userId,
        revokedAt: null,
      },
      select: { id: true },
    });
    if (existing) {
      throw testerAlreadyAuthorized();
    }
    let created: AuthorizationWithTester;
    try {
      created = await tx.testerAuthorization.create({
        data: {
          wishId: wish.id,
          testerUserId: parsed.userId,
          grantedBy: actor.id,
          note: parsed.note ?? null,
        },
        include: authorizationInclude,
      });
    } catch (error) {
      if (hasPrismaErrorCode(error, "P2002")) {
        throw testerAlreadyAuthorized();
      }
      throw error;
    }
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "wish.tester_authorized",
      entityType: "wish_tester_authorization",
      entityId: created.id,
      changeSummary: {
        wishId: wish.id,
        testerUserId: parsed.userId,
        hasNote: Boolean(parsed.note),
      },
      requestId: meta.requestId,
    });
    await createNotifications(tx, [
      {
        recipientUserId: parsed.userId,
        eventType: "tester_authorized",
        title: "你已被授权试用一个需求",
        body: `需求「${wish.title}」（${wish.publicRef}）的负责人已授权你作为测试者；交付提交后会通知你参与试用并反馈。`,
        targetType: null,
        targetId: null,
      },
    ]);
    return { tester: toWishTesterDto(created) };
  });
}

export async function revokeTester(
  actor: Actor,
  wishId: string,
  testerId: string,
  input: unknown,
  meta: { requestId?: string } = {},
): Promise<{ tester: WishTesterDto }> {
  const parsed: TesterRevokeInput = parseInput(testerRevokeSchema, input);
  if (!isUuid(wishId)) {
    throw wishActionForbidden();
  }
  if (!isUuid(testerId)) {
    throw testerNotFound();
  }
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    try {
      await lockWishRow(tx, wishId);
    } catch {
      throw wishActionForbidden();
    }
    const { wish } = await loadWishForManagerAction(tx, actor, wishId);
    const existing = await tx.testerAuthorization.findFirst({
      where: { id: testerId, wishId: wish.id },
      include: authorizationInclude,
    });
    if (!existing) {
      throw testerNotFound();
    }
    if (existing.revokedAt) {
      return { tester: toWishTesterDto(existing) };
    }
    const updated = await tx.testerAuthorization.update({
      where: { id: existing.id },
      data: {
        revokedAt: new Date(),
        revokedBy: actor.id,
        revokeReason: parsed.reason ?? null,
      },
      include: authorizationInclude,
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "wish.tester_revoked",
      entityType: "wish_tester_authorization",
      entityId: updated.id,
      changeSummary: {
        wishId: wish.id,
        testerUserId: updated.testerUserId,
        hasReason: Boolean(parsed.reason),
      },
      requestId: meta.requestId,
    });
    return { tester: toWishTesterDto(updated) };
  });
}

/** Active authorization for an actor on a Wish (null if revoked or never granted). */
export async function findActiveTesterAuthorization(
  db: WishDbClient,
  wishId: string,
  userId: string,
): Promise<{ id: string; testerBasis: TesterBasis } | null> {
  const row = await db.testerAuthorization.findFirst({
    where: { wishId, testerUserId: userId, revokedAt: null },
    select: { id: true },
  });
  return row ? { id: row.id, testerBasis: "authorized_tester" } : null;
}
