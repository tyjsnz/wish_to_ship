import { describe, expect, it } from "vitest";

import { toDeliveryDto } from "@/modules/build/application/delivery-service";
import {
  buildUpdateCreateSchema,
  deliveryInputSchema,
  deliveryReviewSchema,
  isValidHttpUrl,
} from "@/modules/build/validation";
import { computeAggregateWishStatus } from "@/modules/wish/application/state-mapping";
import { adoptionNotReady, feedbackDuplicate } from "@/modules/feedback/errors";
import {
  feedbackCreateSchema,
  shippedQuerySchema,
  testerGrantSchema,
  testerRevokeSchema,
} from "@/modules/feedback/validation";
import {
  toFeedbackDto,
  type ShippedCaseDetail,
  type ShippedCaseSummary,
} from "@/modules/feedback/dto";

// 2026-12-31 M5: pure validation, aggregate mapping and allowlist DTO key tests.

function validDelivery(overrides: Record<string, unknown> = {}) {
  return {
    demoUrl: "https://example.com/demo",
    summary: "完成核心流程并附上验收结果说明，方便测试者直接试用和复核。",
    knownLimitations: "暂不支持批量导入历史数据",
    runInstructions: "打开演示链接使用演示账号登录即可体验全部核心流程",
    acceptanceResults: [{ criterionIndex: 0, passed: true }],
    ...overrides,
  };
}

describe("M5 delivery / update / review validation", () => {
  it("accepts only http/https URLs without credentials", () => {
    expect(isValidHttpUrl("https://example.com/demo")).toBe(true);
    expect(isValidHttpUrl("http://localhost:3000")).toBe(true);
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,hi",
      "file:///etc/passwd",
      "https://user:pass@example.com",
      "https://user@example.com",
      "ftp://example.com",
      "//example.com",
      "not-a-url",
      "",
    ]) {
      expect(isValidHttpUrl(bad)).toBe(false);
    }
  });

  it("requires demo or release URL, both text fields, and valid checklist coverage", () => {
    expect(deliveryInputSchema.safeParse(validDelivery()).success).toBe(true);
    expect(
      deliveryInputSchema.safeParse(validDelivery({ demoUrl: undefined }))
        .success,
    ).toBe(false);
    expect(
      deliveryInputSchema.safeParse(
        validDelivery({
          demoUrl: undefined,
          releaseUrl: "https://example.com/r",
        }),
      ).success,
    ).toBe(true);
    expect(
      deliveryInputSchema.safeParse(
        validDelivery({ demoUrl: "javascript:alert(1)" }),
      ).success,
    ).toBe(false);
    expect(
      deliveryInputSchema.safeParse(validDelivery({ runInstructions: " " }))
        .success,
    ).toBe(false);
    expect(
      deliveryInputSchema.safeParse(validDelivery({ acceptanceResults: [] }))
        .success,
    ).toBe(false);
    // Failed item must carry a note.
    expect(
      deliveryInputSchema.safeParse(
        validDelivery({
          acceptanceResults: [{ criterionIndex: 0, passed: false }],
        }),
      ).success,
    ).toBe(false);
    expect(
      deliveryInputSchema.safeParse(
        validDelivery({
          acceptanceResults: [
            { criterionIndex: 0, passed: false, note: "缺少导出功能" },
          ],
        }),
      ).success,
    ).toBe(true);
    // Duplicate index rejected.
    const dup = deliveryInputSchema.safeParse(
      validDelivery({
        acceptanceResults: [
          { criterionIndex: 0, passed: true },
          { criterionIndex: 0, passed: true },
        ],
      }),
    );
    expect(dup.success).toBe(false);
    // Unknown fields rejected (strict).
    expect(
      deliveryInputSchema.safeParse(validDelivery({ status: "accepted" }))
        .success,
    ).toBe(false);
    expect(
      deliveryInputSchema.safeParse(validDelivery({ reviewNote: "x" })).success,
    ).toBe(false);
  });

  it("enforces review decisions and request_changes note length", () => {
    expect(deliveryReviewSchema.safeParse({ decision: "accept" }).success).toBe(
      true,
    );
    expect(
      deliveryReviewSchema.safeParse({ decision: "request_changes" }).success,
    ).toBe(false);
    expect(
      deliveryReviewSchema.safeParse({
        decision: "request_changes",
        reviewNote: "太短",
      }).success,
    ).toBe(false);
    expect(
      deliveryReviewSchema.safeParse({
        decision: "request_changes",
        reviewNote: "请补充导入失败时的错误提示与重试方式",
      }).success,
    ).toBe(true);
    expect(
      deliveryReviewSchema.safeParse({
        decision: "accept",
        reviewNote: "x".repeat(3001),
      }).success,
    ).toBe(false);
    expect(
      deliveryReviewSchema.safeParse({
        decision: "reject",
        reviewNote: "不提供独立 reject 终态",
      }).success,
    ).toBe(false);
    expect(
      deliveryReviewSchema.safeParse({
        decision: "accept",
        status: "accepted",
      }).success,
    ).toBe(false);
  });

  it("validates progress updates strictly", () => {
    expect(
      buildUpdateCreateSchema.safeParse({ body: "完成了订单导入与差异核对" })
        .success,
    ).toBe(true);
    expect(
      buildUpdateCreateSchema.safeParse({
        statusLabel: "核心完成",
        body: "完成了订单导入与差异核对",
      }).success,
    ).toBe(true);
    expect(buildUpdateCreateSchema.safeParse({ body: "短" }).success).toBe(
      false,
    );
    expect(
      buildUpdateCreateSchema.safeParse({
        body: "完成了订单导入与差异核对",
        authorUserId: "x",
      }).success,
    ).toBe(false);
    expect(
      buildUpdateCreateSchema.safeParse({
        statusLabel: "x".repeat(81),
        body: "完成了订单导入与差异核对",
      }).success,
    ).toBe(false);
  });
});

describe("M5 tester and feedback validation", () => {
  const validFeedback = {
    triedProduct: true,
    solvedCoreProblem: true,
    continuedUseIntent: "yes",
    feedback: "已经完成核心流程试用，差异核对结果准确。",
  };

  it("rejects self-asserted tester fields and un-tried solved feedback", () => {
    expect(feedbackCreateSchema.safeParse(validFeedback).success).toBe(true);
    for (const extra of [
      { isAuthorizedTester: true },
      { wishId: "x" },
      { status: "adopted" },
      { submittedBy: "x" },
      { testerBasis: "wish_owner" },
    ]) {
      expect(
        feedbackCreateSchema.safeParse({ ...validFeedback, ...extra }).success,
      ).toBe(false);
    }
    const invalid = feedbackCreateSchema.safeParse({
      ...validFeedback,
      triedProduct: false,
      solvedCoreProblem: true,
    });
    expect(invalid.success).toBe(false);
    expect(
      feedbackCreateSchema.safeParse({
        ...validFeedback,
        triedProduct: false,
        solvedCoreProblem: false,
      }).success,
    ).toBe(true);
    expect(
      feedbackCreateSchema.safeParse({ ...validFeedback, feedback: "太短" })
        .success,
    ).toBe(false);
    expect(
      feedbackCreateSchema.safeParse({
        ...validFeedback,
        continuedUseIntent: "always",
      }).success,
    ).toBe(false);
  });

  it("validates tester grant / revoke and shipped pagination", () => {
    expect(
      testerGrantSchema.safeParse({
        userId: "123e4567-e89b-12d3-a456-426614174000",
      }).success,
    ).toBe(true);
    expect(testerGrantSchema.safeParse({ userId: "not-a-uuid" }).success).toBe(
      false,
    );
    expect(
      testerGrantSchema.safeParse({
        userId: "123e4567-e89b-12d3-a456-426614174000",
        email: "leak@example.test",
      }).success,
    ).toBe(false);
    expect(testerRevokeSchema.safeParse({}).success).toBe(true);
    expect(testerRevokeSchema.safeParse({ reason: "不再需要" }).success).toBe(
      true,
    );
    expect(
      testerRevokeSchema.safeParse({ reason: "x".repeat(501) }).success,
    ).toBe(false);

    const defaults = shippedQuerySchema.safeParse({});
    expect(defaults.success).toBe(true);
    if (defaults.success) {
      expect(defaults.data).toEqual({ page: 1, limit: 20 });
    }
    expect(shippedQuerySchema.safeParse({ page: "0" }).success).toBe(false);
    expect(shippedQuerySchema.safeParse({ limit: "51" }).success).toBe(false);
    expect(shippedQuerySchema.safeParse({ extra: "1" }).success).toBe(false);
  });

  it("surfaces adoption error details with policy version", () => {
    const error = adoptionNotReady({
      policyVersion: "m5-v1",
      missingRequirements: ["authorized_positive_feedback"],
    });
    expect(error).toMatchObject({
      status: 409,
      code: "ADOPTION_NOT_READY",
      details: {
        policyVersion: "m5-v1",
        missingRequirements: ["authorized_positive_feedback"],
      },
    });
    expect(feedbackDuplicate()).toMatchObject({
      status: 409,
      code: "FEEDBACK_DUPLICATE",
    });
  });
});

describe("M5 aggregate mapping and DTO allowlists", () => {
  it("computes building / shipped only while the wish is in building or shipped", () => {
    expect(computeAggregateWishStatus("building", ["in_progress"])).toBeNull();
    expect(
      computeAggregateWishStatus("building", ["in_progress", "submitted"]),
    ).toBeNull();
    expect(computeAggregateWishStatus("building", ["submitted"])).toBe(
      "shipped",
    );
    expect(computeAggregateWishStatus("building", ["accepted"])).toBe(
      "shipped",
    );
    expect(
      computeAggregateWishStatus("building", ["in_progress", "accepted"]),
    ).toBeNull();
    expect(computeAggregateWishStatus("shipped", ["in_progress"])).toBe(
      "building",
    );
    expect(computeAggregateWishStatus("shipped", ["submitted"])).toBeNull();
    expect(computeAggregateWishStatus("shipped", ["accepted"])).toBeNull();
    for (const status of ["build_ready", "adopted", "archived", "validated"]) {
      expect(computeAggregateWishStatus(status, ["in_progress"])).toBeNull();
      expect(computeAggregateWishStatus(status, ["submitted"])).toBeNull();
    }
  });

  it("keeps the Delivery DTO at exactly 15 allowlisted fields", () => {
    const dto = toDeliveryDto({
      id: "d1",
      buildProjectId: "p1",
      submittedBy: "u1",
      briefVersion: 1,
      demoUrl: "https://example.com/demo",
      releaseUrl: null,
      sourceUrl: null,
      documentationUrl: null,
      summary: "s".repeat(20),
      knownLimitations: "无",
      runInstructions: "打开链接",
      acceptanceResults: [
        {
          criterionIndex: 0,
          given: "g",
          when: "w",
          then: "t",
          passed: true,
          note: null,
        },
      ],
      status: "submitted",
      reviewedBy: null,
      reviewNote: null,
      createdAt: new Date("2026-12-31T10:00:00.000Z"),
      reviewedAt: null,
    });
    expect(Object.keys(dto).sort()).toEqual(
      [
        "id",
        "projectId",
        "briefVersion",
        "demoUrl",
        "releaseUrl",
        "sourceUrl",
        "documentationUrl",
        "summary",
        "knownLimitations",
        "runInstructions",
        "acceptanceResults",
        "status",
        "reviewNote",
        "reviewedAt",
        "createdAt",
      ].sort(),
    );
    expect(dto).not.toHaveProperty("submittedBy");
    expect(dto).not.toHaveProperty("reviewedBy");
  });

  it("keeps the feedback DTO at exactly 12 allowlisted fields", () => {
    const dto = toFeedbackDto({
      id: "f1",
      deliveryId: "d1",
      wishId: "w1",
      submittedBy: "u-secret",
      testerBasis: "authorized_tester",
      triedProduct: true,
      solvedCoreProblem: true,
      continuedUseIntent: "yes",
      feedback: "完成试用并解决了核心问题",
      createdAt: new Date("2026-12-31T10:00:00.000Z"),
      withdrawnAt: null,
      withdrawalReason: null,
      submitter: { displayName: "测试者甲" },
    });
    expect(Object.keys(dto).sort()).toEqual(
      [
        "id",
        "deliveryId",
        "wishId",
        "submittedByDisplayName",
        "testerBasis",
        "triedProduct",
        "solvedCoreProblem",
        "continuedUseIntent",
        "feedback",
        "createdAt",
        "withdrawnAt",
        "withdrawalReason",
      ].sort(),
    );
    expect(JSON.stringify(dto)).not.toContain("u-secret");
    expect(dto).not.toHaveProperty("submittedBy");
    expect(dto).not.toHaveProperty("testerAuthorizationId");
  });

  it("documents shipped summary/detail field allowlists (8 and 12 top-level keys)", () => {
    const summary: ShippedCaseSummary = {
      wishPublicRef: "WS-0001",
      wishSlug: "demo",
      title: "示例案例",
      summary: "摘要",
      categoryKey: "file_processing",
      categoryLabel: "文件处理",
      tags: ["财务"],
      adoptedAt: "2026-12-31T10:00:00.000Z",
    };
    expect(Object.keys(summary).sort()).toEqual(
      [
        "wishPublicRef",
        "wishSlug",
        "title",
        "summary",
        "categoryKey",
        "categoryLabel",
        "tags",
        "adoptedAt",
      ].sort(),
    );
    const detail: ShippedCaseDetail = {
      ...summary,
      builderDisplayName: "建造者甲",
      delivery: {
        demoUrl: "https://example.com/demo",
        releaseUrl: null,
        sourceUrl: null,
        documentationUrl: null,
        summary: "完成说明",
        knownLimitations: "已知限制",
        reviewedAt: null,
      },
      positiveTesterCount: 1,
      trialTesterCount: 2,
    };
    expect(Object.keys(detail)).toHaveLength(12);
    expect(Object.keys(detail.delivery).sort()).toEqual(
      [
        "demoUrl",
        "releaseUrl",
        "sourceUrl",
        "documentationUrl",
        "summary",
        "knownLimitations",
        "reviewedAt",
      ].sort(),
    );
  });
});
