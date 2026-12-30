import { describe, expect, it } from "vitest";

import { withApiHandler } from "@/lib/http/route";
import {
  buildWishSummary,
  toPublicWishDetail,
  toPublicWishSummary,
  toWishPrivateDetail,
  type PrivateWishSource,
} from "@/modules/wish/dto";
import {
  buildCreateRequestHash,
  canonicalizeJson,
} from "@/modules/wish/application/wish-service";
import { wishRateLimited } from "@/modules/wish/errors";
import { parseInput } from "@/lib/http/validation";
import { wishCreateSchema } from "@/modules/wish/validation";

// 2026-12-30 M2: DTO allowlist + idempotency hash + safe error headers tests.

const now = new Date("2026-12-30T08:00:00.000Z");
const later = new Date("2026-12-30T09:00:00.000Z");

const privateSource: PrivateWishSource = {
  id: "11111111-1111-4111-8111-111111111111",
  publicRef: "W-AB12CD34",
  slug: "abcdefghij12345678",
  title: "自动整理发票",
  problemStatement: "每周  都要\n手动整理发票，非常耗时且容易遗漏。",
  targetUser: "财务专员",
  usageScenario: "每周五集中归档",
  currentSolution: "目前没有解决办法",
  expectedOutcome: null,
  impactDescription: "节省时间",
  status: "submitted",
  categoryKey: "file_processing",
  categoryLabel: "文件处理",
  tags: ["发票"],
  occurrenceFrequency: "weekly",
  createdAt: now,
  updatedAt: later,
  visibility: "private",
  ownerUserId: "22222222-2222-4222-8222-222222222222",
  workspaceId: "33333333-3333-4333-8333-333333333333",
  workspaceSlug: "secret-team",
  workspaceName: "机密团队",
  publicConsentAt: null,
  archivedAt: null,
};

describe("wish DTO allowlists (M2)", () => {
  it("emits exactly the 11 public summary keys and strips private metadata", () => {
    const contaminated = {
      ...privateSource,
      email: "owner-secret@example.test",
      contactShareEmail: "owner-secret@example.test",
    };
    const summary = toPublicWishSummary(contaminated);
    expect(Object.keys(summary).sort()).toEqual(
      [
        "publicRef",
        "slug",
        "title",
        "summary",
        "status",
        "categoryKey",
        "categoryLabel",
        "tags",
        "occurrenceFrequency",
        "createdAt",
        "updatedAt",
        "evidenceSummary",
      ].sort(),
    );
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain("ownerUserId");
    expect(serialized).not.toContain("secret-team");
    expect(serialized).not.toContain("owner-secret@example.test");
    expect(serialized).not.toContain("visibility");
  });

  // 2026-12-31 M3: public detail adds explicit 8-key evidenceSummary (18 keys total);
  // private detail keeps 26 keys without evidenceSummary.
  it("emits exactly the 18 public detail keys with aggregated evidenceSummary only", () => {
    const detail = toPublicWishDetail(privateSource);
    expect(Object.keys(detail).sort()).toEqual(
      [
        "publicRef",
        "slug",
        "title",
        "summary",
        "status",
        "categoryKey",
        "categoryLabel",
        "tags",
        "occurrenceFrequency",
        "createdAt",
        "updatedAt",
        "problemStatement",
        "targetUser",
        "usageScenario",
        "currentSolution",
        "expectedOutcome",
        "impactDescription",
        "evidenceSummary",
      ].sort(),
    );
    expect(Object.keys(detail.evidenceSummary).sort()).toEqual(
      [
        "totalEvidenceCount",
        "verifiedEvidenceCount",
        "independentParticipantCount",
        "sampleOfferCount",
        "interviewOptInCount",
        "trialOptInCount",
        "paymentIntentCount",
        "workflowDataCount",
      ].sort(),
    );
    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain("owner-secret");
    expect(serialized).not.toContain("secret-team");
    expect(serialized).not.toContain(privateSource.ownerUserId);
    expect(serialized).not.toContain(privateSource.id);
    expect(serialized).not.toContain("publicBrief");
  });

  it("emits explicit private detail shape with permission hints", () => {
    const dto = toWishPrivateDetail(privateSource, {
      canEdit: true,
      canChangeVisibility: true,
      canArchive: true,
    });
    expect(Object.keys(dto).sort()).toEqual(
      [
        "id",
        "publicRef",
        "slug",
        "title",
        "summary",
        "status",
        "categoryKey",
        "categoryLabel",
        "tags",
        "occurrenceFrequency",
        "createdAt",
        "updatedAt",
        "problemStatement",
        "targetUser",
        "usageScenario",
        "currentSolution",
        "expectedOutcome",
        "impactDescription",
        "visibility",
        "ownerUserId",
        "workspaceId",
        "workspaceSlug",
        "workspaceName",
        "publicConsentAt",
        "archivedAt",
        "permissions",
      ].sort(),
    );
    expect(dto.categoryLabel).toBe("文件处理");
    expect(
      toPublicWishSummary({ ...privateSource, categoryKey: null })
        .categoryLabel,
    ).toBeNull();
  });

  it("builds compact plain-text summaries", () => {
    expect(buildWishSummary(privateSource.problemStatement)).toBe(
      "每周 都要 手动整理发票，非常耗时且容易遗漏。",
    );
    const long = "字".repeat(200);
    const summary = buildWishSummary(long, 160);
    expect(Array.from(summary)).toHaveLength(161);
    expect(summary.endsWith("…")).toBe(true);
  });

  it("hashes idempotent create payloads deterministically", () => {
    const base = parseInput(wishCreateSchema, {
      title: "自动整理每周发票文件",
      problemStatement:
        "我们每周都要手动下载并分类几百张发票，耗时且容易漏单。",
      targetUser: "财务运营",
      usageScenario: "每周五集中下载并归档电子发票到指定文件夹。",
      occurrenceFrequency: "weekly",
      currentSolution: "目前没有解决办法",
      visibility: "private",
    });
    const reversed = Object.fromEntries(
      Object.entries(base).reverse(),
    ) as typeof base;
    expect(buildCreateRequestHash(base)).toBe(buildCreateRequestHash(reversed));
    expect(
      buildCreateRequestHash({ ...base, title: "另一个不同的标题文字" }),
    ).not.toBe(buildCreateRequestHash(base));
    expect(
      canonicalizeJson({ b: { d: 1, c: 2 }, a: [1, { f: 2, e: 3 }] }),
    ).toBe('{"a":[1,{"e":3,"f":2}],"b":{"c":2,"d":1}}');
  });

  it("passes Retry-After headers through withApiHandler on 429 errors", async () => {
    const handler = withApiHandler(() => {
      throw wishRateLimited(95);
    });
    const response = await handler(
      new Request("http://localhost/api/v1/wishes", {
        headers: { "x-request-id": "req-rate-limit-1" },
      }),
    );
    const body = await response.json();
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("95");
    expect(response.headers.get("x-request-id")).toBe("req-rate-limit-1");
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.details.retryAfterSeconds).toBe(95);
  });
});
