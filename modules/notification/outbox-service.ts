import { getPrismaClient } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { logger } from "@/lib/observability/logger";
import { createEmailProvider } from "@/lib/providers/email";
import type { EmailProvider } from "@/lib/providers/email/types";

import {
  EMAIL_OUTBOX_BASE_DELAY_MS,
  EMAIL_OUTBOX_BATCH_LIMIT,
  EMAIL_OUTBOX_ERROR_MAX_LENGTH,
  EMAIL_OUTBOX_MAX_ATTEMPTS,
  EMAIL_OUTBOX_MAX_BATCH_LIMIT,
  EMAIL_OUTBOX_MAX_DELAY_MS,
  EMAIL_OUTBOX_RATE_LIMIT_RETENTION_MS,
} from "./constants";
import { buildNotificationEmailContent } from "./email-template";

// 2027-01-01 M6 (ADR-0008 §1.1): durable notification email outbox.

export interface NotificationEmailDraft {
  notificationId: string;
  recipientUserId: string;
  eventType: string;
  title: string;
  body: string;
  targetType?: string | null;
  targetId?: string | null;
}

export interface OutboxProcessResult {
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
}

interface OutboxRow {
  id: string;
  event_type: string;
  recipient_email: string;
  subject: string;
  body_text: string;
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date;
}

export function buildOutboxDedupeKey(notificationId: string): string {
  return `notification:${notificationId}`;
}

/** Backoff after the Nth failure: 1m, 2m, 4m, 8m, 16m (capped at 1h). */
export function computeNextAttemptAt(
  now: Date,
  attemptsAfterFailure: number,
): Date {
  const exponent = Math.max(0, Math.min(attemptsAfterFailure - 1, 10));
  const delay = Math.min(
    EMAIL_OUTBOX_BASE_DELAY_MS * 2 ** exponent,
    EMAIL_OUTBOX_MAX_DELAY_MS,
  );
  return new Date(now.getTime() + delay);
}

/** Keep provider errors useful for operators while removing recipient emails. */
export function sanitizeOutboxError(error: unknown): string {
  const raw =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === "string"
        ? error
        : "Unknown email delivery error";
  const redacted = raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/\s+/g, " ")
    .trim();
  const truncated = redacted.slice(0, EMAIL_OUTBOX_ERROR_MAX_LENGTH).trim();
  return truncated.length > 0 ? truncated : "Unknown email delivery error";
}

/**
 * Enqueue one outbox row per in-app notification inside the caller's
 * transaction. Skipped if the recipient has no usable email.
 */
export async function enqueueNotificationEmails(
  tx: Prisma.TransactionClient,
  drafts: NotificationEmailDraft[],
): Promise<void> {
  if (drafts.length === 0) return;

  const recipientIds = [...new Set(drafts.map((d) => d.recipientUserId))];
  const users = await tx.appUser.findMany({
    where: { id: { in: recipientIds } },
    select: { id: true, email: true, deletedAt: true },
  });
  const emailById = new Map(
    users
      .filter((user) => user.deletedAt === null && user.email.includes("@"))
      .map((user) => [user.id, user.email]),
  );

  const rows = drafts.flatMap((draft) => {
    const recipientEmail = emailById.get(draft.recipientUserId);
    if (!recipientEmail) return [];
    const content = buildNotificationEmailContent({
      title: draft.title,
      body: draft.body,
      targetType: draft.targetType ?? null,
      targetId: draft.targetId ?? null,
    });
    return [
      {
        eventType: draft.eventType,
        recipientUserId: draft.recipientUserId,
        recipientEmail,
        subject: content.subject,
        bodyText: content.text,
        maxAttempts: EMAIL_OUTBOX_MAX_ATTEMPTS,
        dedupeKey: buildOutboxDedupeKey(draft.notificationId),
      },
    ];
  });
  if (rows.length === 0) return;

  await tx.emailOutbox.createMany({ data: rows, skipDuplicates: true });
}

/**
 * Claim due pending rows with FOR UPDATE SKIP LOCKED, attempt delivery, and
 * record success/retry/exhaustion. Also prunes stale rate-limit buckets.
 */
export async function processEmailOutbox(
  options: {
    provider?: EmailProvider;
    limit?: number;
    now?: Date;
  } = {},
): Promise<OutboxProcessResult> {
  const limit = Math.min(
    Math.max(1, options.limit ?? EMAIL_OUTBOX_BATCH_LIMIT),
    EMAIL_OUTBOX_MAX_BATCH_LIMIT,
  );
  const now = options.now ?? new Date();
  const provider = options.provider ?? createEmailProvider();
  const db = getPrismaClient();

  return db.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<OutboxRow[]>`
        SELECT "id", "event_type", "recipient_email", "subject", "body_text", "attempts", "max_attempts", "next_attempt_at"
        FROM "email_outbox"
        WHERE "status" = 'pending' AND "next_attempt_at" <= ${now}
        ORDER BY "next_attempt_at" ASC, "id" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      `;

      let sent = 0;
      let retried = 0;
      let failed = 0;

      for (const row of rows) {
        try {
          await provider.send({
            kind: "notification",
            to: row.recipient_email,
            subject: row.subject,
            text: row.body_text,
            metadata: { outboxId: row.id, eventType: row.event_type },
          });
          await tx.emailOutbox.update({
            where: { id: row.id },
            data: {
              status: "sent",
              attempts: row.attempts + 1,
              sentAt: now,
              lastError: null,
            },
          });
          sent += 1;
          logger.info("email_outbox_sent", {
            outboxId: row.id,
            eventType: row.event_type,
          });
        } catch (error) {
          const attempts = row.attempts + 1;
          const exhausted = attempts >= row.max_attempts;
          await tx.emailOutbox.update({
            where: { id: row.id },
            data: {
              status: exhausted ? "failed" : "pending",
              attempts,
              lastError: sanitizeOutboxError(error),
              nextAttemptAt: exhausted
                ? row.next_attempt_at
                : computeNextAttemptAt(now, attempts),
            },
          });
          if (exhausted) failed += 1;
          else retried += 1;
          logger.warn("email_outbox_delivery_failed", {
            outboxId: row.id,
            eventType: row.event_type,
            attempts,
            exhausted,
            errorName: error instanceof Error ? error.name : "UnknownError",
          });
        }
      }

      await tx.$executeRaw`
        DELETE FROM "rate_limit_counters"
        WHERE "window_start" < ${new Date(now.getTime() - EMAIL_OUTBOX_RATE_LIMIT_RETENTION_MS)}
      `;

      return { claimed: rows.length, sent, retried, failed };
    },
    { timeout: 60_000 },
  );
}

/** Read-only backlog snapshot for operators and health diagnostics. */
export async function getEmailOutboxBacklog(
  db:
    | Prisma.TransactionClient
    | ReturnType<typeof getPrismaClient> = getPrismaClient(),
): Promise<{ pending: number; failed: number }> {
  const [pending, failed] = await Promise.all([
    db.emailOutbox.count({ where: { status: "pending" } }),
    db.emailOutbox.count({ where: { status: "failed" } }),
  ]);
  return { pending, failed };
}
