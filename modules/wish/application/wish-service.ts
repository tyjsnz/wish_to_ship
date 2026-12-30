import { createHash, randomInt } from "node:crypto";

import { getPrismaClient } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { parseInput, validationError } from "@/lib/http/validation";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import type { WorkspaceRole } from "@/modules/access/policy";
import { workspaceNotFound } from "@/modules/workspace/errors";
import {
  WISH_CREATE_RATE_LIMIT_PER_HOUR,
  WISH_CREATE_RATE_WINDOW_MS,
  WISH_IDEMPOTENCY_SCOPE,
} from "../constants";
import { toWishPrivateDetail, type WishPrivateDetail } from "../dto";
import {
  idempotencyConflict,
  idempotencyKeyInvalid,
  publicConsentRequired,
  wishAlreadyArchived,
  wishRateLimited,
  wishStateConflict,
} from "../errors";
import {
  WISH_IDEMPOTENCY_KEY_SCHEMA,
  hasExplicitPublicConsent,
  wishArchiveInputSchema,
  wishCreateSchema,
  wishUpdateSchema,
  wishVisibilityInputSchema,
  type WishArchiveInput,
  type WishCreateInput,
  type WishUpdateInput,
  type WishVisibilityInput,
} from "../validation";
import {
  assertWishManageAllowed,
  getActiveWorkspaceRole,
  loadAccessibleWish,
  lockWishRow,
  toPrivateWishSource,
  wishRelationsInclude,
  type WishDbClient,
  type WishWithRelations,
} from "./access";
import { canArchiveFromStatus, computeWishPermissions } from "./policy";

interface MutationMeta {
  requestId?: string;
}

export interface CreateWishMeta extends MutationMeta {
  idempotencyKeyHeader?: string | null;
}

// 2026-12-31 M3: exported for evidence idempotency hashing reuse.
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Canonical JSON with recursively sorted object keys (arrays keep order). */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries
    .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalizeJson(entry)}`)
    .join(",")}}`;
}

export function buildCreateRequestHash(input: WishCreateInput): string {
  const canonicalPayload = {
    title: input.title,
    problemStatement: input.problemStatement,
    targetUser: input.targetUser,
    usageScenario: input.usageScenario,
    occurrenceFrequency: input.occurrenceFrequency,
    currentSolution: input.currentSolution,
    expectedOutcome: input.expectedOutcome ?? null,
    impactDescription: input.impactDescription ?? null,
    categoryKey: input.categoryKey ?? null,
    tags: input.tags,
    visibility: input.visibility,
    workspaceSlug: input.workspaceSlug ?? null,
    confirmPublicConsent:
      input.visibility === "public"
        ? input.confirmPublicConsent === true
        : false,
  };
  return sha256Hex(canonicalizeJson(canonicalPayload));
}

export function assertPublicConsent(
  visibility: "public" | "private",
  confirmPublicConsent: boolean | undefined,
): void {
  if (!hasExplicitPublicConsent(visibility, confirmPublicConsent)) {
    throw publicConsentRequired();
  }
}

export function parseIdempotencyKeyHeader(
  header: string | null | undefined,
): string | null {
  if (header === undefined || header === null) {
    return null;
  }
  const result = WISH_IDEMPOTENCY_KEY_SCHEMA.safeParse(header);
  if (!result.success) {
    throw idempotencyKeyInvalid();
  }
  return result.data;
}

const PUBLIC_REF_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const SLUG_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

function randomToken(alphabet: string, length: number): string {
  let output = "";
  for (let index = 0; index < length; index += 1) {
    output += alphabet.charAt(randomInt(0, alphabet.length));
  }
  return output;
}

async function generateUniqueIdentifiers(
  tx: Prisma.TransactionClient,
): Promise<{ publicRef: string; slug: string }> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = {
      publicRef: `W-${randomToken(PUBLIC_REF_ALPHABET, 8)}`,
      slug: randomToken(SLUG_ALPHABET, 18),
    };
    const collision = await tx.wish.findFirst({
      where: {
        OR: [{ publicRef: candidate.publicRef }, { slug: candidate.slug }],
      },
      select: { id: true },
    });
    if (!collision) {
      return candidate;
    }
  }
  throw new Error("Unable to allocate a unique wish public reference.");
}

// 2026-12-31 M3: exported for transition category updates (WISH-004).
export async function resolveActiveCategoryKey(
  db: WishDbClient,
  categoryKey: string | null | undefined,
): Promise<string | null> {
  if (categoryKey === undefined || categoryKey === null) {
    return null;
  }
  const category = await db.wishCategory.findFirst({
    where: { key: categoryKey, isActive: true },
    select: { key: true },
  });
  if (!category) {
    throw validationError({
      issues: [{ path: ["categoryKey"], message: "所选类别不存在或未启用" }],
    });
  }
  return category.key;
}

async function resolveWorkspaceIdForCreate(
  tx: Prisma.TransactionClient,
  actorUserId: string,
  workspaceSlug: string | undefined,
): Promise<string | null> {
  if (!workspaceSlug) {
    return null;
  }
  const membership = await tx.workspaceMembership.findFirst({
    where: {
      userId: actorUserId,
      workspace: { slug: workspaceSlug, archivedAt: null },
    },
    select: { workspaceId: true },
  });
  if (!membership) {
    throw workspaceNotFound();
  }
  return membership.workspaceId;
}

function toAuthorizedDto(
  wish: WishWithRelations,
  actorUserId: string,
  workspaceRole: WorkspaceRole | null,
): WishPrivateDetail {
  return toWishPrivateDetail(
    toPrivateWishSource(wish),
    computeWishPermissions(wish, actorUserId, workspaceRole),
  );
}

/** Serialize per-actor create transactions for rate limit + idempotency atomicity. */
// 2026-12-31 M3: exported for evidence create idempotency + rate limit serialization.
export async function lockActorRowForCreate(
  tx: Prisma.TransactionClient,
  actorUserId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "app_users" WHERE "id" = ${actorUserId}::uuid FOR UPDATE
  `;
}

async function enforceCreateRateLimit(
  tx: Prisma.TransactionClient,
  actorUserId: string,
): Promise<void> {
  const windowStart = new Date(Date.now() - WISH_CREATE_RATE_WINDOW_MS);
  const recentCount = await tx.wish.count({
    where: { ownerUserId: actorUserId, createdAt: { gte: windowStart } },
  });
  if (recentCount < WISH_CREATE_RATE_LIMIT_PER_HOUR) {
    return;
  }
  const oldest = await tx.wish.findFirst({
    where: { ownerUserId: actorUserId, createdAt: { gte: windowStart } },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  const retryAfterSeconds = oldest
    ? Math.ceil(
        (oldest.createdAt.getTime() + WISH_CREATE_RATE_WINDOW_MS - Date.now()) /
          1000,
      )
    : WISH_CREATE_RATE_WINDOW_MS / 1000;
  throw wishRateLimited(retryAfterSeconds);
}

export async function createWish(
  actor: Actor,
  input: WishCreateInput,
  meta: CreateWishMeta = {},
): Promise<{ wish: WishPrivateDetail; replayed: boolean }> {
  const parsed = parseInput(wishCreateSchema, input);
  assertPublicConsent(parsed.visibility, parsed.confirmPublicConsent);
  const idempotencyKey = parseIdempotencyKeyHeader(meta.idempotencyKeyHeader);
  const keyHash = idempotencyKey ? sha256Hex(idempotencyKey) : null;
  const requestHash = keyHash ? buildCreateRequestHash(parsed) : null;

  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    await lockActorRowForCreate(tx, actor.id);

    if (keyHash && requestHash) {
      const existing = await tx.idempotencyKey.findUnique({
        where: {
          actorUserId_scope_keyHash: {
            actorUserId: actor.id,
            scope: WISH_IDEMPOTENCY_SCOPE,
            keyHash,
          },
        },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw idempotencyConflict();
        }
        // Replay: never create a second wish, write audit, or consume rate quota.
        const { wish, workspaceRole } = await loadAccessibleWish(
          tx,
          existing.wishId,
          actor.id,
        );
        return {
          wish: toAuthorizedDto(wish, actor.id, workspaceRole),
          replayed: true,
        };
      }
    }

    await enforceCreateRateLimit(tx, actor.id);

    const categoryKey = await resolveActiveCategoryKey(tx, parsed.categoryKey);
    const workspaceId = await resolveWorkspaceIdForCreate(
      tx,
      actor.id,
      parsed.workspaceSlug,
    );
    const identifiers = await generateUniqueIdentifiers(tx);
    const now = new Date();

    const created = await tx.wish.create({
      data: {
        publicRef: identifiers.publicRef,
        slug: identifiers.slug,
        title: parsed.title,
        problemStatement: parsed.problemStatement,
        targetUser: parsed.targetUser,
        usageScenario: parsed.usageScenario,
        occurrenceFrequency: parsed.occurrenceFrequency,
        currentSolution: parsed.currentSolution,
        expectedOutcome: parsed.expectedOutcome ?? null,
        impactDescription: parsed.impactDescription ?? null,
        categoryKey,
        tags: parsed.tags,
        visibility: parsed.visibility,
        status: "submitted",
        ownerUserId: actor.id,
        workspaceId,
        publicConsentAt: parsed.visibility === "public" ? now : null,
      },
      include: wishRelationsInclude,
    });

    await tx.wishStatusHistory.create({
      data: {
        wishId: created.id,
        fromStatus: null,
        toStatus: "submitted",
        actorUserId: actor.id,
        reason: "创建需求，初始状态为已提交",
      },
    });

    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: created.workspaceId,
      action: "wish.created",
      entityType: "wish",
      entityId: created.id,
      changeSummary: {
        status: "submitted",
        visibility: created.visibility,
        categoryKey: created.categoryKey,
        tagCount: created.tags.length,
        hasWorkspace: created.workspaceId !== null,
        publicConsentRecorded: created.publicConsentAt !== null,
      },
      requestId: meta.requestId,
    });

    if (keyHash && requestHash) {
      await tx.idempotencyKey.create({
        data: {
          actorUserId: actor.id,
          scope: WISH_IDEMPOTENCY_SCOPE,
          keyHash,
          requestHash,
          wishId: created.id,
        },
      });
    }

    const workspaceRole = workspaceId
      ? await getActiveWorkspaceRole(tx, actor.id, workspaceId)
      : null;
    return {
      wish: toAuthorizedDto(created, actor.id, workspaceRole),
      replayed: false,
    };
  });
}

/**
 * Shared authorization + row-lock wrapper for mutations on an existing wish.
 * Pre-lock check resolves 404 (invisible) vs 403 (visible, role insufficient);
 * post-lock re-read handles concurrent state/role changes safely.
 */
async function runAuthorizedWishMutation<T>(
  actor: Actor,
  wishId: string,
  mutate: (
    tx: Prisma.TransactionClient,
    wish: WishWithRelations,
    workspaceRole: WorkspaceRole | null,
  ) => Promise<T>,
): Promise<T> {
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    const initial = await loadAccessibleWish(tx, wishId, actor.id);
    assertWishManageAllowed(initial.wish, actor.id, initial.workspaceRole);

    await lockWishRow(tx, wishId);

    const fresh = await loadAccessibleWish(tx, wishId, actor.id);
    assertWishManageAllowed(fresh.wish, actor.id, fresh.workspaceRole);
    return mutate(tx, fresh.wish, fresh.workspaceRole);
  });
}

export async function updateWishContent(
  actor: Actor,
  wishId: string,
  input: WishUpdateInput,
  meta: MutationMeta = {},
): Promise<WishPrivateDetail> {
  const parsed = parseInput(wishUpdateSchema, input);

  return runAuthorizedWishMutation(
    actor,
    wishId,
    async (tx, wish, workspaceRole) => {
      if (wish.status === "archived" || wish.archivedAt) {
        throw wishAlreadyArchived();
      }

      const data: Record<string, unknown> = {};
      if (parsed.title !== undefined) data.title = parsed.title;
      if (parsed.problemStatement !== undefined)
        data.problemStatement = parsed.problemStatement;
      if (parsed.targetUser !== undefined) data.targetUser = parsed.targetUser;
      if (parsed.usageScenario !== undefined)
        data.usageScenario = parsed.usageScenario;
      if (parsed.occurrenceFrequency !== undefined)
        data.occurrenceFrequency = parsed.occurrenceFrequency;
      if (parsed.currentSolution !== undefined)
        data.currentSolution = parsed.currentSolution;
      if (parsed.expectedOutcome !== undefined)
        data.expectedOutcome = parsed.expectedOutcome;
      if (parsed.impactDescription !== undefined)
        data.impactDescription = parsed.impactDescription;
      if (parsed.tags !== undefined) data.tags = parsed.tags;
      if (parsed.categoryKey !== undefined) {
        data.categoryKey = await resolveActiveCategoryKey(
          tx,
          parsed.categoryKey,
        );
      }

      const updated = await tx.wish.update({
        where: { id: wish.id },
        data,
        include: wishRelationsInclude,
      });

      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: updated.workspaceId,
        action: "wish.updated",
        entityType: "wish",
        entityId: updated.id,
        changeSummary: { changedFields: Object.keys(data).sort() },
        requestId: meta.requestId,
      });

      return toAuthorizedDto(updated, actor.id, workspaceRole);
    },
  );
}

export async function changeWishVisibility(
  actor: Actor,
  wishId: string,
  input: WishVisibilityInput,
  meta: MutationMeta = {},
): Promise<WishPrivateDetail> {
  const parsed = parseInput(wishVisibilityInputSchema, input);

  return runAuthorizedWishMutation(
    actor,
    wishId,
    async (tx, wish, workspaceRole) => {
      if (wish.status === "archived" || wish.archivedAt) {
        throw wishAlreadyArchived();
      }

      // Same-value call is an idempotent 200 no-op (never rewrites consent time).
      if (parsed.visibility === wish.visibility) {
        return toAuthorizedDto(wish, actor.id, workspaceRole);
      }

      if (parsed.visibility === "public") {
        assertPublicConsent("public", parsed.confirmPublicConsent);
      }

      const nextConsentAt =
        parsed.visibility === "public"
          ? new Date(
              Math.max(Date.now(), (wish.publicConsentAt?.getTime() ?? 0) + 1),
            )
          : null;

      const updated = await tx.wish.update({
        where: { id: wish.id },
        data: {
          visibility: parsed.visibility,
          publicConsentAt: nextConsentAt,
        },
        include: wishRelationsInclude,
      });

      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: updated.workspaceId,
        action: "wish.visibility_changed",
        entityType: "wish",
        entityId: updated.id,
        changeSummary: {
          fromVisibility: wish.visibility,
          toVisibility: updated.visibility,
          publicConsentRenewed: updated.visibility === "public",
        },
        requestId: meta.requestId,
      });

      return toAuthorizedDto(updated, actor.id, workspaceRole);
    },
  );
}

export async function archiveWish(
  actor: Actor,
  wishId: string,
  input: WishArchiveInput = {},
  meta: MutationMeta = {},
): Promise<WishPrivateDetail> {
  const parsed = parseInput(wishArchiveInputSchema, input);

  return runAuthorizedWishMutation(
    actor,
    wishId,
    async (tx, wish, workspaceRole) => {
      if (wish.status === "archived" || wish.archivedAt) {
        throw wishAlreadyArchived();
      }
      if (!canArchiveFromStatus(wish.status)) {
        throw wishStateConflict(
          "仅“已提交”状态的需求可归档；其他状态流转将在后续验证阶段开放。",
        );
      }

      const updated = await tx.wish.update({
        where: { id: wish.id },
        data: { status: "archived", archivedAt: new Date() },
        include: wishRelationsInclude,
      });

      await tx.wishStatusHistory.create({
        data: {
          wishId: wish.id,
          fromStatus: wish.status,
          toStatus: "archived",
          actorUserId: actor.id,
          reason: parsed.reason ?? null,
        },
      });

      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: updated.workspaceId,
        action: "wish.archived",
        entityType: "wish",
        entityId: updated.id,
        changeSummary: {
          fromStatus: wish.status,
          toStatus: "archived",
          hasReason: parsed.reason !== undefined,
        },
        requestId: meta.requestId,
      });

      return toAuthorizedDto(updated, actor.id, workspaceRole);
    },
  );
}
