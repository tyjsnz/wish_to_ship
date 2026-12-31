// 2026-12-31 M5 (ADR-0007 §2): tester authorization, adoption feedback and shipped case constants.

export const TESTER_AUTHORIZABLE_WISH_STATUSES = [
  "build_ready",
  "building",
  "shipped",
  "adopted",
] as const;

export const CONTINUED_USE_INTENTS = [
  "yes",
  "maybe",
  "no",
  "not_applicable",
] as const;
export type ContinuedUseIntent = (typeof CONTINUED_USE_INTENTS)[number];

export const CONTINUED_USE_INTENT_LABELS: Record<ContinuedUseIntent, string> = {
  yes: "会持续使用",
  maybe: "可能会继续使用",
  no: "不会继续使用",
  not_applicable: "不适用",
};

export const TESTER_BASES = ["wish_owner", "authorized_tester"] as const;
export type TesterBasis = (typeof TESTER_BASES)[number];

export const TESTER_BASIS_LABELS: Record<TesterBasis, string> = {
  wish_owner: "原始需求者",
  authorized_tester: "授权测试者",
};

export const FEEDBACK_LIMITS = {
  noteMax: 300,
  revokeReasonMax: 500,
  feedbackMin: 10,
  feedbackMax: 5000,
  withdrawalReasonMax: 500,
} as const;

export const ADOPTION_POLICY_VERSION = "m5-v1";

export const ADOPTION_REQUIREMENT_CODES = [
  "authorized_positive_feedback",
] as const;
export type AdoptionRequirementCode =
  (typeof ADOPTION_REQUIREMENT_CODES)[number];

export const ADOPTION_REQUIREMENT_LABELS: Record<
  AdoptionRequirementCode,
  string
> = {
  authorized_positive_feedback:
    "至少需要一条授权测试者的有效正向反馈（已试用且解决了核心问题，且所在交付为当前有效交付）",
};

export const SHIPPED_LIMITS = {
  defaultPage: 1,
  defaultLimit: 20,
  maxLimit: 50,
} as const;
