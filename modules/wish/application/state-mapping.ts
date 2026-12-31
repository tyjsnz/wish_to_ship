import { Prisma } from "@/lib/generated/prisma/client";
import { writeAudit } from "@/modules/audit/audit";

// 2026-12-31 M5 (ADR-0007 §3.3): single aggregate mapping between BuildProject statuses and Wish
// building/shipped. build_ready and adopted never participate in the aggregate.

export function computeAggregateWishStatus(
  currentStatus: string,
  projectStatuses: readonly string[],
): "building" | "shipped" | null {
  if (currentStatus !== "building" && currentStatus !== "shipped") {
    return null;
  }
  const hasInProgress = projectStatuses.includes("in_progress");
  if (hasInProgress) {
    return currentStatus === "shipped" ? "building" : null;
  }
  const hasDelivered = projectStatuses.some(
    (status) => status === "submitted" || status === "accepted",
  );
  if (hasDelivered) {
    return currentStatus === "building" ? "shipped" : null;
  }
  return null;
}

export interface AggregateWishSyncParams {
  wish: { id: string; status: string; workspaceId: string | null };
  actorUserId: string;
  trigger: string;
  reason: string;
  metadata: Record<string, Prisma.InputJsonValue>;
  requestId?: string;
}

export interface AggregateWishSyncResult {
  transitioned: boolean;
  fromStatus: string;
  toStatus: string;
}

/**
 * Recompute the Wish status from its projects after a project/delivery change.
 * Must be called inside the same transaction that changed the project/delivery.
 */
export async function syncWishStatusAfterProjectChange(
  tx: Prisma.TransactionClient,
  params: AggregateWishSyncParams,
): Promise<AggregateWishSyncResult> {
  const rows = await tx.$queryRaw<Array<{ status: string }>>(Prisma.sql`
    SELECT p."status" AS "status"
    FROM "build_projects" p
    INNER JOIN "briefs" b ON b."id" = p."brief_id"
    WHERE b."wish_id" = ${params.wish.id}::uuid
  `);
  const desired = computeAggregateWishStatus(
    params.wish.status,
    rows.map((row) => row.status),
  );
  if (!desired) {
    return {
      transitioned: false,
      fromStatus: params.wish.status,
      toStatus: params.wish.status,
    };
  }

  await tx.wish.update({
    where: { id: params.wish.id },
    data: { status: desired },
  });
  await tx.wishStatusHistory.create({
    data: {
      wishId: params.wish.id,
      fromStatus: params.wish.status,
      toStatus: desired,
      actorUserId: params.actorUserId,
      reason: params.reason,
      exceptionApproved: false,
      metadata: params.metadata as Prisma.InputJsonValue,
    },
  });
  await writeAudit(tx, {
    actorUserId: params.actorUserId,
    workspaceId: params.wish.workspaceId,
    action: "wish.transitioned",
    entityType: "wish",
    entityId: params.wish.id,
    changeSummary: {
      fromStatus: params.wish.status,
      toStatus: desired,
      hasReason: true,
      categoryChanged: false,
      governanceScope: "private_manager",
      trigger: params.trigger,
      ...params.metadata,
    },
    requestId: params.requestId,
  });
  return {
    transitioned: true,
    fromStatus: params.wish.status,
    toStatus: desired,
  };
}
