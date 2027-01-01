import type { Prisma } from "@/lib/generated/prisma/client";
import { AppError } from "@/lib/http/errors";

// 2027-01-01 M6 (ADR-0008 §1.2): DB-backed fixed-window rate limiting for
// state-changing endpoints. Counters live in rate_limit_counters and are
// pruned by the email outbox worker (older than one day).

const HOUR_MS = 60 * 60 * 1000;

export interface RateLimitPolicy {
  name: string;
  limit: number;
  windowMs: number;
  message: string;
}

export const RATE_LIMITS = {
  applicationCreate: {
    name: "application.create",
    limit: 10,
    windowMs: HOUR_MS,
    message: "提交承接申请过于频繁，请稍后再试。",
  },
  deliveryCreate: {
    name: "delivery.create",
    limit: 10,
    windowMs: HOUR_MS,
    message: "提交交付过于频繁，请稍后再试。",
  },
  feedbackCreate: {
    name: "feedback.create",
    limit: 20,
    windowMs: HOUR_MS,
    message: "提交试用反馈过于频繁，请稍后再试。",
  },
  buildUpdateCreate: {
    name: "build_update.create",
    limit: 120,
    windowMs: HOUR_MS,
    message: "提交进度更新过于频繁，请稍后再试。",
  },
  testerAuthorize: {
    name: "tester.authorize",
    limit: 60,
    windowMs: HOUR_MS,
    message: "授权测试者过于频繁，请稍后再试。",
  },
  deliveryReview: {
    name: "delivery.review",
    limit: 120,
    windowMs: HOUR_MS,
    message: "审核交付过于频繁，请稍后再试。",
  },
  wishTransition: {
    name: "wish.transition",
    limit: 120,
    windowMs: HOUR_MS,
    message: "变更需求状态过于频繁，请稍后再试。",
  },
  workspaceInvite: {
    name: "workspace.invite",
    limit: 30,
    windowMs: HOUR_MS,
    message: "发送工作区邀请过于频繁，请稍后再试。",
  },
  // 2027-01-01 C-14 (ADR-0009 §1.3–1.4): account data export and self-service deletion.
  accountExport: {
    name: "account.export",
    limit: 5,
    windowMs: HOUR_MS,
    message: "导出数据过于频繁，请稍后再试。",
  },
  accountDelete: {
    name: "account.delete",
    limit: 3,
    windowMs: HOUR_MS,
    message: "注销账号请求过于频繁，请稍后再试。",
  },
} as const satisfies Record<string, RateLimitPolicy>;

export function rateLimitedError(
  retryAfterSeconds: number,
  message = "操作过于频繁，请稍后再试。",
): AppError {
  const seconds = Math.max(1, Math.ceil(retryAfterSeconds));
  return new AppError({
    code: "RATE_LIMITED",
    status: 429,
    message,
    details: { retryAfterSeconds: seconds },
    headers: { "Retry-After": String(seconds) },
  });
}

export function rateLimitBucketKey(
  policy: RateLimitPolicy,
  actorUserId: string,
  nowMs: number,
): { bucketKey: string; windowStart: Date; retryAfterSeconds: number } {
  const windowStartMs = Math.floor(nowMs / policy.windowMs) * policy.windowMs;
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((windowStartMs + policy.windowMs - nowMs) / 1000),
  );
  return {
    bucketKey: `${policy.name}:${actorUserId}`,
    windowStart: new Date(windowStartMs),
    retryAfterSeconds,
  };
}

/**
 * Atomically increment the per-actor fixed-window counter inside the caller's
 * business transaction. Exceeding the limit throws 429 RATE_LIMITED.
 */
export async function enforceRateLimit(
  tx: Prisma.TransactionClient,
  actorUserId: string,
  policy: RateLimitPolicy,
): Promise<void> {
  const { bucketKey, windowStart, retryAfterSeconds } = rateLimitBucketKey(
    policy,
    actorUserId,
    Date.now(),
  );
  const rows = await tx.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "rate_limit_counters" ("bucket_key", "window_start", "count", "updated_at")
    VALUES (${bucketKey}, ${windowStart}, 1, NOW())
    ON CONFLICT ("bucket_key", "window_start")
    DO UPDATE SET "count" = "rate_limit_counters"."count" + 1, "updated_at" = NOW()
    RETURNING "count"
  `;
  const count = Number(rows[0]?.count ?? 1);
  if (count > policy.limit) {
    throw rateLimitedError(retryAfterSeconds, policy.message);
  }
}
