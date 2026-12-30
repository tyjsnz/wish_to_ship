import { getPrismaClient } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { parseInput, validationError } from "@/lib/http/validation";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import { wishAlreadyArchived, wishNotFound } from "@/modules/wish/errors";
import { idempotencyConflict } from "@/modules/wish/errors";
import {
  lockWishRow,
  isUuid,
  getActiveWorkspaceRole,
  wishRelationsInclude,
  type WishDbClient,
  type WishWithRelations,
} from "@/modules/wish/application/access";
import { loadGovernanceWish } from "@/modules/wish/application/governance-access";
import { canViewPrivateWish } from "@/modules/wish/application/policy";
import {
  canonicalizeJson,
  lockActorRowForCreate,
  parseIdempotencyKeyHeader,
  sha256Hex,
} from "@/modules/wish/application/wish-service";
import {
  EVIDENCE_CREATE_RATE_LIMIT_PER_HOUR,
  EVIDENCE_CREATE_RATE_WINDOW_MS,
  EVIDENCE_IDEMPOTENCY_SCOPE,
  isParticipationEvidenceType,
} from "../constants";
import { toEvidenceDto, type EvidenceDto } from "../dto";
import {
  evidenceDuplicate,
  evidenceNotFound,
  evidenceRateLimited,
} from "../errors";
import {
  canVerifyEvidence,
  canViewEvidence,
  buildEvidenceAccessContext,
} from "../policy";
import {
  evidenceCreateSchema,
  evidenceVerificationInputSchema,
} from "../validation";
import { wishActionForbidden } from "@/modules/wish/errors";

// 2026-12-31 M3 (ADR-0005 §1–2): evidence creation (idempotent + rate limited) & verification.

interface EvidenceMutationMeta {
  requestId?: string;
  idempotencyKeyHeader?: string | null;
}

function buildEvidenceRequestHash(
  wishId: string,
  parsed: ReturnType<typeof evidenceCreateSchema.parse>,
): string {
  const normalizedWishId = isUuid(wishId) ? wishId.toLowerCase() : wishId;
  return sha256Hex(
    canonicalizeJson({
      wishId: normalizedWishId,
      evidenceType: parsed.evidenceType,
      summary: parsed.summary,
      sourceLabel: parsed.sourceLabel,
      consentScope: parsed.consentScope,
      payload: parsed.payload,
    }),
  );
}

async function enforceEvidenceCreateRateLimit(
  tx: Prisma.TransactionClient,
  actorUserId: string,
): Promise<void> {
  const windowStart = new Date(Date.now() - EVIDENCE_CREATE_RATE_WINDOW_MS);
  const recentCount = await tx.evidence.count({
    where: { actorUserId, createdAt: { gte: windowStart } },
  });
  if (recentCount < EVIDENCE_CREATE_RATE_LIMIT_PER_HOUR) {
    return;
  }
  const oldest = await tx.evidence.findFirst({
    where: { actorUserId, createdAt: { gte: windowStart } },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  const retryAfterSeconds = oldest
    ? Math.ceil(
        (oldest.createdAt.getTime() +
          EVIDENCE_CREATE_RATE_WINDOW_MS -
          Date.now()) /
          1000,
      )
    : EVIDENCE_CREATE_RATE_WINDOW_MS / 1000;
  throw evidenceRateLimited(retryAfterSeconds);
}

/**
 * ADR-0005 §4.1 row "添加公开 Wish 证据": ANY authenticated user may submit to a
 * publicly visible Wish. Private Wishes are restricted to private readers only
 * (pure platform Moderators get 404).
 */
async function loadWishForEvidenceCreate(
  db: WishDbClient,
  wishId: string,
  actor: Actor,
): Promise<WishWithRelations> {
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }
  const wish = await db.wish.findUnique({
    where: { id: wishId },
    include: wishRelationsInclude,
  });
  if (!wish) {
    throw wishNotFound();
  }
  if (wish.visibility !== "public") {
    const workspaceRole = wish.workspaceId
      ? await getActiveWorkspaceRole(db, actor.id, wish.workspaceId)
      : null;
    if (!canViewPrivateWish(wish, actor.id, workspaceRole)) {
      throw wishNotFound();
    }
  }
  return wish;
}

export async function createEvidence(
  actor: Actor,
  wishId: string,
  input: unknown,
  meta: EvidenceMutationMeta = {},
): Promise<{ evidence: EvidenceDto; replayed: boolean }> {
  const parsed = parseInput(evidenceCreateSchema, input);
  const idempotencyKey = parseIdempotencyKeyHeader(meta.idempotencyKeyHeader);
  const keyHash = idempotencyKey ? sha256Hex(idempotencyKey) : null;
  const requestHash = keyHash ? buildEvidenceRequestHash(wishId, parsed) : null;

  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    // Per-actor row lock serializes idempotency, rate-limit and participation dedup
    // checks for this user, avoiding race conditions and PostgreSQL aborted-tx pitfalls.
    await lockActorRowForCreate(tx, actor.id);

    if (keyHash && requestHash) {
      const existing = await tx.idempotencyKey.findUnique({
        where: {
          actorUserId_scope_keyHash: {
            actorUserId: actor.id,
            scope: EVIDENCE_IDEMPOTENCY_SCOPE,
            keyHash,
          },
        },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw idempotencyConflict();
        }
        await loadGovernanceWish(tx, existing.wishId, actor);
        const original = existing.resourceId
          ? await tx.evidence.findFirst({
              where: {
                id: existing.resourceId,
                wishId: existing.wishId,
              },
            })
          : null;
        if (!original) {
          throw evidenceNotFound();
        }
        await loadWishForEvidenceCreate(tx, existing.wishId, actor);
        return { evidence: toEvidenceDto(original), replayed: true };
      }
    }

    await enforceEvidenceCreateRateLimit(tx, actor.id);

    if (!isUuid(wishId)) {
      throw wishNotFound();
    }
    await lockWishRow(tx, wishId);
    const wish = await loadWishForEvidenceCreate(tx, wishId, actor);

    if (wish.status === "archived" || wish.archivedAt) {
      throw wishAlreadyArchived();
    }

    if (parsed.consentScope === "workspace" && wish.workspaceId === null) {
      throw validationError({
        issues: [
          {
            path: ["consentScope"],
            message: "个人需求不支持工作区可见范围，请选择 private 或 public",
          },
        ],
      });
    }

    if (isParticipationEvidenceType(parsed.evidenceType)) {
      const duplicate = await tx.evidence.findFirst({
        where: {
          wishId: wish.id,
          actorUserId: actor.id,
          evidenceType: parsed.evidenceType,
        },
        select: { id: true },
      });
      if (duplicate) {
        throw evidenceDuplicate();
      }
    }

    let created;
    try {
      created = await tx.evidence.create({
        data: {
          wishId: wish.id,
          actorUserId: actor.id,
          evidenceType: parsed.evidenceType,
          summary: parsed.summary,
          sourceLabel: parsed.sourceLabel,
          payload: { ...parsed.payload } as Prisma.InputJsonValue,
          consentScope: parsed.consentScope,
          verificationStatus: "unverified",
        },
      });
    } catch (error) {
      // Defense-in-depth for the partial unique index on participation commitments.
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code: string }).code === "P2002"
      ) {
        throw evidenceDuplicate();
      }
      throw error;
    }

    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "evidence.created",
      entityType: "evidence",
      entityId: created.id,
      changeSummary: {
        evidenceType: created.evidenceType,
        consentScope: created.consentScope,
        verificationStatus: created.verificationStatus,
        payloadFieldCount: Object.keys(parsed.payload).length,
      },
      requestId: meta.requestId,
    });

    if (keyHash && requestHash) {
      await tx.idempotencyKey.create({
        data: {
          actorUserId: actor.id,
          scope: EVIDENCE_IDEMPOTENCY_SCOPE,
          keyHash,
          requestHash,
          wishId: wish.id,
          resourceId: created.id,
        },
      });
    }

    return { evidence: toEvidenceDto(created), replayed: false };
  });
}

export async function verifyEvidence(
  actor: Actor,
  wishId: string,
  evidenceId: string,
  input: unknown,
  meta: EvidenceMutationMeta = {},
): Promise<EvidenceDto> {
  const parsed = parseInput(evidenceVerificationInputSchema, input);
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }
  if (!isUuid(evidenceId)) {
    throw evidenceNotFound();
  }

  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    await lockWishRow(tx, wishId);
    const context = await loadGovernanceWish(tx, wishId, actor);
    const { wish } = context;

    const row = await tx.evidence.findFirst({
      where: { id: evidenceId, wishId: wish.id },
    });
    if (!row) {
      throw evidenceNotFound();
    }

    const evContext = buildEvidenceAccessContext(context, actor.id);
    if (!canViewEvidence(row, evContext)) {
      throw evidenceNotFound();
    }
    if (!canVerifyEvidence(row, evContext)) {
      throw wishActionForbidden();
    }

    const now = new Date();
    const updated = await tx.evidence.update({
      where: { id: row.id },
      data: {
        verificationStatus: parsed.decision,
        verifiedBy: parsed.decision === "unverified" ? null : actor.id,
        verifiedAt: parsed.decision === "unverified" ? null : now,
      },
    });

    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "evidence.verification_changed",
      entityType: "evidence",
      entityId: updated.id,
      changeSummary: {
        fromStatus: row.verificationStatus,
        toStatus: updated.verificationStatus,
        hasReason: Boolean(parsed.reason),
      },
      requestId: meta.requestId,
    });

    return toEvidenceDto(updated);
  });
}
