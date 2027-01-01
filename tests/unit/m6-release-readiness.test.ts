import { describe, expect, it } from "vitest";

import { getAppUrl } from "@/lib/config/site";
import {
  RATE_LIMITS,
  rateLimitedError,
  rateLimitBucketKey,
} from "@/lib/http/rate-limit";
import {
  buildNotificationEmailContent,
  notificationTargetPath,
  truncateSubject,
} from "@/modules/notification/email-template";
import {
  buildOutboxDedupeKey,
  computeNextAttemptAt,
  sanitizeOutboxError,
} from "@/modules/notification/outbox-service";

// 2027-01-01 M6 (ADR-0008): outbox template/backoff/redaction, rate limit policy
// helpers and site URL resolution.

describe("notification email template", () => {
  const targetId = "11111111-2222-4333-8444-555555555555";

  it("maps notification targets to in-app paths and rejects non-UUID ids", () => {
    expect(notificationTargetPath("wish", targetId)).toBe(
      `/wishes/edit/${targetId}`,
    );
    expect(notificationTargetPath("delivery", targetId)).toBe(
      `/feedback/${targetId}`,
    );
    expect(notificationTargetPath("build_project", targetId)).toBe(
      `/builds/${targetId}`,
    );
    expect(notificationTargetPath("wish", "not-a-uuid")).toBeNull();
    expect(notificationTargetPath("unknown", targetId)).toBeNull();
    expect(notificationTargetPath(null, null)).toBeNull();
  });

  it("builds a fixed template with an app link and no reply instruction", () => {
    const content = buildNotificationEmailContent(
      {
        title: "有新的交付物待查看",
        body: "需求「订单核对」已提交交付物，可试用并反馈。",
        targetType: "delivery",
        targetId,
      },
      { APP_URL: "https://wish.example.test/" },
    );

    expect(content.subject).toBe("[Wish to Ship] 有新的交付物待查看");
    expect(content.text).toContain(
      "需求「订单核对」已提交交付物，可试用并反馈。",
    );
    expect(content.text).toContain(
      `https://wish.example.test/feedback/${targetId}`,
    );
    expect(content.text).toContain("请勿直接回复");
    expect(content.text).not.toContain("@");
  });

  it("falls back to the notifications page for unknown targets", () => {
    const content = buildNotificationEmailContent(
      { title: "你已被授权试用一个需求", body: "请等待交付。" },
      { APP_URL: "https://wish.example.test" },
    );
    expect(content.text).toContain("https://wish.example.test/notifications");
  });

  it("truncates long subjects and caps the body at 5000 characters", () => {
    expect(truncateSubject(`  ${"a".repeat(300)}  `)).toHaveLength(200);
    const content = buildNotificationEmailContent(
      {
        title: "标题",
        body: "b".repeat(6000),
        targetType: null,
        targetId: null,
      },
      { APP_URL: "https://wish.example.test" },
    );
    expect(content.text.length).toBeLessThanOrEqual(5000);
    expect(content.subject).toBe("[Wish to Ship] 标题");
  });
});

describe("outbox retry helpers", () => {
  it("uses exponential backoff 1m, 2m, 4m, 8m, 16m and caps at 1h", () => {
    const now = new Date("2027-01-01T00:00:00.000Z");
    const expectedMinutes = [1, 2, 4, 8, 16];
    expectedMinutes.forEach((minutes, index) => {
      const next = computeNextAttemptAt(now, index + 1);
      expect(next.getTime() - now.getTime()).toBe(minutes * 60 * 1000);
    });
    expect(computeNextAttemptAt(now, 20).getTime() - now.getTime()).toBe(
      60 * 60 * 1000,
    );
  });

  it("sanitizes provider errors by redacting emails and truncating", () => {
    const sanitized = sanitizeOutboxError(
      new Error(`550 ${"x".repeat(400)} person@example.test rejected`),
    );
    expect(sanitized).not.toContain("person@example.test");
    expect(sanitized.length).toBeLessThanOrEqual(300);
    expect(sanitized.startsWith("Error: 550")).toBe(true);
    expect(sanitizeOutboxError({ weird: true })).toBe(
      "Unknown email delivery error",
    );
    expect(sanitizeOutboxError("")).toBe("Unknown email delivery error");
  });

  it("derives a stable per-notification dedupe key", () => {
    expect(buildOutboxDedupeKey("abc")).toBe("notification:abc");
    expect(buildOutboxDedupeKey("abc")).toBe(buildOutboxDedupeKey("abc"));
    expect(buildOutboxDedupeKey("abc")).not.toBe(buildOutboxDedupeKey("abd"));
  });
});

describe("rate limit helpers", () => {
  it("exposes the eight M6 policies", () => {
    expect(RATE_LIMITS.applicationCreate).toMatchObject({
      name: "application.create",
      limit: 10,
      windowMs: 60 * 60 * 1000,
    });
    expect(RATE_LIMITS.deliveryCreate.limit).toBe(10);
    expect(RATE_LIMITS.feedbackCreate.limit).toBe(20);
    expect(RATE_LIMITS.buildUpdateCreate.limit).toBe(120);
    expect(RATE_LIMITS.testerAuthorize.limit).toBe(60);
    expect(RATE_LIMITS.deliveryReview.limit).toBe(120);
    expect(RATE_LIMITS.wishTransition.limit).toBe(120);
    expect(RATE_LIMITS.workspaceInvite.limit).toBe(30);
  });

  it("computes fixed-window buckets and retry-after seconds", () => {
    const policy = RATE_LIMITS.feedbackCreate;
    const nowMs = Date.UTC(2027, 0, 1, 10, 59, 30);
    const bucket = rateLimitBucketKey(policy, "user-1", nowMs);
    expect(bucket.bucketKey).toBe("feedback.create:user-1");
    expect(bucket.windowStart.toISOString()).toBe("2027-01-01T10:00:00.000Z");
    expect(bucket.retryAfterSeconds).toBe(30);
  });

  it("builds a 429 error with details and Retry-After header", () => {
    const error = rateLimitedError(12.2, "太频繁");
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.status).toBe(429);
    expect(error.message).toBe("太频繁");
    expect(error.details).toEqual({ retryAfterSeconds: 13 });
    expect(error.headers).toEqual({ "Retry-After": "13" });
  });
});

describe("site URL helper", () => {
  it("uses APP_URL and strips trailing slashes", () => {
    expect(getAppUrl({ APP_URL: "https://wish.example.test//" })).toBe(
      "https://wish.example.test",
    );
  });

  it("falls back when missing, invalid or non-http", () => {
    expect(getAppUrl({})).toBe("http://localhost:3000");
    expect(getAppUrl({ APP_URL: "not a url" })).toBe("http://localhost:3000");
    expect(getAppUrl({ APP_URL: "ftp://wish.example.test" })).toBe(
      "http://localhost:3000",
    );
  });
});
