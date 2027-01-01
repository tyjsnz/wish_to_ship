import type { Prisma } from "@/lib/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { AppError } from "@/lib/http/errors";
import type { Actor } from "@/modules/auth/types";
import type { WishDbClient } from "@/modules/wish/application/access";

import {
  enqueueNotificationEmails,
  type NotificationEmailDraft,
} from "./outbox-service";

// 2026-12-31 M5 (ADR-0007 §5): minimal in-app notifications written inside business transactions.

export interface NotificationDto {
  id: string;
  eventType: string;
  title: string;
  body: string;
  targetType: string | null;
  targetId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface CreateNotificationInput {
  recipientUserId: string;
  eventType: string;
  title: string;
  body: string;
  targetType?: "wish" | "delivery" | "build_project" | null;
  targetId?: string | null;
}

export async function createNotifications(
  tx: Prisma.TransactionClient,
  items: CreateNotificationInput[],
): Promise<void> {
  if (items.length === 0) return;
  // 2027-01-01 M6 (ADR-0008 §1.1): write in-app notifications and enqueue the
  // matching email outbox rows in the same transaction.
  const drafts: NotificationEmailDraft[] = [];
  for (const item of items) {
    const created = await tx.notification.create({
      data: {
        recipientUserId: item.recipientUserId,
        eventType: item.eventType,
        title: item.title,
        body: item.body,
        targetType: item.targetType ?? null,
        targetId: item.targetId ?? null,
      },
      select: { id: true },
    });
    drafts.push({
      notificationId: created.id,
      recipientUserId: item.recipientUserId,
      eventType: item.eventType,
      title: item.title,
      body: item.body,
      targetType: item.targetType ?? null,
      targetId: item.targetId ?? null,
    });
  }
  await enqueueNotificationEmails(tx, drafts);
}

/** Active Wish managers: the personal/workspace creator plus workspace Owner/Admin members. */
export async function collectWishManagerUserIds(
  db: WishDbClient,
  wish: { ownerUserId: string; workspaceId: string | null },
): Promise<string[]> {
  const ids = new Set<string>([wish.ownerUserId]);
  if (wish.workspaceId) {
    const memberships = await db.workspaceMembership.findMany({
      where: {
        workspaceId: wish.workspaceId,
        role: { in: ["owner", "admin"] },
        workspace: { archivedAt: null },
      },
      select: { userId: true },
    });
    for (const membership of memberships) ids.add(membership.userId);
  }
  return [...ids];
}

function toNotificationDto(row: {
  id: string;
  eventType: string;
  title: string;
  body: string;
  targetType: string | null;
  targetId: string | null;
  readAt: Date | null;
  createdAt: Date;
}): NotificationDto {
  return {
    id: row.id,
    eventType: row.eventType,
    title: row.title,
    body: row.body,
    targetType: row.targetType,
    targetId: row.targetId,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listNotificationsForActor(
  actor: Actor,
  db: WishDbClient = getPrismaClient(),
): Promise<{ items: NotificationDto[]; unreadCount: number }> {
  const [rows, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: { recipientUserId: actor.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    }),
    db.notification.count({
      where: { recipientUserId: actor.id, readAt: null },
    }),
  ]);
  return { items: rows.map(toNotificationDto), unreadCount };
}

export async function countUnreadNotifications(
  actorId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<number> {
  return db.notification.count({
    where: { recipientUserId: actorId, readAt: null },
  });
}

export async function markNotificationRead(
  actor: Actor,
  notificationId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<NotificationDto> {
  const existing = await db.notification.findFirst({
    where: { id: notificationId, recipientUserId: actor.id },
  });
  if (!existing) {
    throw new AppError({
      code: "NOTIFICATION_NOT_FOUND",
      status: 404,
      message: "通知不存在或你无权访问。",
    });
  }
  if (existing.readAt) {
    return toNotificationDto(existing);
  }
  const updated = await db.notification.update({
    where: { id: existing.id },
    data: { readAt: new Date() },
  });
  return toNotificationDto(updated);
}
