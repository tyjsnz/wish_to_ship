// 2026-12-31 M3: 五维机会评估常量（纯数据，可安全用于客户端组件）

export const ASSESSMENT_DIMENSION_KEYS = [
  "problemStrength",
  "evidenceQuality",
  "solutionGap",
  "mvpFeasibility",
  "sustainability",
] as const;
export type AssessmentDimensionKey = (typeof ASSESSMENT_DIMENSION_KEYS)[number];

export const ASSESSMENT_DIMENSION_LABELS: Record<
  AssessmentDimensionKey,
  string
> = {
  problemStrength: "问题强度",
  evidenceQuality: "证据质量",
  solutionGap: "方案空白",
  mvpFeasibility: "MVP 可行性",
  sustainability: "可持续性",
};

export const ASSESSMENT_RATINGS = ["low", "medium", "high", "unknown"] as const;
export type AssessmentRating = (typeof ASSESSMENT_RATINGS)[number];

export const ASSESSMENT_RATING_LABELS: Record<AssessmentRating, string> = {
  low: "低",
  medium: "中",
  high: "高",
  unknown: "未知 / 证据不足",
};

export const ASSESSMENT_RECOMMENDATIONS = [
  "continue_validation",
  "ready_for_brief",
  "not_now",
] as const;
export type AssessmentRecommendation =
  (typeof ASSESSMENT_RECOMMENDATIONS)[number];

export const ASSESSMENT_RECOMMENDATION_LABELS: Record<
  AssessmentRecommendation,
  string
> = {
  continue_validation: "继续收集证据验证",
  ready_for_brief: "建议进入 Brief 准备（仍需准入检查）",
  not_now: "暂不推进",
};

export const EVIDENCE_INSUFFICIENT_MARKER = "证据不足";
