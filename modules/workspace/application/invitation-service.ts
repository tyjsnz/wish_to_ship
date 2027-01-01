import { hasPrismaErrorCode } from "@/lib/db/errors";
import { getPrismaClient } from "@/lib/db/prisma";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/http/rate-limit";
import { getServerEnv } from "@/lib/config/env";
import { logger } from "@/lib/observability/logger";
import { createEmailProvider, type EmailProvider } from "@/lib/providers/email";
import {
  canInvite,
  canRevokeInvitation,
  isInvitableRole,
  WORKSPACE_ROLE_LABELS,
} from "@/modules/access/policy";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import {
  generateOpaqueToken,
  hasOpaqueTokenShape,
  hashOpaqueToken,
  normalizeEmail,
} from "@/modules/auth/token";
import type {
  AcceptedInvitationView,
  CreatedInvitationView,
  InvitationPreviewView,
  PendingInvitationView,
} from "@/modules/workspace/dto";
import { lockAuthorizedWorkspace } from "./access";
import {
  alreadyWorkspaceMember,
  invitationAlreadyPending,
  invitationEmailDeliveryFailed,
  invitationEmailMismatch,
  invitationExpired,
  invitationNotFound,
  invitationNotPending,
  workspaceActionForbidden,
} from "@/modules/workspace/errors";
import type { InviteMemberInput } from "@/modules/workspace/validation";

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface InvitationOptions {
  requestId?: string;
  now?: Date;
  emailProvider?: EmailProvider;
  appUrl?: string;
}

function roleOfInvitation(value: string) {
  if (!isInvitableRole(value)) {
    throw new Error("Invalid invitation role stored in the database.");
  }
  return value;
}

export async function createWorkspaceInvitation(
  actor: Actor,
  slug: string,
  input: InviteMemberInput,
  options: InvitationOptions = {},
): Promise<CreatedInvitationView> {
  const now = options.now ?? new Date();
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
  const token = generateOpaqueToken();
  const tokenHash = hashOpaqueToken(token);
  const db = getPrismaClient();

  let created: {
    invitation: PendingInvitationView;
    workspaceId: string;
    workspaceName: string;
  };

  try {
    created = await db.$transaction(async (tx) => {
      const access = await lockAuthorizedWorkspace(tx, actor.id, slug);
      if (!canInvite(access.actorRole, input.role)) {
        throw workspaceActionForbidden();
      }
      await enforceRateLimit(tx, actor.id, RATE_LIMITS.workspaceInvite);

      const existingUser = await tx.appUser.findFirst({
        where: { email: input.email, deletedAt: null },
        select: {
          id: true,
          memberships: {
            where: { workspaceId: access.workspaceId },
            select: { id: true },
          },
        },
      });
      if (existingUser && existingUser.memberships.length > 0) {
        throw alreadyWorkspaceMember();
      }

      await tx.workspaceInvitation.updateMany({
        where: {
          workspaceId: access.workspaceId,
          invitedEmail: input.email,
          status: "pending",
          expiresAt: { lte: now },
        },
        data: { status: "expired" },
      });

      const pending = await tx.workspaceInvitation.findFirst({
        where: {
          workspaceId: access.workspaceId,
          invitedEmail: input.email,
          status: "pending",
        },
        select: { id: true },
      });
      if (pending) {
        throw invitationAlreadyPending();
      }

      const invitation = await tx.workspaceInvitation.create({
        data: {
          workspaceId: access.workspaceId,
          invitedEmail: input.email,
          invitedBy: actor.id,
          role: input.role,
          tokenHash,
          status: "pending",
          expiresAt,
        },
        select: {
          id: true,
          invitedEmail: true,
          role: true,
          expiresAt: true,
          createdAt: true,
        },
      });
      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: access.workspaceId,
        action: "invitation.created",
        entityType: "workspace_invitation",
        entityId: invitation.id,
        changeSummary: {
          role: input.role,
          expiresAt: expiresAt.toISOString(),
        },
        requestId: options.requestId,
      });

      return {
        invitation: {
          id: invitation.id,
          invitedEmail: invitation.invitedEmail,
          role: roleOfInvitation(invitation.role),
          status: "pending" as const,
          expiresAt: invitation.expiresAt.toISOString(),
          createdAt: invitation.createdAt.toISOString(),
          invitedByName: actor.displayName,
        },
        workspaceId: access.workspaceId,
        workspaceName: access.name,
      };
    });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2002")) {
      throw invitationAlreadyPending();
    }
    throw error;
  }

  const appUrl = options.appUrl ?? getServerEnv().APP_URL;
  const invitationUrl = new URL(
    `/invitations/${encodeURIComponent(token)}`,
    appUrl,
  ).toString();
  const provider = options.emailProvider ?? createEmailProvider();
  const roleLabel = WORKSPACE_ROLE_LABELS[input.role];

  try {
    await provider.send({
      kind: "workspace_invitation",
      to: input.email,
      subject: `${actor.displayName} 邀请你加入「${created.workspaceName}」`,
      text: [
        "你好，",
        `${actor.displayName} 邀请你以 ${roleLabel} 身份加入 Wish to Ship 工作区「${created.workspaceName}」。`,
        "请先登录与邀请邮箱匹配的账号，然后打开下面的链接接受邀请：",
        invitationUrl,
        `邀请将在 ${expiresAt.toISOString()} 失效，且只能使用一次。`,
        "如果这不是给你的邀请，请忽略这封邮件。",
      ].join("\n\n"),
      metadata: {
        invitationId: created.invitation.id,
        workspaceId: created.workspaceId,
        expiresAt: expiresAt.toISOString(),
      },
    });
  } catch (error) {
    logger.error("invitation_email_failed", {
      requestId: options.requestId,
      invitationId: created.invitation.id,
      workspaceId: created.workspaceId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw invitationEmailDeliveryFailed();
  }

  return { ...created.invitation, delivery: "sent" };
}

export async function revokeWorkspaceInvitation(
  actor: Actor,
  slug: string,
  invitationId: string,
  options: { requestId?: string } = {},
): Promise<void> {
  await getPrismaClient().$transaction(async (tx) => {
    const access = await lockAuthorizedWorkspace(tx, actor.id, slug);
    if (access.actorRole === "member") {
      throw workspaceActionForbidden();
    }

    const invitation = await tx.workspaceInvitation.findFirst({
      where: { id: invitationId, workspaceId: access.workspaceId },
      select: { id: true, role: true, status: true },
    });
    if (!invitation) {
      throw invitationNotFound();
    }

    const invitedRole = roleOfInvitation(invitation.role);
    if (!canRevokeInvitation(access.actorRole, invitedRole)) {
      throw workspaceActionForbidden();
    }
    if (invitation.status !== "pending") {
      throw invitationNotPending();
    }

    await tx.workspaceInvitation.update({
      where: { id: invitation.id },
      data: { status: "revoked" },
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: access.workspaceId,
      action: "invitation.revoked",
      entityType: "workspace_invitation",
      entityId: invitation.id,
      changeSummary: { role: invitedRole },
      requestId: options.requestId,
    });
  });
}

export async function getInvitationPreview(
  actor: Actor,
  token: string,
  options: { now?: Date } = {},
): Promise<InvitationPreviewView> {
  if (!hasOpaqueTokenShape(token)) {
    throw invitationNotFound();
  }
  const invitation = await getPrismaClient().workspaceInvitation.findUnique({
    where: { tokenHash: hashOpaqueToken(token) },
    select: {
      invitedEmail: true,
      role: true,
      status: true,
      expiresAt: true,
      workspace: { select: { name: true, archivedAt: true } },
    },
  });
  if (!invitation || invitation.workspace.archivedAt) {
    throw invitationNotFound();
  }
  if (normalizeEmail(actor.email) !== invitation.invitedEmail) {
    throw invitationEmailMismatch();
  }

  const now = options.now ?? new Date();
  if (
    invitation.status === "expired" ||
    (invitation.status === "pending" && invitation.expiresAt <= now)
  ) {
    throw invitationExpired();
  }
  if (invitation.status !== "pending") {
    throw invitationNotPending();
  }

  return {
    workspaceName: invitation.workspace.name,
    role: roleOfInvitation(invitation.role),
    expiresAt: invitation.expiresAt.toISOString(),
  };
}

export async function acceptWorkspaceInvitation(
  actor: Actor,
  token: string,
  options: { requestId?: string; now?: Date } = {},
): Promise<AcceptedInvitationView> {
  if (!hasOpaqueTokenShape(token)) {
    throw invitationNotFound();
  }
  const tokenHash = hashOpaqueToken(token);
  const now = options.now ?? new Date();

  try {
    return await getPrismaClient().$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "workspace_invitations"
        WHERE "token_hash" = ${tokenHash}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw invitationNotFound();
      }

      const invitation = await tx.workspaceInvitation.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          workspaceId: true,
          invitedEmail: true,
          role: true,
          status: true,
          expiresAt: true,
          workspace: {
            select: { slug: true, name: true, archivedAt: true },
          },
        },
      });
      if (!invitation || invitation.workspace.archivedAt) {
        throw invitationNotFound();
      }
      if (normalizeEmail(actor.email) !== invitation.invitedEmail) {
        throw invitationEmailMismatch();
      }
      if (
        invitation.status === "expired" ||
        (invitation.status === "pending" && invitation.expiresAt <= now)
      ) {
        throw invitationExpired();
      }
      if (invitation.status !== "pending") {
        throw invitationNotPending();
      }

      const role = roleOfInvitation(invitation.role);
      const existing = await tx.workspaceMembership.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: invitation.workspaceId,
            userId: actor.id,
          },
        },
        select: { id: true },
      });
      if (existing) {
        throw alreadyWorkspaceMember();
      }

      const membership = await tx.workspaceMembership.create({
        data: {
          workspaceId: invitation.workspaceId,
          userId: actor.id,
          role,
        },
        select: { id: true },
      });
      await tx.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { status: "accepted", acceptedBy: actor.id },
      });
      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: invitation.workspaceId,
        action: "invitation.accepted",
        entityType: "workspace_invitation",
        entityId: invitation.id,
        changeSummary: {
          role,
          membershipId: membership.id,
          acceptedByUserId: actor.id,
        },
        requestId: options.requestId,
      });

      return {
        workspaceSlug: invitation.workspace.slug,
        workspaceName: invitation.workspace.name,
        role,
      };
    });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2002")) {
      throw alreadyWorkspaceMember();
    }
    throw error;
  }
}
