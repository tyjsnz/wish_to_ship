import { hasPrismaErrorCode } from "@/lib/db/errors";
import { getPrismaClient } from "@/lib/db/prisma";
import {
  canChangeMemberRole,
  canRemoveMember,
  canTransferOwnership,
  canViewInvitations,
  isInvitableRole,
  type WorkspaceRole,
} from "@/modules/access/policy";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import type {
  WorkspaceMemberView,
  WorkspaceMembersView,
  WorkspaceOverviewView,
  WorkspaceView,
} from "@/modules/workspace/dto";
import { lockAuthorizedWorkspace, parseWorkspaceRole } from "./access";
import {
  alreadyWorkspaceOwner,
  lastOwnerProtected,
  memberNotFound,
  roleUnchanged,
  workspaceActionForbidden,
  workspaceNotFound,
  workspaceSlugTaken,
} from "@/modules/workspace/errors";
import type {
  CreateWorkspaceInput,
  MemberActionInput,
  TransferOwnershipInput,
  UpdateMemberRoleInput,
} from "@/modules/workspace/validation";

interface MutationMeta {
  requestId?: string;
}

function roleOf(value: string): WorkspaceRole {
  return parseWorkspaceRole(value);
}

function visibilityOf(value: string): "private" | "public" {
  return value === "public" ? "public" : "private";
}

export async function createWorkspace(
  actor: Actor,
  input: CreateWorkspaceInput,
  meta: MutationMeta = {},
): Promise<WorkspaceView> {
  const db = getPrismaClient();

  try {
    return await db.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          slug: input.slug,
          name: input.name,
          description: input.description ?? null,
          ownerUserId: actor.id,
          visibility: "private",
        },
        select: {
          id: true,
          slug: true,
          name: true,
          description: true,
          visibility: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      await tx.workspaceMembership.create({
        data: {
          workspaceId: workspace.id,
          userId: actor.id,
          role: "owner",
        },
      });
      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: workspace.id,
        action: "workspace.created",
        entityType: "workspace",
        entityId: workspace.id,
        changeSummary: {
          slug: input.slug,
          name: input.name,
          initialRole: "owner",
        },
        requestId: meta.requestId,
      });

      return {
        id: workspace.id,
        slug: workspace.slug,
        name: workspace.name,
        description: workspace.description,
        visibility: visibilityOf(workspace.visibility),
        role: "owner",
        memberCount: 1,
        createdAt: workspace.createdAt.toISOString(),
        updatedAt: workspace.updatedAt.toISOString(),
      };
    });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2002")) {
      throw workspaceSlugTaken();
    }
    throw error;
  }
}

export async function listWorkspacesForActor(
  actor: Actor,
): Promise<WorkspaceView[]> {
  const rows = await getPrismaClient().workspaceMembership.findMany({
    where: {
      userId: actor.id,
      workspace: { archivedAt: null },
    },
    select: {
      role: true,
      workspace: {
        select: {
          id: true,
          slug: true,
          name: true,
          description: true,
          visibility: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { memberships: true } },
        },
      },
    },
  });

  return rows
    .map((row): WorkspaceView => {
      const workspace = row.workspace;
      return {
        id: workspace.id,
        slug: workspace.slug,
        name: workspace.name,
        description: workspace.description,
        visibility: visibilityOf(workspace.visibility),
        role: roleOf(row.role),
        memberCount: workspace._count.memberships,
        createdAt: workspace.createdAt.toISOString(),
        updatedAt: workspace.updatedAt.toISOString(),
      };
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function getWorkspaceOverview(
  actor: Actor,
  slug: string,
): Promise<WorkspaceOverviewView> {
  const db = getPrismaClient();
  const membership = await db.workspaceMembership.findFirst({
    where: {
      userId: actor.id,
      workspace: { slug, archivedAt: null },
    },
    select: {
      role: true,
      workspace: {
        select: {
          id: true,
          slug: true,
          name: true,
          description: true,
          visibility: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { memberships: true } },
        },
      },
    },
  });
  if (!membership) {
    throw workspaceNotFound();
  }

  const role = roleOf(membership.role);
  const workspace = membership.workspace;
  const pendingInvitationCount = canViewInvitations(role)
    ? await db.workspaceInvitation.count({
        where: {
          workspaceId: workspace.id,
          status: "pending",
          expiresAt: { gt: new Date() },
        },
      })
    : null;

  return {
    id: workspace.id,
    slug: workspace.slug,
    name: workspace.name,
    description: workspace.description,
    visibility: visibilityOf(workspace.visibility),
    role,
    memberCount: workspace._count.memberships,
    pendingInvitationCount,
    createdAt: workspace.createdAt.toISOString(),
    updatedAt: workspace.updatedAt.toISOString(),
  };
}

export async function getWorkspaceMembersView(
  actor: Actor,
  slug: string,
): Promise<WorkspaceMembersView> {
  const db = getPrismaClient();
  const viewer = await db.workspaceMembership.findFirst({
    where: {
      userId: actor.id,
      workspace: { slug, archivedAt: null },
    },
    select: {
      role: true,
      workspace: { select: { id: true, slug: true, name: true } },
    },
  });
  if (!viewer) {
    throw workspaceNotFound();
  }

  const role = roleOf(viewer.role);
  const memberRows = await db.workspaceMembership.findMany({
    where: {
      workspaceId: viewer.workspace.id,
      user: { deletedAt: null },
    },
    select: {
      userId: true,
      role: true,
      createdAt: true,
      user: { select: { displayName: true, email: true } },
    },
  });
  const roleOrder: Record<WorkspaceRole, number> = {
    owner: 0,
    admin: 1,
    member: 2,
  };
  const members: WorkspaceMemberView[] = memberRows
    .map((row) => ({
      userId: row.userId,
      displayName: row.user.displayName,
      email: row.user.email,
      role: roleOf(row.role),
      joinedAt: row.createdAt.toISOString(),
    }))
    .sort(
      (left, right) =>
        roleOrder[left.role] - roleOrder[right.role] ||
        left.displayName.localeCompare(right.displayName),
    );

  const invitations = canViewInvitations(role)
    ? (
        await db.workspaceInvitation.findMany({
          where: {
            workspaceId: viewer.workspace.id,
            status: "pending",
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            invitedEmail: true,
            role: true,
            status: true,
            expiresAt: true,
            createdAt: true,
            inviter: { select: { displayName: true } },
          },
        })
      ).flatMap((invitation) => {
        if (
          invitation.status !== "pending" ||
          !isInvitableRole(invitation.role)
        ) {
          return [];
        }
        return [
          {
            id: invitation.id,
            invitedEmail: invitation.invitedEmail,
            role: invitation.role,
            status: "pending" as const,
            expiresAt: invitation.expiresAt.toISOString(),
            createdAt: invitation.createdAt.toISOString(),
            invitedByName: invitation.inviter.displayName,
          },
        ];
      })
    : [];

  return {
    workspace: viewer.workspace,
    currentRole: role,
    members,
    invitations,
  };
}

export async function changeWorkspaceMemberRole(
  actor: Actor,
  slug: string,
  targetUserId: string,
  input: UpdateMemberRoleInput,
  meta: MutationMeta = {},
): Promise<WorkspaceMemberView> {
  return getPrismaClient().$transaction(async (tx) => {
    const access = await lockAuthorizedWorkspace(tx, actor.id, slug);
    if (access.actorRole !== "owner") {
      throw workspaceActionForbidden();
    }

    const target = await tx.workspaceMembership.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: access.workspaceId,
          userId: targetUserId,
        },
      },
      select: {
        id: true,
        userId: true,
        role: true,
        createdAt: true,
        user: { select: { displayName: true, email: true, deletedAt: true } },
      },
    });
    if (!target || target.user.deletedAt) {
      throw memberNotFound();
    }

    const targetRole = roleOf(target.role);
    if (targetRole === "owner") {
      throw lastOwnerProtected();
    }
    if (!canChangeMemberRole(access.actorRole, targetRole, input.role)) {
      throw workspaceActionForbidden();
    }
    if (targetRole === input.role) {
      throw roleUnchanged();
    }

    await tx.workspaceMembership.update({
      where: { id: target.id },
      data: { role: input.role },
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: access.workspaceId,
      action: "membership.role_changed",
      entityType: "workspace_membership",
      entityId: target.id,
      changeSummary: {
        targetUserId,
        fromRole: targetRole,
        toRole: input.role,
        reason: input.reason ?? null,
      },
      requestId: meta.requestId,
    });

    return {
      userId: target.userId,
      displayName: target.user.displayName,
      email: target.user.email,
      role: input.role,
      joinedAt: target.createdAt.toISOString(),
    };
  });
}

export async function removeWorkspaceMember(
  actor: Actor,
  slug: string,
  targetUserId: string,
  input: MemberActionInput,
  meta: MutationMeta = {},
): Promise<void> {
  await getPrismaClient().$transaction(async (tx) => {
    const access = await lockAuthorizedWorkspace(tx, actor.id, slug);
    if (access.actorRole === "member") {
      throw workspaceActionForbidden();
    }

    const target = await tx.workspaceMembership.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: access.workspaceId,
          userId: targetUserId,
        },
      },
      select: {
        id: true,
        userId: true,
        role: true,
        user: { select: { deletedAt: true } },
      },
    });
    if (!target || target.user.deletedAt) {
      throw memberNotFound();
    }

    const targetRole = roleOf(target.role);
    if (targetRole === "owner") {
      if (access.actorRole === "owner") {
        throw lastOwnerProtected();
      }
      throw workspaceActionForbidden();
    }
    if (!canRemoveMember(access.actorRole, targetRole)) {
      throw workspaceActionForbidden();
    }

    await tx.workspaceMembership.delete({ where: { id: target.id } });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: access.workspaceId,
      action: "membership.removed",
      entityType: "workspace_membership",
      entityId: target.id,
      changeSummary: {
        targetUserId,
        previousRole: targetRole,
        reason: input.reason ?? null,
      },
      requestId: meta.requestId,
    });
  });
}

export async function transferWorkspaceOwnership(
  actor: Actor,
  slug: string,
  input: TransferOwnershipInput,
  meta: MutationMeta = {},
): Promise<{ ownerUserId: string }> {
  return getPrismaClient().$transaction(async (tx) => {
    const access = await lockAuthorizedWorkspace(tx, actor.id, slug);
    if (!canTransferOwnership(access.actorRole)) {
      throw workspaceActionForbidden();
    }
    if (access.ownerUserId !== actor.id) {
      throw new Error("Workspace owner invariant is inconsistent.");
    }

    const target = await tx.workspaceMembership.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: access.workspaceId,
          userId: input.userId,
        },
      },
      select: {
        id: true,
        userId: true,
        role: true,
        user: { select: { deletedAt: true } },
      },
    });
    if (!target || target.user.deletedAt) {
      throw memberNotFound();
    }
    if (target.role === "owner") {
      throw alreadyWorkspaceOwner();
    }

    // Demote first so the partial unique index never sees two owner rows.
    await tx.workspaceMembership.update({
      where: { id: access.actorMembershipId },
      data: { role: "admin" },
    });
    await tx.workspaceMembership.update({
      where: { id: target.id },
      data: { role: "owner" },
    });
    await tx.workspace.update({
      where: { id: access.workspaceId },
      data: { ownerUserId: target.userId },
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: access.workspaceId,
      action: "workspace.ownership_transferred",
      entityType: "workspace",
      entityId: access.workspaceId,
      changeSummary: {
        fromUserId: actor.id,
        toUserId: target.userId,
        previousOwnerRole: "admin",
        reason: input.reason ?? null,
      },
      requestId: meta.requestId,
    });

    return { ownerUserId: target.userId };
  });
}
