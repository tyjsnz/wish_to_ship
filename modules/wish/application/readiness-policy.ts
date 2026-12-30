import { getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";
import { wishActionForbidden } from "../errors";
import type { WishDbClient, WishWithRelations } from "./access";
import { loadGovernanceWish } from "./governance-access";
import { WISH_LIMITS } from "../constants";

// 2026-12-31 M4 (ADR-0006 §2): versioned ReadinessPolicy (m4-v1) backed by the real Brief.

export const READINESS_POLICY_VERSION = "m4-v1" as const;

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
  mvp_scope_missing: "尚未在 Brief 中形成明确的 MVP 范围",
  acceptance_criteria_missing:
    "尚未在 Brief 中定义完整的 Given/When/Then 验收标准",
  public_consent_missing: "需求未公开或缺少有效的公开授权记录",
  brief_not_confirmed_public:
    "尚未有经确认且允许公开的 Brief（硬前提，不可豁免）",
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

export interface ReadinessBriefFact {
  status: string;
  visibility: string;
  currentVersion: number;
  confirmedVersion: number | null;
  confirmedAt: Date | null;
  hasMvpScope: boolean;
  hasAcceptanceCriteria: boolean;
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
  /** Current Brief facts; null when the Wish has no Brief yet (M4). */
  brief: ReadinessBriefFact | null;
  /** No compliance ban flag exists on wishes yet, so this is always false. */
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

  const wishPublicAndActive =
    facts.visibility === "public" && facts.archivedAt === null;
  const publicConsentSatisfied =
    wishPublicAndActive && facts.publicConsentAt !== null;

  const brief = facts.brief;
  const hasConfirmedPublicBrief = Boolean(
    brief &&
    wishPublicAndActive &&
    brief.status === "published" &&
    brief.visibility === "public" &&
    brief.confirmedVersion === brief.currentVersion &&
    brief.confirmedAt !== null,
  );

  const satisfiedByCode: Record<ReadinessConditionCode, boolean> = {
    problem_fields_incomplete: problemComplete,
    independent_evidence_insufficient: hasEnoughIndependent,
    high_quality_evidence_missing: hasHighQuality,
    mvp_scope_missing: Boolean(brief?.hasMvpScope),
    acceptance_criteria_missing: Boolean(brief?.hasAcceptanceCriteria),
    public_consent_missing: publicConsentSatisfied,
    brief_not_confirmed_public: hasConfirmedPublicBrief,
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

function asStringItems(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function hasCompleteAcceptanceCriteria(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return false;
  return value.every((item) => {
    if (!item || typeof item !== "object") return false;
    const record = item as Record<string, unknown>;
    return (
      typeof record.given === "string" &&
      record.given.trim().length >= 2 &&
      typeof record.when === "string" &&
      record.when.trim().length >= 2 &&
      typeof record.then === "string" &&
      record.then.trim().length >= 2
    );
  });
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
  const [evidence, brief] = await Promise.all([
    db.evidence.findMany({
      where: { wishId: wish.id },
      select: {
        actorUserId: true,
        evidenceType: true,
        verificationStatus: true,
      },
    }),
    db.brief.findUnique({
      where: { wishId: wish.id },
      select: {
        status: true,
        visibility: true,
        currentVersion: true,
        confirmedVersion: true,
        confirmedAt: true,
        versions: {
          select: { version: true, mvpScope: true, acceptanceCriteria: true },
        },
      },
    }),
  ]);

  let briefFact: ReadinessBriefFact | null = null;
  if (brief) {
    const current =
      brief.versions.find((item) => item.version === brief.currentVersion) ??
      brief.versions[brief.versions.length - 1];
    briefFact = {
      status: brief.status,
      visibility: brief.visibility,
      currentVersion: brief.currentVersion,
      confirmedVersion: brief.confirmedVersion,
      confirmedAt: brief.confirmedAt,
      hasMvpScope: current ? asStringItems(current.mvpScope).length > 0 : false,
      hasAcceptanceCriteria: current
        ? hasCompleteAcceptanceCriteria(current.acceptanceCriteria)
        : false,
    };
  }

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
    brief: briefFact,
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
