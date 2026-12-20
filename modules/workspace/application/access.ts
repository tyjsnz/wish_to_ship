import type { Prisma } from "@/lib/generated/prisma/client";
import { isWorkspaceRole, type WorkspaceRole } from "@/modules/access/policy";
import { workspaceNotFound } from "@/modules/workspace/errors";

export interface LockedWorkspace {
  workspaceId: string;
  slug: string;
  name: string;
  ownerUserId: string;
  actorMembershipId: string;
  actorRole: WorkspaceRole;
}

export function parseWorkspaceRole(value: string): WorkspaceRole {
  if (!isWorkspaceRole(value)) {
    throw new Error("Invalid workspace role stored in the database.");
  }
  return value;
}

/**
 * Resolve membership by slug and then serialize membership mutations on the
 * workspace row. This makes the last-owner and ownership-transfer checks true
 * under concurrent requests. A non-member receives the same result as a
 * missing workspace.
 */
export async function lockAuthorizedWorkspace(
  tx: Prisma.TransactionClient,
  actorUserId: string,
  slug: string,
): Promise<LockedWorkspace> {
  const membership = await tx.workspaceMembership.findFirst({
    where: {
      userId: actorUserId,
      workspace: { slug, archivedAt: null },
    },
    select: { workspaceId: true },
  });
  if (!membership) {
    throw workspaceNotFound();
  }

  await tx.$queryRaw`
    SELECT "id"
    FROM "workspaces"
    WHERE "id" = ${membership.workspaceId}::uuid
    FOR UPDATE
  `;

  const workspace = await tx.workspace.findUnique({
    where: { id: membership.workspaceId },
    select: {
      id: true,
      slug: true,
      name: true,
      ownerUserId: true,
      archivedAt: true,
    },
  });
  if (!workspace || workspace.archivedAt) {
    throw workspaceNotFound();
  }

  const freshMembership = await tx.workspaceMembership.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: workspace.id,
        userId: actorUserId,
      },
    },
    select: { id: true, role: true },
  });
  if (!freshMembership) {
    throw workspaceNotFound();
  }

  return {
    workspaceId: workspace.id,
    slug: workspace.slug,
    name: workspace.name,
    ownerUserId: workspace.ownerUserId,
    actorMembershipId: freshMembership.id,
    actorRole: parseWorkspaceRole(freshMembership.role),
  };
}
