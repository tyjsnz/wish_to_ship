// 2026-12-31 M4 (ADR-0006): shared Brief constants (safe for server, client and tests).

export const BRIEF_STATUSES = ["draft", "published", "archived"] as const;
export type BriefStatus = (typeof BRIEF_STATUSES)[number];

export const BRIEF_STATUS_LABELS: Record<BriefStatus, string> = {
  draft: "草稿",
  published: "已发布",
  archived: "已归档",
};

export const BRIEF_VISIBILITIES = ["private", "public"] as const;
export type BriefVisibility = (typeof BRIEF_VISIBILITIES)[number];

export const BRIEF_VISIBILITY_LABELS: Record<BriefVisibility, string> = {
  private: "仅需求管理者可见",
  public: "公开（出现在建造机会）",
};

export const BRIEF_LIMITS = {
  titleMin: 2,
  titleMax: 140,
  problemContextMin: 20,
  problemContextMax: 4000,
  targetUsersMin: 5,
  targetUsersMax: 2000,
  goalsMin: 5,
  goalsMax: 2000,
  listMax: 20,
  functionalListMax: 30,
  scopeItemMin: 2,
  scopeItemMax: 300,
  scenarioItemMin: 5,
  scenarioItemMax: 500,
  criteriaItemMin: 2,
  criteriaItemMax: 500,
  riskItemMin: 2,
  riskItemMax: 500,
  referenceLabelMax: 120,
  referenceUrlMax: 500,
  openQuestionMax: 500,
  maxVersions: 50,
} as const;

/** Human labels used by completeness errors and UI hints (key = BriefContent field). */
export const BRIEF_FIELD_LABELS = {
  title: "Brief 标题",
  problemContext: "问题与背景",
  targetUsers: "目标用户",
  goals: "目标与成功定义",
  mvpScope: "MVP 范围",
  nonGoals: "非目标",
  userScenarios: "用户场景",
  functionalRequirements: "功能需求",
  acceptanceCriteria: "Given/When/Then 验收标准",
  risks: "风险与开放问题",
} as const;

export const BRIEF_GENERATED_BY_VALUES = ["human", "template"] as const;
