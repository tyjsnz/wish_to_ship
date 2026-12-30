import { getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";
import { wishActionForbidden } from "../errors";
import type { WishDbClient, WishWithRelations } from "./access";
import { loadGovernanceWish } from "./governance-access";
import { WISH_LIMITS } from "../constants";

// 2026-12-31 M3 (ADR-0005 §6, ADR-0001 #6): versioned ReadinessPolicy (m3-v1).

export const READINESS_POLICY_VERSION = "m3-v1" as const;

export const READINESS_CONDITION_CODES = [
  "problem_fields_incomplete",
  "independent_evidence_insufficient",
  "high_quality_evidence_missing",
  "mvp_scope_missing",
  "acceptance_criteria_missing",
  "public_consent_missing",
  "brief_not_confirmed_public",
  "policy_safety_blocked",
] as const;

export type ReadinessConditionCode = (typeof READINESS_CONDITION_CODES)[number];

export const READINESS_CONDITION_LABELS: Record<
  ReadinessConditionCode,
  string
> = {
  problem_fields_incomplete:
    "问题、目标用户或使用场景字段不完整，或发生频率为“不确定”",
  independent_evidence_insufficient: "非需求提出者的独立证据不足 2 人",
  high_quality_evidence_missing: "缺少经核验的高质量工作流数据证据",
  mvp_scope_missing: "尚未形成明确的 MVP 范围（依赖 Brief）",
  acceptance_criteria_missing: "尚未定义可验收的标准（依赖 Brief）",
  public_consent_missing: "需求未公开或缺少有效的公开授权记录",
  brief_not_confirmed_public:
    "尚未有经确认且允许公开的 Brief（硬前提，M4 开放）",
  policy_safety_blocked: "需求被安全或合规策略封禁",
};

const WAIVABLE_CONDITION_SET = new Set<ReadinessConditionCode>([
  "problem_fields_incomplete",
  "independent_evidence_insufficient",
  "high_quality_evidence_missing",
  "mvp_scope_missing",
  "acceptance_criteria_missing",
]);

export function isReadinessConditionWaivable(
  code: ReadinessConditionCode,
): boolean {
  return WAIVABLE_CONDITION_SET.has(code);
}

export interface ReadinessEvidenceFact {
  actorUserId: string;
  evidenceType: string;
  verificationStatus: string;
}

export interface ReadinessFacts {
  problemStatement: string;
  targetUser: string;
  usageScenario: string;
  occurrenceFrequency: string;
  visibility: string;
  publicConsentAt: Date | null;
  archivedAt: Date | null;
  ownerUserId: string;
  evidence: readonly ReadinessEvidenceFact[];
  /** M3 has no Brief entity yet, so this is always false (hard precondition). */
  hasConfirmedPublicBrief: boolean;
  /** M3 has no compliance ban flag on wishes, so this is always false. */
  isSafetyBlocked: boolean;
}

export interface ReadinessCheckItem {
  code: ReadinessConditionCode;
  satisfied: boolean;
  waivable: boolean;
}

export interface ReadinessResult {
  policyVersion: typeof READINESS_POLICY_VERSION;
  ready: boolean;
  missingConditions: ReadinessConditionCode[];
  checks: ReadinessCheckItem[];
}

/** Pure policy evaluation — deterministic, no IO. */
export function evaluateReadiness(facts: ReadinessFacts): ReadinessResult {
  const problemComplete =
    facts.problemStatement.trim().length >= WISH_LIMITS.problemMin &&
    facts.targetUser.trim().length >= WISH_LIMITS.targetUserMin &&
    facts.usageScenario.trim().length >= WISH_LIMITS.usageScenarioMin &&
    facts.occurrenceFrequency !== "unknown";

  const independentActors = new Set<string>();
  let highQualityCount = 0;
  for (const item of facts.evidence) {
    if (item.actorUserId === facts.ownerUserId) continue;
    if (item.verificationStatus === "rejected") continue;
    independentActors.add(item.actorUserId);
    if (
      item.verificationStatus === "verified" &&
      item.evidenceType === "workflow_data"
    ) {
      highQualityCount += 1;
    }
  }

  const hasEnoughIndependent = independentActors.size >= 2;
  const hasHighQuality = highQualityCount >= 1;
  // ADR-0005 §6.3 either-or threshold: only when BOTH fail do BOTH codes appear.
  const evidenceThresholdMet = hasEnoughIndependent || hasHighQuality;

  const publicConsentSatisfied =
    facts.visibility === "public" &&
    facts.publicConsentAt !== null &&
    facts.archivedAt === null;

  const satisfiedByCode: Record<ReadinessConditionCode, boolean> = {
    problem_fields_incomplete: problemComplete,
    independent_evidence_insufficient: hasEnoughIndependent,
    high_quality_evidence_missing: hasHighQuality,
    mvp_scope_missing: false, // M3 has no Brief entity: always missing until M4 Brief lands.
    acceptance_criteria_missing: false, // M3 has no Brief entity: always missing until M4 Brief lands.
    public_consent_missing: publicConsentSatisfied,
    brief_not_confirmed_public: facts.hasConfirmedPublicBrief, // M3: always missing (Brief is M4).
    policy_safety_blocked: !facts.isSafetyBlocked,
  };

  const checks: ReadinessCheckItem[] = READINESS_CONDITION_CODES.map(
    (code) => ({
      code,
      satisfied: satisfiedByCode[code],
      waivable: isReadinessConditionWaivable(code),
    }),
  );

  const missingConditions: ReadinessConditionCode[] = [];
  for (const check of checks) {
    if (
      check.code === "independent_evidence_insufficient" ||
      check.code === "high_quality_evidence_missing"
    ) {
      continue;
    }
    if (!check.satisfied) {
      missingConditions.push(check.code);
    }
  }
  if (!evidenceThresholdMet) {
    // Insert the pair at its canonical position (before mvp_scope_missing).
    const insertAt = missingConditions.indexOf("mvp_scope_missing");
    const pair: ReadinessConditionCode[] = [
      "independent_evidence_insufficient",
      "high_quality_evidence_missing",
    ];
    if (insertAt === -1) {
      missingConditions.push(...pair);
    } else {
      missingConditions.splice(insertAt, 0, ...pair);
    }
  }

  return {
    policyVersion: READINESS_POLICY_VERSION,
    ready: missingConditions.length === 0,
    missingConditions,
    checks,
  };
}

export async function evaluateWishReadinessFromDb(
  db: WishDbClient,
  wish: Pick<
    WishWithRelations,
    | "id"
    | "problemStatement"
    | "targetUser"
    | "usageScenario"
    | "occurrenceFrequency"
    | "visibility"
    | "publicConsentAt"
    | "archivedAt"
    | "ownerUserId"
  >,
): Promise<ReadinessResult> {
  const evidence = await db.evidence.findMany({
    where: { wishId: wish.id },
    select: { actorUserId: true, evidenceType: true, verificationStatus: true },
  });
  return evaluateReadiness({
    problemStatement: wish.problemStatement,
    targetUser: wish.targetUser,
    usageScenario: wish.usageScenario,
    occurrenceFrequency: wish.occurrenceFrequency,
    visibility: wish.visibility,
    publicConsentAt: wish.publicConsentAt,
    archivedAt: wish.archivedAt,
    ownerUserId: wish.ownerUserId,
    evidence,
    hasConfirmedPublicBrief: false,
    isSafetyBlocked: false,
  });
}

export async function getWishReadinessForActor(
  actor: Actor,
  wishId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<ReadinessResult> {
  const context = await loadGovernanceWish(db, wishId, actor);
  if (context.accessKind !== "public_moderator" && !context.isManager) {
    throw wishActionForbidden();
  }
  return evaluateWishReadinessFromDb(db, context.wish);
}
