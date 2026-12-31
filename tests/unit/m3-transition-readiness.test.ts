import { describe, expect, it } from "vitest";

import {
  M5_MANUAL_TRANSITION_GRAPH,
  M5_SYSTEM_ONLY_TRANSITIONS,
  assertM5TransitionAllowed,
  canRestoreArchivedWish,
  isM5TransitionAllowed,
  isTransitionReasonRequired,
} from "@/modules/wish/application/transition-policy";
import {
  READINESS_CONDITION_CODES,
  READINESS_POLICY_VERSION,
  evaluateReadiness,
  type ReadinessBriefFact,
  type ReadinessFacts,
} from "@/modules/wish/application/readiness-policy";
import type { WishStatus } from "@/modules/wish/constants";

// 2026-12-31 M5: pure transition graph (manual edges), restore matrix and ReadinessPolicy m4-v1 tests.

function confirmedPublicBrief(
  overrides: Partial<ReadinessBriefFact> = {},
): ReadinessBriefFact {
  return {
    status: "published",
    visibility: "public",
    currentVersion: 1,
    confirmedVersion: 1,
    confirmedAt: new Date("2026-12-31T09:00:00.000Z"),
    hasMvpScope: true,
    hasAcceptanceCriteria: true,
    ...overrides,
  };
}

function baseFacts(overrides: Partial<ReadinessFacts> = {}): ReadinessFacts {
  return {
    problemStatement: "财务团队每周需要花费数小时手动整理大量电子发票文件。",
    targetUser: "财务专员",
    usageScenario: "每周五下午集中归档本周全部发票文件。",
    occurrenceFrequency: "weekly",
    visibility: "public",
    publicConsentAt: new Date("2026-12-31T08:00:00.000Z"),
    archivedAt: null,
    ownerUserId: "owner-1",
    evidence: [],
    brief: null,
    isSafetyBlocked: false,
    ...overrides,
  };
}

const STRONG_EVIDENCE = [
  {
    actorUserId: "u1",
    evidenceType: "workflow_data",
    verificationStatus: "verified",
  },
  {
    actorUserId: "u2",
    evidenceType: "workflow_data",
    verificationStatus: "verified",
  },
] as const;

describe("M5 transition policy (PRD §6.1, ADR-0007 §3.4)", () => {
  it("allows exactly the documented M5 manual graph and nothing else", () => {
    const expected: Record<WishStatus, readonly WishStatus[]> = {
      draft: [],
      submitted: ["triage", "archived"],
      triage: ["validating", "needs_info", "not_now", "archived"],
      needs_info: ["triage", "validating", "archived"],
      validating: ["validated", "not_now", "needs_info", "archived"],
      validated: ["brief_draft", "archived"],
      brief_draft: ["validated", "build_ready", "archived"],
      build_ready: ["archived"],
      building: ["archived"],
      shipped: ["adopted", "archived"],
      adopted: ["archived"],
      not_now: ["triage", "archived"],
      archived: ["triage"],
    };
    expect(M5_MANUAL_TRANSITION_GRAPH).toEqual(expected);

    for (const from of Object.keys(expected) as WishStatus[]) {
      for (const to of expected[from]) {
        expect(isM5TransitionAllowed(from, to)).toBe(true);
        expect(() => assertM5TransitionAllowed(from, to)).not.toThrow();
      }
    }
  });

  it("keeps system-triggered edges out of the manual graph", () => {
    expect(M5_SYSTEM_ONLY_TRANSITIONS).toEqual([
      { from: "build_ready", to: "building", trigger: "application_accepted" },
      { from: "building", to: "shipped", trigger: "delivery_submitted" },
      {
        from: "shipped",
        to: "building",
        trigger: "delivery_changes_requested",
      },
      { from: "adopted", to: "shipped", trigger: "feedback_withdrawn" },
    ]);
    for (const edge of M5_SYSTEM_ONLY_TRANSITIONS) {
      expect(isM5TransitionAllowed(edge.from, edge.to)).toBe(false);
    }
  });

  it("rejects skip-level, implicit rollback and system-only targets with 409 WISH_STATE_CONFLICT", () => {
    const forbiddenPairs: Array<[WishStatus, WishStatus]> = [
      ["submitted", "validating"],
      ["submitted", "validated"],
      ["submitted", "needs_info"],
      ["submitted", "not_now"],
      ["triage", "submitted"],
      ["triage", "validated"],
      ["validating", "triage"],
      ["validating", "brief_draft"],
      ["validating", "build_ready"],
      ["validated", "build_ready"],
      ["submitted", "build_ready"],
      ["triage", "building"],
      ["build_ready", "building"],
      ["validated", "shipped"],
      ["validated", "adopted"],
      ["building", "shipped"],
      ["shipped", "building"],
      ["adopted", "shipped"],
      ["draft", "submitted"],
    ];
    for (const [from, to] of forbiddenPairs) {
      expect(isM5TransitionAllowed(from, to)).toBe(false);
      try {
        assertM5TransitionAllowed(from, to);
        throw new Error("Expected assertM5TransitionAllowed to throw");
      } catch (error) {
        expect(error).toMatchObject({
          status: 409,
          code: "WISH_STATE_CONFLICT",
        });
      }
    }

    try {
      assertM5TransitionAllowed("building", "adopted");
      throw new Error("unreachable");
    } catch (error) {
      expect((error as Error).message).toContain("只有「已交付」");
    }
    try {
      assertM5TransitionAllowed("building", "shipped");
      throw new Error("unreachable");
    } catch (error) {
      expect((error as Error).message).toContain("提交交付");
    }
    try {
      assertM5TransitionAllowed("shipped", "building");
      throw new Error("unreachable");
    } catch (error) {
      expect((error as Error).message).toContain("自动回退");
    }
    try {
      assertM5TransitionAllowed("build_ready", "building");
      throw new Error("unreachable");
    } catch (error) {
      expect((error as Error).message).toContain("接受承接申请");
    }
    try {
      assertM5TransitionAllowed("validated", "build_ready");
      throw new Error("unreachable");
    } catch (error) {
      expect((error as Error).message).toContain("Brief 起草中");
    }
  });

  it("enforces restore permission separately from canManageWish", () => {
    // Personal creator can restore.
    expect(
      canRestoreArchivedWish(
        { workspaceId: null, ownerUserId: "u1" },
        "u1",
        null,
      ),
    ).toBe(true);
    expect(
      canRestoreArchivedWish(
        { workspaceId: null, ownerUserId: "u1" },
        "u2",
        null,
      ),
    ).toBe(false);

    // Workspace Owner/Admin can restore.
    expect(
      canRestoreArchivedWish(
        { workspaceId: "ws1", ownerUserId: "u1" },
        "u2",
        "owner",
      ),
    ).toBe(true);
    expect(
      canRestoreArchivedWish(
        { workspaceId: "ws1", ownerUserId: "u1" },
        "u3",
        "admin",
      ),
    ).toBe(true);

    // Plain workspace member creator CANNOT restore (matrix row: 仍为成员的工作区创建者 403).
    expect(
      canRestoreArchivedWish(
        { workspaceId: "ws1", ownerUserId: "u1" },
        "u1",
        "member",
      ),
    ).toBe(false);
    expect(
      canRestoreArchivedWish(
        { workspaceId: "ws1", ownerUserId: "u1" },
        "u4",
        "member",
      ),
    ).toBe(false);
  });

  it("computes required transition reasons accurately", () => {
    expect(
      isTransitionReasonRequired({
        fromStatus: "submitted",
        toStatus: "triage",
        governanceScope: "private_manager",
        exceptionApproved: false,
      }),
    ).toBe(false);
    for (const to of ["needs_info", "not_now", "archived"] as const) {
      expect(
        isTransitionReasonRequired({
          fromStatus: "triage",
          toStatus: to,
          governanceScope: "private_manager",
          exceptionApproved: false,
        }),
      ).toBe(true);
    }
    expect(
      isTransitionReasonRequired({
        fromStatus: "archived",
        toStatus: "triage",
        governanceScope: "private_manager",
        exceptionApproved: false,
      }),
    ).toBe(true);
    // Public Moderator governance always requires a reason (even category-only changes).
    expect(
      isTransitionReasonRequired({
        fromStatus: "submitted",
        toStatus: "triage",
        governanceScope: "public_moderator",
        exceptionApproved: false,
      }),
    ).toBe(true);
  });
});

describe("ReadinessPolicy m4-v1 (ADR-0006 §2)", () => {
  it("reports version, 8 ordered checks and correct waivable flags", () => {
    const result = evaluateReadiness(baseFacts());
    expect(result.policyVersion).toBe(READINESS_POLICY_VERSION);
    expect(READINESS_POLICY_VERSION).toBe("m4-v1");
    expect(result.checks.map((c) => c.code)).toEqual([
      ...READINESS_CONDITION_CODES,
    ]);
    expect(result.checks.filter((c) => c.waivable).map((c) => c.code)).toEqual([
      "problem_fields_incomplete",
      "independent_evidence_insufficient",
      "high_quality_evidence_missing",
      "mvp_scope_missing",
      "acceptance_criteria_missing",
    ]);
    for (const code of [
      "public_consent_missing",
      "brief_not_confirmed_public",
      "policy_safety_blocked",
    ]) {
      expect(result.checks.find((c) => c.code === code)?.waivable).toBe(false);
    }
  });

  it("flags incomplete problem fields including occurrenceFrequency=unknown", () => {
    expect(evaluateReadiness(baseFacts()).missingConditions).not.toContain(
      "problem_fields_incomplete",
    );
    expect(
      evaluateReadiness(baseFacts({ occurrenceFrequency: "unknown" }))
        .missingConditions,
    ).toContain("problem_fields_incomplete");
    expect(
      evaluateReadiness(baseFacts({ problemStatement: "太短" }))
        .missingConditions,
    ).toContain("problem_fields_incomplete");
    expect(
      evaluateReadiness(baseFacts({ usageScenario: "短" })).missingConditions,
    ).toContain("problem_fields_incomplete");
  });

  it("counts independent evidence excluding owner and rejected rows", () => {
    const bothMissing = [
      "independent_evidence_insufficient",
      "high_quality_evidence_missing",
    ];
    // Only owner's own evidence -> excluded.
    const ownerOnly = evaluateReadiness(
      baseFacts({
        evidence: [
          {
            actorUserId: "owner-1",
            evidenceType: "workflow_data",
            verificationStatus: "verified",
          },
          {
            actorUserId: "u1",
            evidenceType: "other",
            verificationStatus: "rejected",
          },
        ],
      }),
    );
    for (const code of bothMissing) {
      expect(ownerOnly.missingConditions).toContain(code);
    }

    // 2 distinct non-owner non-rejected users -> satisfied.
    const twoActors = evaluateReadiness(
      baseFacts({
        evidence: [
          {
            actorUserId: "u1",
            evidenceType: "other",
            verificationStatus: "unverified",
          },
          {
            actorUserId: "u1",
            evidenceType: "problem_frequency",
            verificationStatus: "unverified",
          },
          {
            actorUserId: "u2",
            evidenceType: "payment_intent",
            verificationStatus: "unverified",
          },
        ],
      }),
    );
    for (const code of bothMissing) {
      expect(twoActors.missingConditions).not.toContain(code);
    }

    // Only 1 independent user -> both codes appear together.
    const oneActor = evaluateReadiness(
      baseFacts({
        evidence: [
          {
            actorUserId: "u1",
            evidenceType: "sample_offer",
            verificationStatus: "verified",
          },
        ],
      }),
    );
    for (const code of bothMissing) {
      expect(oneActor.missingConditions).toContain(code);
    }
  });

  it("treats verified non-owner workflow_data (NOT sample_offer) as high-quality evidence", () => {
    // Verified workflow_data alone satisfies either-or evidence threshold even with <2 people.
    const withWorkflow = evaluateReadiness(
      baseFacts({
        evidence: [
          {
            actorUserId: "u1",
            evidenceType: "workflow_data",
            verificationStatus: "verified",
          },
        ],
      }),
    );
    expect(withWorkflow.missingConditions).not.toContain(
      "independent_evidence_insufficient",
    );
    expect(withWorkflow.missingConditions).not.toContain(
      "high_quality_evidence_missing",
    );

    // Verified sample_offer is only an offer, never counted as received workflow data.
    const withSample = evaluateReadiness(
      baseFacts({
        evidence: [
          {
            actorUserId: "u1",
            evidenceType: "sample_offer",
            verificationStatus: "verified",
          },
        ],
      }),
    );
    expect(withSample.missingConditions).toContain(
      "high_quality_evidence_missing",
    );

    // Unverified or rejected workflow_data does not count as high-quality.
    for (const status of ["unverified", "rejected"]) {
      const res = evaluateReadiness(
        baseFacts({
          evidence: [
            {
              actorUserId: "u1",
              evidenceType: "workflow_data",
              verificationStatus: status,
            },
          ],
        }),
      );
      expect(res.missingConditions).toContain("high_quality_evidence_missing");
    }
  });

  it("computes Brief-backed conditions: mvp, acceptance criteria and confirmed public Brief", () => {
    const noBrief = evaluateReadiness(baseFacts({ evidence: STRONG_EVIDENCE }));
    expect(noBrief.ready).toBe(false);
    expect(noBrief.missingConditions).toEqual([
      "mvp_scope_missing",
      "acceptance_criteria_missing",
      "brief_not_confirmed_public",
    ]);

    // Confirmed public Brief with MVP + acceptance criteria satisfies every condition.
    const ready = evaluateReadiness(
      baseFacts({
        evidence: STRONG_EVIDENCE,
        brief: confirmedPublicBrief(),
      }),
    );
    expect(ready.ready).toBe(true);
    expect(ready.missingConditions).toEqual([]);

    // Draft/private/unconfirmed Brief never satisfies the hard precondition.
    for (const overrides of [
      { status: "draft", visibility: "private" },
      { status: "published", visibility: "private" },
      { confirmedVersion: null },
      { confirmedVersion: 0 },
      { confirmedAt: null },
      { status: "published", visibility: "public", confirmedVersion: 2 },
    ] as Array<Partial<ReadinessBriefFact>>) {
      const res = evaluateReadiness(
        baseFacts({
          evidence: STRONG_EVIDENCE,
          brief: confirmedPublicBrief(overrides),
        }),
      );
      expect(res.missingConditions).toContain("brief_not_confirmed_public");
      expect(res.ready).toBe(false);
    }

    // Missing MVP scope / acceptance criteria are reported separately from the hard precondition.
    const partialBrief = evaluateReadiness(
      baseFacts({
        evidence: STRONG_EVIDENCE,
        brief: confirmedPublicBrief({
          hasMvpScope: false,
          hasAcceptanceCriteria: false,
        }),
      }),
    );
    expect(partialBrief.missingConditions).toEqual([
      "mvp_scope_missing",
      "acceptance_criteria_missing",
    ]);

    // Brief hard precondition also requires the Wish itself to be public and unarchived.
    for (const override of [
      { visibility: "private" },
      { archivedAt: new Date("2026-12-31T10:00:00.000Z") },
    ]) {
      const res = evaluateReadiness(
        baseFacts({
          ...override,
          evidence: STRONG_EVIDENCE,
          brief: confirmedPublicBrief(),
        }),
      );
      expect(res.missingConditions).toContain("brief_not_confirmed_public");
    }
  });

  it("respects public consent hard precondition", () => {
    for (const override of [
      { visibility: "private" },
      { publicConsentAt: null },
      { archivedAt: new Date() },
    ]) {
      const res = evaluateReadiness(
        baseFacts({ ...override, brief: confirmedPublicBrief() }),
      );
      expect(res.missingConditions).toContain("public_consent_missing");
      expect(
        res.checks.find((c) => c.code === "public_consent_missing")?.waivable,
      ).toBe(false);
    }
    // public_consent_missing and brief_not_confirmed_public are both hard preconditions.
    const res = evaluateReadiness(
      baseFacts({ visibility: "private", brief: confirmedPublicBrief() }),
    );
    expect(res.missingConditions).toContain("public_consent_missing");
    expect(res.missingConditions).toContain("brief_not_confirmed_public");
  });
});
