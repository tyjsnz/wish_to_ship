import { describe, expect, it } from "vitest";

import { renderBriefMarkdown } from "@/modules/brief/markdown";
import {
  briefActionInputSchema,
  briefContentSchema,
  findBriefCompletenessIssues,
  opportunityQuerySchema,
} from "@/modules/brief/validation";
import {
  applicationDecisionSchema,
  buildApplicationCreateSchema,
} from "@/modules/build/validation";

// 2026-12-31 M4 (ADR-0006): Brief input/completeness/Markdown and build application validation.

const validBrief = {
  title: "发票差异自动核对工具",
  problemContext:
    "财务团队每周需要花四个小时逐张核对供应商 PDF 发票金额与税率，人工比对极易漏行出错。",
  targetUsers: "中小型贸易公司的财务专员",
  goals: "自动比对发票与采购订单并标出差异行，将核对时间缩短到半小时以内。",
  mvpScope: ["上传 PDF 发票并提取金额与税率", "与采购订单表格比对并高亮差异"],
  nonGoals: ["不做自动付款", "不写入 ERP 系统"],
  userScenarios: [
    "每周收到供应商发票后，财务专员批量上传并查看差异清单。",
    "发现差异后人工复核并导出核对结果。",
  ],
  functionalRequirements: ["支持批量上传 PDF", "差异结果可导出 CSV"],
  acceptanceCriteria: [
    {
      given: "存在金额不一致的发票",
      when: "财务专员点击开始核对",
      then: "差异行被高亮并标记差异金额",
    },
  ],
  risks: ["PDF 版式不统一导致提取字段缺失"],
  referenceLinks: [
    { label: "示例采购订单模板", url: "https://example.com/po-template" },
  ],
  openQuestions: ["是否需要支持多币种？"],
};

describe("Brief validation (ADR-0006 §1)", () => {
  it("accepts a complete Brief and trims fields", () => {
    const parsed = briefContentSchema.parse({
      ...validBrief,
      title: "  发票差异自动核对工具  ",
    });
    expect(parsed.title).toBe("发票差异自动核对工具");
    expect(parsed.mvpScope).toHaveLength(2);
    expect(parsed.referenceLinks[0]?.url).toBe(
      "https://example.com/po-template",
    );
  });

  it("accepts an incomplete draft (draft completeness is enforced on confirm/publish)", () => {
    const draft = briefContentSchema.parse({
      title: "草稿",
      problemContext: "",
      targetUsers: "",
      goals: "",
      mvpScope: [],
      nonGoals: [],
      userScenarios: [],
      functionalRequirements: [],
      acceptanceCriteria: [],
      risks: [],
      referenceLinks: [],
      openQuestions: [],
    });
    expect(draft.problemContext).toBe("");
    expect(findBriefCompletenessIssues(draft).length).toBeGreaterThan(5);
  });

  it("rejects unknown fields and non-http(s) reference links", () => {
    expect(
      briefContentSchema.safeParse({ ...validBrief, status: "published" })
        .success,
    ).toBe(false);
    expect(
      briefContentSchema.safeParse({
        ...validBrief,
        referenceLinks: [{ label: "恶意链接", url: "javascript:alert(1)" }],
      }).success,
    ).toBe(false);
    expect(
      briefContentSchema.safeParse({
        ...validBrief,
        referenceLinks: [{ label: "本地文件", url: "file:///etc/passwd" }],
      }).success,
    ).toBe(false);
    // Reference label may exist without a URL (explicitly left blank).
    const noUrl = briefContentSchema.parse({
      ...validBrief,
      referenceLinks: [{ label: "内部访谈记录（无链接）" }],
    });
    expect(noUrl.referenceLinks[0]).toEqual({
      label: "内部访谈记录（无链接）",
    });
  });

  it("reports every missing completeness item with field paths", () => {
    const empty = briefContentSchema.parse({
      title: "草",
      problemContext: "",
      targetUsers: "",
      goals: "",
      mvpScope: [],
      nonGoals: [],
      userScenarios: [],
      functionalRequirements: [],
      acceptanceCriteria: [],
      risks: [],
      referenceLinks: [],
      openQuestions: [],
    });
    const issues = findBriefCompletenessIssues(empty);
    const paths = issues.map((issue) => issue.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "title",
        "problemContext",
        "targetUsers",
        "goals",
        "mvpScope",
        "nonGoals",
        "userScenarios",
        "functionalRequirements",
        "acceptanceCriteria",
        "risks",
      ]),
    );

    const partialCriteria = briefContentSchema.parse({
      ...validBrief,
      acceptanceCriteria: [{ given: "有发票", when: "", then: "高亮差异" }],
    });
    const criteriaIssues = findBriefCompletenessIssues(partialCriteria);
    expect(criteriaIssues.map((issue) => issue.path)).toContain(
      "acceptanceCriteria.0",
    );

    const complete = briefContentSchema.parse(validBrief);
    expect(findBriefCompletenessIssues(complete)).toEqual([]);
  });

  it("keeps action body schema strict", () => {
    expect(briefActionInputSchema.safeParse({}).success).toBe(true);
    expect(briefActionInputSchema.safeParse({ force: true }).success).toBe(
      false,
    );
  });

  it("validates opportunity query parameters strictly", () => {
    const parsed = opportunityQuerySchema.parse({
      q: " 发票 ",
      category: "Automation",
    });
    expect(parsed).toEqual({
      q: "发票",
      category: "automation",
      page: 1,
      limit: 20,
    });
    expect(
      opportunityQuerySchema.safeParse({ category: "INVALID!" }).success,
    ).toBe(false);
    expect(opportunityQuerySchema.safeParse({ limit: 999 }).success).toBe(
      false,
    );
    expect(
      opportunityQuerySchema.safeParse({ status: "published" }).success,
    ).toBe(false);
  });
});

describe("Brief Markdown export (AT-013)", () => {
  it("renders every section and evidence counts without private identifiers", () => {
    const content = briefContentSchema.parse(validBrief);
    const markdown = renderBriefMarkdown({
      publicRef: "W-2026-ABCDEF",
      briefTitle: content.title,
      version: 2,
      statusLabel: "已发布（当前版本已确认）",
      confirmedAt: "2026-12-31T09:00:00.000Z",
      generatedAt: "2026-12-31T10:00:00.000Z",
      content: {
        problemContext: content.problemContext,
        targetUsers: content.targetUsers,
        goals: content.goals,
        mvpScope: content.mvpScope,
        nonGoals: content.nonGoals,
        userScenarios: content.userScenarios,
        functionalRequirements: content.functionalRequirements,
        acceptanceCriteria: content.acceptanceCriteria,
        risks: content.risks,
        referenceLinks: content.referenceLinks.map((item) => ({
          label: item.label,
          url: item.url ?? null,
        })),
        openQuestions: content.openQuestions,
      },
      evidenceSummary: {
        totalEvidenceCount: 7,
        verifiedEvidenceCount: 4,
        independentParticipantCount: 3,
        sampleOfferCount: 2,
        interviewOptInCount: 1,
        trialOptInCount: 1,
        paymentIntentCount: 1,
        workflowDataCount: 2,
      },
    });

    expect(markdown).toContain("# 发票差异自动核对工具");
    expect(markdown).toContain("需求编号：W-2026-ABCDEF");
    expect(markdown).toContain("Brief 版本：v2");
    expect(markdown).toContain("## MVP 范围");
    expect(markdown).toContain("## 非目标");
    expect(markdown).toContain("## 验收标准（Given / When / Then）");
    expect(markdown).toContain("### AC-1");
    expect(markdown).toContain("**Given** 存在金额不一致的发票");
    expect(markdown).toContain("**When** 财务专员点击开始核对");
    expect(markdown).toContain("**Then** 差异行被高亮并标记差异金额");
    expect(markdown).toContain("公开证据总数：7");
    expect(markdown).toContain("已核验公开证据：4");
    expect(markdown).toContain("付费意愿声明（非实际付款）：1");
    expect(markdown).not.toContain("owner@example");
    expect(markdown).not.toContain("workspaceId");
    expect(markdown).not.toContain("ownerUserId");
    expect(markdown).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i);
  });
});

describe("Build application validation (ADR-0006 §4)", () => {
  const proposal =
    "我计划用两周完成 MVP：先实现 PDF 字段提取，再实现差异比对并导出结果。";

  it("accepts a valid application and trims optional fields", () => {
    const parsed = buildApplicationCreateSchema.parse({
      proposal: `  ${proposal}  `,
      estimatedDuration: "  4 周  ",
      portfolioUrls: ["https://example.com/portfolio"],
    });
    expect(parsed.proposal).toBe(proposal);
    expect(parsed.estimatedDuration).toBe("4 周");
    expect(parsed.portfolioUrls).toEqual(["https://example.com/portfolio"]);

    const minimal = buildApplicationCreateSchema.parse({ proposal });
    expect(minimal.estimatedDuration).toBeUndefined();
    expect(minimal.portfolioUrls).toEqual([]);
  });

  it("rejects short proposals, oversized lists, unsafe URLs and role/status injection", () => {
    expect(
      buildApplicationCreateSchema.safeParse({ proposal: "太短了" }).success,
    ).toBe(false);
    expect(
      buildApplicationCreateSchema.safeParse({
        proposal,
        portfolioUrls: [
          "https://example.com/1",
          "https://example.com/2",
          "https://example.com/3",
          "https://example.com/4",
          "https://example.com/5",
          "https://example.com/6",
        ],
      }).success,
    ).toBe(false);
    for (const badUrl of [
      "javascript:alert(1)",
      "ftp://example.com/file",
      "not-a-url",
    ]) {
      expect(
        buildApplicationCreateSchema.safeParse({
          proposal,
          portfolioUrls: [badUrl],
        }).success,
      ).toBe(false);
    }
    for (const injected of [
      { status: "accepted" },
      { applicantUserId: "someone" },
      { decision: "accept" },
    ]) {
      expect(
        buildApplicationCreateSchema.safeParse({
          proposal,
          ...injected,
        }).success,
      ).toBe(false);
    }
  });

  it("requires a reason only when rejecting and rejects unknown fields", () => {
    expect(
      applicationDecisionSchema.safeParse({ decision: "accept" }).success,
    ).toBe(true);
    expect(
      applicationDecisionSchema.safeParse({
        decision: "accept",
        reason: "方案清晰",
      }).success,
    ).toBe(true);
    expect(
      applicationDecisionSchema.safeParse({ decision: "reject" }).success,
    ).toBe(false);
    expect(
      applicationDecisionSchema.safeParse({
        decision: "reject",
        reason: " ",
      }).success,
    ).toBe(false);
    expect(
      applicationDecisionSchema.safeParse({
        decision: "reject",
        reason: "x",
      }).success,
    ).toBe(false);
    expect(
      applicationDecisionSchema.safeParse({
        decision: "reject",
        reason: "方案与需求范围不匹配",
      }).success,
    ).toBe(true);
    expect(
      applicationDecisionSchema.safeParse({
        decision: "accept",
        status: "accepted",
      }).success,
    ).toBe(false);
    expect(
      applicationDecisionSchema.safeParse({ decision: "pending" }).success,
    ).toBe(false);
  });
});
