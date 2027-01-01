import { getPrismaClient } from "@/lib/db/prisma";
import { RETENTION_DAYS, retentionCutoff } from "@/lib/legal/retention";

// 2027-01-01 C-14 (ADR-0009 §1.5): delete rows that exceeded the retention
// periods published in the privacy policy. Pending email outbox rows are never
// deleted so queued notifications are not lost; sent/failed rows age out by
// updated_at. Returns per-table deletion counts for operational logs.

export interface RetentionCleanupResult {
  deleted: {
    notifications: number;
    emailOutbox: number;
    idempotencyKeys: number;
    rateLimitCounters: number;
    auditLogs: number;
  };
  cutoffAt: string;
}

export async function runRetentionCleanup(
  options: { now?: Date } = {},
): Promise<RetentionCleanupResult> {
  const now = options.now ?? new Date();
  const prisma = getPrismaClient();

  return prisma.$transaction(
    async (tx) => {
      const notifications = await tx.notification.deleteMany({
        where: {
          createdAt: {
            lt: retentionCutoff(now, RETENTION_DAYS.notifications),
          },
        },
      });
      const emailOutbox = await tx.emailOutbox.deleteMany({
        where: {
          status: { in: ["sent", "failed"] },
          updatedAt: {
            lt: retentionCutoff(now, RETENTION_DAYS.emailOutbox),
          },
        },
      });
      const idempotencyKeys = await tx.idempotencyKey.deleteMany({
        where: {
          createdAt: {
            lt: retentionCutoff(now, RETENTION_DAYS.idempotencyKeys),
          },
        },
      });
      const auditLogs = await tx.auditLog.deleteMany({
        where: {
          createdAt: {
            lt: retentionCutoff(now, RETENTION_DAYS.auditLogs),
          },
        },
      });
      const rateLimitCounters = await tx.$executeRaw`
        DELETE FROM "rate_limit_counters"
        WHERE "window_start" < ${retentionCutoff(now, RETENTION_DAYS.rateLimitCounters)}
      `;

      return {
        deleted: {
          notifications: notifications.count,
          emailOutbox: emailOutbox.count,
          idempotencyKeys: idempotencyKeys.count,
          rateLimitCounters: Number(rateLimitCounters),
          auditLogs: auditLogs.count,
        },
        cutoffAt: now.toISOString(),
      };
    },
    { timeout: 30_000 },
  );
}
