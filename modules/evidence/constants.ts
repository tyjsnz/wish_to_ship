// 2026-12-31 M3: 证据共享常量（纯数据，可同时供服务端与客户端组件引用）

export const EVIDENCE_TYPES = [
  "problem_frequency",
  "sample_offer",
  "interview_opt_in",
  "trial_opt_in",
  "workflow_data",
  "payment_intent",
  "alternative_dissatisfaction",
  "other",
] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  problem_frequency: "发生频率佐证",
  sample_offer: "样本意愿",
  interview_opt_in: "访谈意愿",
  trial_opt_in: "试用意愿",
  workflow_data: "工作流数据",
  payment_intent: "付费意愿声明",
  alternative_dissatisfaction: "现有替代方案不满",
  other: "其他证据",
};

/** Participation commitment types deduplicated per (wish, actor, type). */
export const PARTICIPATION_EVIDENCE_TYPES = [
  "sample_offer",
  "interview_opt_in",
  "trial_opt_in",
  "payment_intent",
] as const;
export type ParticipationEvidenceType =
  (typeof PARTICIPATION_EVIDENCE_TYPES)[number];

export function isParticipationEvidenceType(
  value: string,
): value is ParticipationEvidenceType {
  return (PARTICIPATION_EVIDENCE_TYPES as readonly string[]).includes(value);
}

export const EVIDENCE_CONSENT_SCOPES = [
  "private",
  "workspace",
  "public",
] as const;
export type EvidenceConsentScope = (typeof EVIDENCE_CONSENT_SCOPES)[number];

export const EVIDENCE_CONSENT_SCOPE_LABELS: Record<
  EvidenceConsentScope,
  string
> = {
  private: "仅自己与管理人可见（private）",
  workspace: "工作区成员可见（workspace）",
  public: "计入公开证据摘要（public）",
};

export const EVIDENCE_VERIFICATION_STATUSES = [
  "unverified",
  "verified",
  "rejected",
] as const;
export type EvidenceVerificationStatus =
  (typeof EVIDENCE_VERIFICATION_STATUSES)[number];

export const EVIDENCE_VERIFICATION_STATUS_LABELS: Record<
  EvidenceVerificationStatus,
  string
> = {
  unverified: "待核验",
  verified: "已核验",
  rejected: "已驳回",
};

export const EVIDENCE_CREATE_RATE_LIMIT_PER_HOUR = 60;
export const EVIDENCE_CREATE_RATE_WINDOW_MS = 60 * 60 * 1000;
export const EVIDENCE_IDEMPOTENCY_SCOPE = "evidence.create";

export const EVIDENCE_LIMITS = {
  summaryMin: 3,
  summaryMax: 4000,
  sourceLabelMin: 1,
  sourceLabelMax: 200,
  noteMax: 1000,
  shortNoteMax: 500,
  budgetNoteMax: 200,
  currencyNoteMax: 32,
  urlMaxLength: 2000,
  reasonMax: 500,
} as const;
