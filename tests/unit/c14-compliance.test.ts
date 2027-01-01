import { describe, expect, it } from "vitest";

import { RATE_LIMITS } from "@/lib/http/rate-limit";
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCUMENTS,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_JURISDICTION,
  LEGAL_OPERATOR_NAME,
  LEGAL_OPERATOR_ROLE,
  LEGAL_VERSION,
} from "@/lib/legal/documents";
import { RETENTION_DAYS, retentionCutoff } from "@/lib/legal/retention";
import { accountDeleteInputSchema } from "@/modules/account/validation";

// 2027-01-01 C-14 (ADR-0009): legal metadata, retention periods, account
// deletion input validation and the two new per-actor rate-limit policies.

describe("C-14 legal document metadata", () => {
  it("pins operator, contact, version, effective date and jurisdiction", () => {
    expect(LEGAL_VERSION).toBe("1.0");
    expect(LEGAL_EFFECTIVE_DATE).toBe("2027-01-01");
    expect(LEGAL_OPERATOR_NAME).toBe("tyjsnz");
    expect(LEGAL_OPERATOR_ROLE).toBe("个人开发者");
    expect(LEGAL_CONTACT_EMAIL).toBe("tyjsnz@gmail.com");
    expect(LEGAL_JURISDICTION).toContain("中华人民共和国法律");
    expect(LEGAL_JURISDICTION).toContain("中国香港");
    expect(LEGAL_JURISDICTION).toContain("中国澳门");
    expect(LEGAL_JURISDICTION).toContain("中国台湾");
  });

  it("lists the three public legal documents with absolute paths and shared metadata", () => {
    const docs = Object.values(LEGAL_DOCUMENTS);
    expect(docs).toHaveLength(3);
    expect(LEGAL_DOCUMENTS.privacy).toMatchObject({
      path: "/privacy",
      title: "隐私政策",
    });
    expect(LEGAL_DOCUMENTS.terms).toMatchObject({
      path: "/terms",
      title: "服务条款",
    });
    expect(LEGAL_DOCUMENTS.guidelines).toMatchObject({
      path: "/guidelines",
      title: "内容与社区规范",
    });
    for (const doc of docs) {
      expect(doc.version).toBe(LEGAL_VERSION);
      expect(doc.effectiveDate).toBe(LEGAL_EFFECTIVE_DATE);
      expect(doc.path.startsWith("/")).toBe(true);
      expect(doc.title.length).toBeGreaterThan(0);
    }
  });
});

describe("C-14 retention periods", () => {
  it("pins the published retention days", () => {
    expect(RETENTION_DAYS).toEqual({
      notifications: 90,
      emailOutbox: 30,
      idempotencyKeys: 30,
      rateLimitCounters: 1,
      auditLogs: 730,
    });
    for (const days of Object.values(RETENTION_DAYS)) {
      expect(Number.isInteger(days)).toBe(true);
      expect(days).toBeGreaterThan(0);
    }
  });

  it("computes cutoffs in whole days before now", () => {
    const now = new Date("2027-01-01T00:00:00.000Z");
    expect(retentionCutoff(now, 1).toISOString()).toBe(
      "2026-12-31T00:00:00.000Z",
    );
    expect(retentionCutoff(now, 30).toISOString()).toBe(
      "2026-12-02T00:00:00.000Z",
    );
    expect(retentionCutoff(now, 730).toISOString()).toBe(
      "2025-01-01T00:00:00.000Z",
    );
  });
});

describe("C-14 account rate-limit policies", () => {
  it("adds account.export (5/h) and account.delete (3/h) without changing the existing eight", () => {
    expect(RATE_LIMITS.accountExport).toMatchObject({
      name: "account.export",
      limit: 5,
      windowMs: 60 * 60 * 1000,
    });
    expect(RATE_LIMITS.accountDelete).toMatchObject({
      name: "account.delete",
      limit: 3,
      windowMs: 60 * 60 * 1000,
    });
    expect(RATE_LIMITS.applicationCreate.limit).toBe(10);
    expect(RATE_LIMITS.deliveryCreate.limit).toBe(10);
    expect(RATE_LIMITS.feedbackCreate.limit).toBe(20);
    expect(RATE_LIMITS.buildUpdateCreate.limit).toBe(120);
    expect(RATE_LIMITS.testerAuthorize.limit).toBe(60);
    expect(RATE_LIMITS.deliveryReview.limit).toBe(120);
    expect(RATE_LIMITS.wishTransition.limit).toBe(120);
    expect(RATE_LIMITS.workspaceInvite.limit).toBe(30);
  });
});

describe("C-14 account deletion input", () => {
  it("accepts a valid email and trims whitespace", () => {
    const parsed = accountDeleteInputSchema.parse({
      confirmEmail: "  owner@example.test ",
    });
    expect(parsed.confirmEmail).toBe("owner@example.test");
  });

  it("rejects missing, malformed, too-long and extra fields", () => {
    expect(accountDeleteInputSchema.safeParse({}).success).toBe(false);
    expect(
      accountDeleteInputSchema.safeParse({ confirmEmail: "not-an-email" })
        .success,
    ).toBe(false);
    expect(
      accountDeleteInputSchema.safeParse({
        confirmEmail: `${"a".repeat(320)}@example.test`,
      }).success,
    ).toBe(false);
    expect(
      accountDeleteInputSchema.safeParse({
        confirmEmail: "owner@example.test",
        force: true,
      }).success,
    ).toBe(false);
  });
});
