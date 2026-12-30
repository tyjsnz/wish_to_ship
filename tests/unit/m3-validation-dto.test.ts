import { describe, expect, it } from "vitest";

import { AppError } from "@/lib/http/errors";
import { parseInput } from "@/lib/http/validation";
import {
  EVIDENCE_TYPES,
  PARTICIPATION_EVIDENCE_TYPES,
} from "@/modules/evidence/constants";
import {
  evidenceCreateSchema,
  evidenceVerificationInputSchema,
} from "@/modules/evidence/validation";
import { toEvidenceDto } from "@/modules/evidence/dto";
import { toAssessmentDto } from "@/modules/assessment/dto";
import { assessmentCreateSchema } from "@/modules/assessment/validation";
import {
  moderationWishQuerySchema,
  wishTransitionInputSchema,
  wishUpdateSchema,
} from "@/modules/wish/validation";
import { WISH_STATUSES } from "@/modules/wish/constants";
import { toModerationWishItem } from "@/modules/wish/dto";

// 2026-12-31 M3: strict payload/input validation, URL protocol guard and DTO allowlist tests.

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";

function expectValidationFailure(
  input: unknown,
  schema: Parameters<typeof parseInput>[0],
  expectedField?: string,
) {
  try {
    parseInput(schema, input);
    throw new Error("Expected validation to fail");
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    const appError = error as AppError;
    expect(appError.status).toBe(400);
    expect(appError.code).toBe("VALIDATION_ERROR");
    if (expectedField) {
      const keys = Object.keys(appError.details?.fields ?? {});
      expect(
        keys.some(
          (key) => key === expectedField || key.startsWith(`${expectedField}.`),
        ),
      ).toBe(true);
    }
    return appError;
  }
}

describe("EvidenceCreate strict validation (ADR-0005 §1–2)", () => {
  it("supports all 8 evidence types with defaults consentScope=private and payload={}", () => {
    for (const evidenceType of EVIDENCE_TYPES) {
      const parsed = evidenceCreateSchema.parse({
        evidenceType,
        summary: "  每周都要手动导出三份报表核对  ",
        sourceLabel: "  用户访谈记录  ",
      });
      expect(parsed.evidenceType).toBe(evidenceType);
      expect(parsed.consentScope).toBe("private");
      expect(parsed.payload).toEqual({});
      expect(parsed.summary).toBe("每周都要手动导出三份报表核对");
      expect(parsed.sourceLabel).toBe("用户访谈记录");
    }
    expect(EVIDENCE_TYPES).toHaveLength(8);
    expect(PARTICIPATION_EVIDENCE_TYPES).toEqual([
      "sample_offer",
      "interview_opt_in",
      "trial_opt_in",
      "payment_intent",
    ]);
  });

  it("rejects actual_payment, unknown types, forged server fields and missing sourceLabel", () => {
    expectValidationFailure(
      {
        evidenceType: "actual_payment",
        summary: "已付款 200 元",
        sourceLabel: "支付凭证",
      },
      evidenceCreateSchema,
    );
    expectValidationFailure(
      {
        evidenceType: "payment_intent",
        summary: "愿意按月付费使用",
        sourceLabel: "访谈",
        amount: 99,
      },
      evidenceCreateSchema,
    );
    expectValidationFailure(
      {
        evidenceType: "payment_intent",
        summary: "愿意按月付费使用",
        sourceLabel: "访谈",
        payload: { amount: 99, currency: "CNY" },
      },
      evidenceCreateSchema,
    );
    expectValidationFailure(
      {
        evidenceType: "payment_intent",
        summary: "愿意按月付费使用",
        sourceLabel: "访谈",
        payload: { currency: "CNY" },
      },
      evidenceCreateSchema,
    );
    for (const forged of [
      { actorUserId: UUID_1 },
      { verificationStatus: "verified" },
      { verifiedBy: UUID_2 },
      { verifiedAt: "2026-12-31T00:00:00.000Z" },
      { id: UUID_1 },
      { wishId: UUID_1 },
    ]) {
      expectValidationFailure(
        {
          evidenceType: "other",
          summary: "有效的证据摘要内容",
          sourceLabel: "用户自述",
          ...forged,
        },
        evidenceCreateSchema,
      );
    }
    expectValidationFailure(
      {
        evidenceType: "other",
        summary: "有效的证据摘要内容",
        sourceLabel: "   ",
      },
      evidenceCreateSchema,
      "sourceLabel",
    );
    expectValidationFailure(
      { evidenceType: "other", summary: "短", sourceLabel: "自述" },
      evidenceCreateSchema,
      "summary",
    );
    expectValidationFailure(
      {
        evidenceType: "other",
        summary: "字".repeat(4001),
        sourceLabel: "自述",
      },
      evidenceCreateSchema,
      "summary",
    );
    expectValidationFailure(
      {
        evidenceType: "sample_offer",
        summary: "愿意提供脱敏样本",
        sourceLabel: "自述",
        consentScope: "friends",
      },
      evidenceCreateSchema,
      "consentScope",
    );
  });

  it("validates all 8 payload shapes strictly (unknown keys rejected)", () => {
    const validPayloads: Record<string, Record<string, unknown>> = {
      problem_frequency: { frequency: "weekly", note: "每周一次" },
      sample_offer: {
        sampleUrl: "https://example.com/sample.csv",
        licenseNote: "仅内部测试",
        desensitized: true,
        note: "50 行",
      },
      interview_opt_in: {
        availabilityNote: "工作日下午",
        contactNote: "站内联系",
        note: "30 分钟",
      },
      trial_opt_in: {
        availabilityNote: "下周",
        environmentNote: "Web",
        note: "可试用两周",
      },
      workflow_data: {
        dataUrl: "http://example.com/export.json",
        metricNote: "平均耗时",
        sampleSizeNote: "100 条",
        note: "已脱敏",
      },
      payment_intent: {
        budgetNote: "每月 200 元左右",
        currencyNote: "人民币",
        triggerNote: "能自动对账即付费",
        note: "非实际付款",
      },
      alternative_dissatisfaction: {
        alternativeName: "Excel 手工模板",
        painPoint: "容易漏行",
        referenceUrl: "https://example.com",
      },
      other: { referenceUrl: "https://example.com/post", note: "相关讨论" },
    };
    for (const [evidenceType, payload] of Object.entries(validPayloads)) {
      const ok = evidenceCreateSchema.safeParse({
        evidenceType,
        summary: "符合长度要求的证据摘要",
        sourceLabel: "测试来源",
        payload,
      });
      expect(ok.success).toBe(true);
    }
    expectValidationFailure(
      {
        evidenceType: "sample_offer",
        summary: "符合长度要求的证据摘要",
        sourceLabel: "测试来源",
        payload: { sampleUrl: "https://example.com", unexpected: 1 },
      },
      evidenceCreateSchema,
    );
  });

  it("only accepts http/https URLs and rejects dangerous schemes", () => {
    const badUrls = [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html;base64,PHNjcmlwdD4=",
      "vbscript:msgbox(1)",
      "file:///C:/secret.txt",
      "ftp://example.com/file",
      "/relative/path",
      "example.com/no-scheme",
      "http://",
      "https://",
    ];
    for (const bad of badUrls) {
      expectValidationFailure(
        {
          evidenceType: "sample_offer",
          summary: "愿意提供样本数据用于验证",
          sourceLabel: "测试来源",
          payload: { sampleUrl: bad },
        },
        evidenceCreateSchema,
        "payload.sampleUrl",
      );
    }
    for (const good of [
      "https://example.com/path?q=1#hash",
      "http://localhost:3000/a",
    ]) {
      const parsed = evidenceCreateSchema.parse({
        evidenceType: "workflow_data",
        summary: "工作流导出数据样本说明",
        sourceLabel: "测试来源",
        payload: { dataUrl: good },
      });
      expect(parsed.payload).toMatchObject({ dataUrl: good });
    }
  });

  it("validates verification decision with reason required on rejected", () => {
    expect(
      evidenceVerificationInputSchema.parse({ decision: "verified" }).decision,
    ).toBe("verified");
    expect(
      evidenceVerificationInputSchema.parse({ decision: "unverified" }),
    ).not.toHaveProperty("verifiedBy");
    expect(
      evidenceVerificationInputSchema.parse({
        decision: "rejected",
        reason: "  截图无法对应本需求  ",
      }).reason,
    ).toBe("截图无法对应本需求");
    expectValidationFailure(
      { decision: "rejected" },
      evidenceVerificationInputSchema,
      "reason",
    );
    expectValidationFailure(
      { decision: "rejected", reason: "   " },
      evidenceVerificationInputSchema,
      "reason",
    );
    expectValidationFailure(
      { decision: "pending" },
      evidenceVerificationInputSchema,
      "decision",
    );
    expectValidationFailure(
      { decision: "verified", verifiedBy: UUID_1 },
      evidenceVerificationInputSchema,
    );
  });

  it("maps unverified to null verifier in toEvidenceDto with exact 13 keys", () => {
    const row = {
      id: UUID_1,
      wishId: UUID_2,
      actorUserId: UUID_1,
      evidenceType: "sample_offer",
      summary: "愿意提供样本数据",
      sourceLabel: "公开参与表单",
      payload: { sampleUrl: "https://example.com/a.csv" },
      consentScope: "public",
      verificationStatus: "unverified",
      verifiedBy: null,
      verifiedAt: null,
      createdAt: new Date("2026-12-31T08:00:00.000Z"),
      updatedAt: new Date("2026-12-31T08:00:00.000Z"),
      // Extra fields that must never leak:
      actor: { email: "secret@example.test", displayName: "Real Name" },
    };
    const dto = toEvidenceDto(row);
    expect(Object.keys(dto).sort()).toEqual(
      [
        "id",
        "wishId",
        "actorUserId",
        "evidenceType",
        "summary",
        "sourceLabel",
        "payload",
        "consentScope",
        "verificationStatus",
        "verifiedBy",
        "verifiedAt",
        "createdAt",
        "updatedAt",
      ].sort(),
    );
    expect(JSON.stringify(dto)).not.toContain("secret@example.test");
    expect(JSON.stringify(dto)).not.toContain("Real Name");
  });
});

describe("Assessment & transition strict validation (ADR-0005 §5, §4)", () => {
  const validDim = {
    rating: "medium",
    rationale: "已有初步访谈记录支持该判断",
    evidenceRefs: [UUID_1, UUID_1],
  };

  function baseAssessment(overrides: Record<string, unknown> = {}) {
    return {
      problemStrength: { ...validDim },
      evidenceQuality: {
        ...validDim,
        evidenceRefs: [],
        rationale: "目前证据不足，仅有少量意愿声明",
      },
      solutionGap: { ...validDim },
      mvpFeasibility: { ...validDim },
      sustainability: { ...validDim },
      recommendation: "continue_validation",
      overallRationale: "整体问题真实存在，但证据链仍需补充独立样本。",
      ...overrides,
    };
  }

  it("accepts valid five-dimension input, dedupes refs and normalizes paymentIntentNote", () => {
    const parsed = assessmentCreateSchema.parse({
      ...baseAssessment(),
      paymentIntentNote: "   ",
    });
    expect(parsed.paymentIntentNote).toBeNull();
    expect(parsed.problemStrength.evidenceRefs).toEqual([UUID_1]);
    expect(parsed.evidenceQuality.rationale).toContain("证据不足");
  });

  it("requires '证据不足' when evidenceRefs is empty and strict three keys per dimension", () => {
    expectValidationFailure(
      baseAssessment({
        sustainability: {
          rating: "low",
          rationale: "暂时看一般",
          evidenceRefs: [],
        },
      }),
      assessmentCreateSchema,
      "sustainability.rationale",
    );
    for (const extra of [{ score: 8 }, { weight: 0.5 }, { label: "x" }]) {
      expectValidationFailure(
        baseAssessment({ problemStrength: { ...validDim, ...extra } }),
        assessmentCreateSchema,
      );
    }
    expectValidationFailure(
      baseAssessment({
        problemStrength: { rating: "medium", rationale: "理由充足" },
      }),
      assessmentCreateSchema,
    );
    expectValidationFailure(
      baseAssessment({
        problemStrength: { ...validDim, evidenceRefs: ["not-a-uuid"] },
      }),
      assessmentCreateSchema,
      "problemStrength.evidenceRefs",
    );
    expectValidationFailure(
      baseAssessment({
        problemStrength: {
          ...validDim,
          evidenceRefs: Array.from(
            { length: 51 },
            (_, i) => `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
          ),
        },
      }),
      assessmentCreateSchema,
      "problemStrength.evidenceRefs",
    );
  });

  it("rejects top-level assessedBy, version, score/totalScore and bad recommendation", () => {
    for (const extra of [
      { assessedBy: UUID_1 },
      { version: 99 },
      { id: UUID_1 },
      { wishId: UUID_2 },
      { score: 92 },
      { totalScore: 4.5 },
    ]) {
      expectValidationFailure(baseAssessment(extra), assessmentCreateSchema);
    }
    expectValidationFailure(
      baseAssessment({ recommendation: "auto_build" }),
      assessmentCreateSchema,
      "recommendation",
    );
  });

  it("produces exact 13-key Assessment DTO without total score", () => {
    const row = {
      id: UUID_1,
      wishId: UUID_2,
      version: 3,
      problemStrength: {
        rating: "high",
        rationale: "痛点强烈且频繁",
        evidenceRefs: [UUID_1],
      },
      evidenceQuality: {
        rating: "medium",
        rationale: "质量尚可",
        evidenceRefs: [],
      },
      solutionGap: {
        rating: "medium",
        rationale: "现有工具笨重",
        evidenceRefs: [],
      },
      mvpFeasibility: {
        rating: "high",
        rationale: "规则明确易实现",
        evidenceRefs: [],
      },
      sustainability: {
        rating: "unknown",
        rationale: "证据不足待观察",
        evidenceRefs: [],
      },
      paymentIntentNote: null,
      recommendation: "continue_validation",
      overallRationale: "总体值得继续验证但暂不进入建造。",
      assessedBy: UUID_1,
      createdAt: new Date("2026-12-31T09:00:00.000Z"),
    };
    const dto = toAssessmentDto(row);
    expect(Object.keys(dto).sort()).toEqual(
      [
        "id",
        "wishId",
        "version",
        "problemStrength",
        "evidenceQuality",
        "solutionGap",
        "mvpFeasibility",
        "sustainability",
        "paymentIntentNote",
        "recommendation",
        "overallRationale",
        "assessedBy",
        "createdAt",
      ].sort(),
    );
    expect(JSON.stringify(dto)).not.toContain("totalScore");
  });

  it("keeps wishTransitionInputSchema toStatus on full WISH_STATUSES (graph conflicts handled in service 409) and strict", () => {
    for (const toStatus of WISH_STATUSES) {
      expect(wishTransitionInputSchema.parse({ toStatus }).toStatus).toBe(
        toStatus,
      );
    }
    expectValidationFailure(
      { toStatus: "not_a_status" },
      wishTransitionInputSchema,
      "toStatus",
    );
    expectValidationFailure(
      { toStatus: "triage", status: "validated" },
      wishTransitionInputSchema,
    );
    expectValidationFailure(
      { toStatus: "triage", reason: "字".repeat(501) },
      wishTransitionInputSchema,
      "reason",
    );

    // M2 PATCH still rejects `status` with 400 VALIDATION_ERROR details.fields.status.
    expectValidationFailure(
      { title: "新的标题长度足够十个字符", status: "validated" },
      wishUpdateSchema,
      "status",
    );
  });

  it("moderationWishQuerySchema accepts archived & public statuses and rejects draft/unknown keys", () => {
    expect(moderationWishQuerySchema.parse({ status: "archived" }).status).toBe(
      "archived",
    );
    expect(moderationWishQuerySchema.parse({}).status).toBeUndefined();
    expectValidationFailure(
      { status: "draft" },
      moderationWishQuerySchema,
      "status",
    );
    expectValidationFailure({ ownerUserId: UUID_1 }, moderationWishQuerySchema);
  });

  it("toModerationWishItem returns 20 explicit public fields without ownerUserId", () => {
    const now = new Date("2026-12-31T08:00:00.000Z");
    const item = toModerationWishItem({
      id: UUID_1,
      publicRef: "W-AB12CD34",
      slug: "abcdefghij12345678",
      title: "自动整理每周发票文件",
      problemStatement: "财务每周都要花数小时手动下载并分类电子发票文件。",
      status: "archived",
      categoryKey: "file_processing",
      categoryLabel: "文件处理",
      tags: ["发票"],
      occurrenceFrequency: "weekly",
      createdAt: now,
      updatedAt: now,
      targetUser: "财务专员",
      usageScenario: "每周五集中归档",
      currentSolution: "手工下载",
      expectedOutcome: null,
      impactDescription: null,
      archivedAt: now,
      ownerUserId: "owner-should-not-leak",
    } as Parameters<typeof toModerationWishItem>[0]);
    expect(Object.keys(item).sort()).toEqual(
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
        "evidenceSummary",
        "archivedAt",
      ].sort(),
    );
    expect(JSON.stringify(item)).not.toContain("owner-should-not-leak");
  });
});
