import { randomUUID } from "node:crypto";

import { writeAudit } from "@/modules/audit/audit";
import { normalizeEmail } from "@/modules/auth/token";
import type { Actor } from "@/modules/auth/types";
import { getPrismaClient } from "@/lib/db/prisma";
import { AppError } from "@/lib/http/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/http/rate-limit";
import { lockActorRowForCreate } from "@/modules/wish/application/wish-service";

import type { AccountDeleteInput } from "./validation";

// 2027-01-01 C-14 (ADR-0009 §1.4): self-service account deletion as
// anonymization. Login credentials and personal side tables are removed, the
// profile row becomes a tombstone so Restrict FKs on authored business content
// stay valid, and the old Auth.js identity releases the email for a fresh,
// unrelated account.

export interface AccountDeletionMeta {
  requestId?: string;
}

export async function deleteAccount(
  actor: Actor,
  input: AccountDeleteInput,
  meta: AccountDeletionMeta = {},
): Promise<{ deleted: true }> {
  const prisma = getPrismaClient();

  return prisma.$transaction(
    async (tx) => {
      await lockActorRowForCreate(tx, actor.id);

      const user = await tx.appUser.findUnique({
        where: { id: actor.id },
        select: { id: true, email: true, authSubject: true, deletedAt: true },
      });
      if (!user || user.deletedAt) {
        throw new AppError({
          code: "AUTHENTICATION_REQUIRED",
          status: 401,
          message: "请先登录后再继续。",
        });
      }

      if (normalizeEmail(input.confirmEmail) !== normalizeEmail(user.email)) {
        throw new AppError({
          code: "VALIDATION_ERROR",
          status: 400,
          message: "提交的内容有误，请检查后重试。",
          details: {
            fields: {
              confirmEmail: ["输入的邮箱与当前登录邮箱不一致。"],
            },
          },
        });
      }

      const blockedWorkspaces = await tx.workspace.findMany({
        where: {
          ownerUserId: actor.id,
          memberships: { some: { userId: { not: actor.id } } },
        },
        orderBy: { createdAt: "asc" },
        select: { slug: true, name: true },
      });
      if (blockedWorkspaces.length > 0) {
        throw new AppError({
          code: "ACCOUNT_DELETION_BLOCKED",
          status: 409,
          message:
            "你仍是包含其他成员的工作区的所有者，请先转让所有权或移除其他成员后再注销账号。",
          details: { workspaces: blockedWorkspaces },
        });
      }

      await enforceRateLimit(tx, actor.id, RATE_LIMITS.accountDelete);

      const now = new Date();
      const placeholderEmail = `deleted+${randomUUID()}@deleted.invalid`;

      // Withdraw pending invitations this user sent; keep accepted history.
      await tx.workspaceInvitation.updateMany({
        where: { invitedBy: actor.id, status: "pending" },
        data: { status: "revoked" },
      });
      await tx.workspaceMembership.deleteMany({
        where: { userId: actor.id },
      });
      await tx.notification.deleteMany({
        where: { recipientUserId: actor.id },
      });
      await tx.emailOutbox.deleteMany({
        where: { recipientUserId: actor.id },
      });
      await tx.idempotencyKey.deleteMany({
        where: { actorUserId: actor.id },
      });

      // Remove authentication credentials and detach the old Auth.js identity:
      // clearing its email lets the address sign up for a brand-new account.
      await tx.session.deleteMany({ where: { userId: user.authSubject } });
      await tx.account.deleteMany({ where: { userId: user.authSubject } });
      await tx.verificationToken.deleteMany({
        where: { identifier: normalizeEmail(user.email) },
      });
      await tx.user.update({
        where: { id: user.authSubject },
        data: { email: null, name: null, image: null, emailVerified: null },
      });

      await tx.appUser.update({
        where: { id: actor.id },
        data: {
          email: placeholderEmail,
          displayName: "已注销用户",
          avatarUrl: null,
          bio: null,
          isPlatformModerator: false,
          deletedAt: now,
        },
      });

      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: null,
        action: "account.deleted",
        entityType: "account",
        entityId: actor.id,
        changeSummary: { anonymized: true },
        requestId: meta.requestId,
      });

      return { deleted: true as const };
    },
    { timeout: 30_000 },
  );
}
