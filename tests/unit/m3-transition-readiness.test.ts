import { describe, expect, it } from "vitest";

import {
  M3_TRANSITION_GRAPH,
  assertM3TransitionAllowed,
  canRestoreArchivedWish,
  isM3TransitionAllowed,
  isTransitionReasonRequired,
} from "@/modules/wish/application/transition-policy";
import {
  READINESS_CONDITION_CODES,
  READINESS_POLICY_VERSION,
  evaluateReadiness,
  type ReadinessFacts,
} from "@/modules/wish/application/readiness-policy";
import type { WishStatus } from "@/modules/wish/constants";

// 2026-12-31 M3: pure transition graph, restore matrix and ReadinessPolicy m3-v1 tests.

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
    hasConfirmedPublicBrief: false,
    isSafetyBlocked: false,
    ...overrides,
  };
}

describe("M3 transition policy (PRD §6.1, C-02)", () => {
  it("allows exactly the documented M3 graph and nothing else", () => {
    const expected: Record<WishStatus, readonly WishStatus[]> = {
      draft: [],
      submitted: ["triage", "archived"],
      triage: ["validating", "needs_info", "not_now", "archived"],
      needs_info: ["triage", "validating", "archived"],
      validating: ["validated", "not_now", "needs_info", "archived"],
      validated: ["archived"],
      brief_draft: [],
      build_ready: [],
      building: [],
      shipped: [],
      adopted: [],
      not_now: ["triage", "archived"],
      archived: ["triage"],
    };
    expect(M3_TRANSITION_GRAPH).toEqual(expected);

    for (const from of Object.keys(expected) as WishStatus[]) {
      for (const to of expected[from]) {
        expect(isM3TransitionAllowed(from, to)).toBe(true);
        expect(() => assertM3TransitionAllowed(from, to)).not.toThrow();
      }
    }
  });

  it("rejects skip-level, implicit rollback and M4/M5 targets with 409 WISH_STATE_CONFLICT", () => {
    const forbiddenPairs: Array<[WishStatus, WishStatus]> = [
      ["submitted", "validating"],
      ["submitted", "validated"],
      ["submitted", "needs_info"],
      ["submitted", "not_now"],
      ["triage", "submitted"],
      ["triage", "validated"],
      ["validating", "triage"],
      ["validating", "brief_draft"],
      ["validated", "brief_draft"],
      ["validated", "build_ready"],
      ["submitted", "build_ready"],
      ["triage", "building"],
      ["validated", "shipped"],
      ["validated", "adopted"],
      ["draft", "submitted"],
    ];
    for (const [from, to] of forbiddenPairs) {
      expect(isM3TransitionAllowed(from, to)).toBe(false);
      try {
        assertM3TransitionAllowed(from, to);
        throw new Error("Expected assertM3TransitionAllowed to throw");
      } catch (error) {
        expect(error).toMatchObject({
          status: 409,
          code: "WISH_STATE_CONFLICT",
        });
      }
    }

    for (const target of [
      "brief_draft",
      "building",
      "shipped",
      "adopted",
    ] as const) {
      try {
        assertM3TransitionAllowed("validated", target);
        throw new Error("unreachable");
      } catch (error) {
        const message = (error as Error).message;
        expect(message.length).toBeGreaterThan(5);
        expect(message).not.toContain("build_ready");
      }
    }
    try {
      assertM3TransitionAllowed("validated", "brief_draft");
    } catch (error) {
      expect((error as Error).message).toContain("M4");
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

describe("ReadinessPolicy m3-v1 (ADR-0005 §6)", () => {
  it("reports version, 8 ordered checks and correct waivable flags", () => {
    const result = evaluateReadiness(baseFacts());
    expect(result.policyVersion).toBe(READINESS_POLICY_VERSION);
    expect(READINESS_POLICY_VERSION).toBe("m3-v1");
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

  it("never marks ready=true in M3 and respects public consent hard precondition", () => {
    const maxEvidence = evaluateReadiness(
      baseFacts({
        evidence: [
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
        ],
      }),
    );
    expect(maxEvidence.ready).toBe(false);
    expect(maxEvidence.missingConditions).toEqual([
      "mvp_scope_missing",
      "acceptance_criteria_missing",
      "brief_not_confirmed_public",
    ]);

    for (const override of [
      { visibility: "private" },
      { publicConsentAt: null },
      { archivedAt: new Date() },
    ]) {
      const res = evaluateReadiness(baseFacts(override));
      expect(res.missingConditions).toContain("public_consent_missing");
      expect(
        res.checks.find((c) => c.code === "public_consent_missing")?.waivable,
      ).toBe(false);
    }
  });
});
