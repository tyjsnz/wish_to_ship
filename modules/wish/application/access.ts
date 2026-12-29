import { getPrismaClient } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { WorkspaceRole } from "@/modules/access/policy";
import { parseWorkspaceRole } from "@/modules/workspace/application/access";
import type { PrivateWishSource } from "../dto";
import { wishActionForbidden, wishNotFound } from "../errors";
import { canManageWish, canViewPrivateWish } from "./policy";

export type WishDbClient =
  Prisma.TransactionClient | ReturnType<typeof getPrismaClient>;

export const wishRelationsInclude = {
  category: { select: { label: true } },
  workspace: { select: { slug: true, name: true } },
} satisfies Prisma.WishInclude;

export type WishWithRelations = Prisma.WishGetPayload<{
  include: typeof wishRelationsInclude;
}>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function toPrivateWishSource(
  wish: WishWithRelations,
): PrivateWishSource {
  return {
    id: wish.id,
    publicRef: wish.publicRef,
    slug: wish.slug,
    title: wish.title,
    problemStatement: wish.problemStatement,
    targetUser: wish.targetUser,
    usageScenario: wish.usageScenario,
    currentSolution: wish.currentSolution,
    expectedOutcome: wish.expectedOutcome,
    impactDescription: wish.impactDescription,
    status: wish.status,
    categoryKey: wish.categoryKey,
    categoryLabel: wish.category?.label ?? null,
    tags: wish.tags,
    occurrenceFrequency: wish.occurrenceFrequency,
    visibility: wish.visibility,
    ownerUserId: wish.ownerUserId,
    workspaceId: wish.workspaceId,
    workspaceSlug: wish.workspace?.slug ?? null,
    workspaceName: wish.workspace?.name ?? null,
    publicConsentAt: wish.publicConsentAt,
    archivedAt: wish.archivedAt,
    createdAt: wish.createdAt,
    updatedAt: wish.updatedAt,
  };
}

/** Active membership role in a non-archived workspace, or null. */
export async function getActiveWorkspaceRole(
  db: WishDbClient,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceRole | null> {
  const membership = await db.workspaceMembership.findFirst({
    where: {
      userId,
      workspaceId,
      workspace: { archivedAt: null },
    },
    select: { role: true },
  });
  return membership ? parseWorkspaceRole(membership.role) : null;
}

/**
 * Load a wish for an actor: invisible or malformed IDs return an identical 404
 * WISH_NOT_FOUND without leaking whether the row exists.
 */
export async function loadAccessibleWish(
  db: WishDbClient,
  wishId: string,
  actorUserId: string,
): Promise<{ wish: WishWithRelations; workspaceRole: WorkspaceRole | null }> {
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
  const workspaceRole = wish.workspaceId
    ? await getActiveWorkspaceRole(db, actorUserId, wish.workspaceId)
    : null;
  if (!canViewPrivateWish(wish, actorUserId, workspaceRole)) {
    throw wishNotFound();
  }
  return { wish, workspaceRole };
}

export function assertWishManageAllowed(
  wish: Pick<WishWithRelations, "ownerUserId" | "workspaceId">,
  actorUserId: string,
  workspaceRole: WorkspaceRole | null,
): void {
  if (!canManageWish(wish, actorUserId, workspaceRole)) {
    throw wishActionForbidden();
  }
}

/** Serialize concurrent mutations of the same wish row (archive/visibility/edit). */
export async function lockWishRow(
  tx: Prisma.TransactionClient,
  wishId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "wishes" WHERE "id" = ${wishId}::uuid FOR UPDATE
  `;
}
