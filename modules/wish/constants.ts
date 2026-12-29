// 2026-12-30 新增：M2 共享 Wish 常量（纯数据，可同时供服务端、客户端组件与 seed 引用）

export const OCCURRENCE_FREQUENCIES = [
  "once",
  "daily",
  "weekly",
  "monthly",
  "unknown",
] as const;
export type OccurrenceFrequency = (typeof OCCURRENCE_FREQUENCIES)[number];

export const OCCURRENCE_FREQUENCY_LABELS: Record<OccurrenceFrequency, string> =
  {
    once: "一次性 / 偶发",
    daily: "每天",
    weekly: "每周",
    monthly: "每月",
    unknown: "不确定",
  };

export const WISH_VISIBILITIES = ["public", "private"] as const;
export type WishVisibility = (typeof WISH_VISIBILITIES)[number];

export const WISH_VISIBILITY_LABELS: Record<WishVisibility, string> = {
  public: "公开",
  private: "私有",
};

export const WISH_STATUSES = [
  "draft",
  "submitted",
  "triage",
  "needs_info",
  "validating",
  "validated",
  "brief_draft",
  "build_ready",
  "building",
  "shipped",
  "adopted",
  "not_now",
  "archived",
] as const;
export type WishStatus = (typeof WISH_STATUSES)[number];

export const WISH_STATUS_LABELS: Record<WishStatus, string> = {
  draft: "草稿",
  submitted: "已提交",
  triage: "分诊中",
  needs_info: "待补充信息",
  validating: "验证中",
  validated: "已验证",
  brief_draft: "Brief 起草中",
  build_ready: "待建造",
  building: "建造中",
  shipped: "已交付",
  adopted: "已采用",
  not_now: "暂不推进",
  archived: "已归档",
};

// Public discovery never lists draft or archived wishes.
export const PUBLIC_WISH_STATUSES = [
  "submitted",
  "triage",
  "needs_info",
  "validating",
  "validated",
  "brief_draft",
  "build_ready",
  "building",
  "shipped",
  "adopted",
  "not_now",
] as const;
export type PublicWishStatus = (typeof PUBLIC_WISH_STATUSES)[number];

export const PUBLIC_WISH_SORTS = [
  "newest",
  "oldest",
  "recently_updated",
] as const;
export type PublicWishSort = (typeof PUBLIC_WISH_SORTS)[number];

export const PUBLIC_WISH_SORT_LABELS: Record<PublicWishSort, string> = {
  newest: "最新发布",
  oldest: "最早发布",
  recently_updated: "最近更新",
};

export interface WishCategoryDefinition {
  key: string;
  label: string;
  sortOrder: number;
}

// 2026-12-30 C-13：软件问题参考分类字典（仅分类元数据，不含任何演示业务数据）。
export const WISH_CATEGORY_CATALOG: readonly WishCategoryDefinition[] = [
  { key: "automation", label: "自动化", sortOrder: 10 },
  { key: "file_processing", label: "文件处理", sortOrder: 20 },
  { key: "data_sync", label: "数据同步", sortOrder: 30 },
  { key: "dev_tools", label: "开发者工具", sortOrder: 40 },
  { key: "team_collaboration", label: "团队协作", sortOrder: 50 },
  { key: "internal_tools", label: "内部工具", sortOrder: 60 },
  { key: "customer_support", label: "客户支持", sortOrder: 70 },
  { key: "reporting_analytics", label: "报表与分析", sortOrder: 80 },
  { key: "integration_plugin", label: "集成与插件", sortOrder: 90 },
  { key: "other", label: "其他", sortOrder: 100 },
] as const;

export const WISH_CATEGORY_KEY_PATTERN = "^[a-z][a-z0-9_]{1,40}$";
export const WORKSPACE_SLUG_PATTERN = "^[a-z0-9][a-z0-9-]{1,48}$";

export const WISH_LIMITS = {
  titleMin: 5,
  titleMax: 140,
  problemMin: 20,
  problemMax: 10_000,
  targetUserMin: 2,
  targetUserMax: 300,
  usageScenarioMin: 5,
  usageScenarioMax: 2_000,
  currentSolutionMin: 2,
  currentSolutionMax: 2_000,
  optionalTextMax: 2_000,
  tagMaxLength: 32,
  tagMaxCount: 10,
  queryMaxLength: 120,
  queryMaxTokens: 8,
  archiveReasonMax: 500,
  summaryMaxLength: 160,
  defaultPage: 1,
  defaultLimit: 20,
  maxLimit: 50,
  idempotencyKeyMaxLength: 128,
} as const;

export const WISH_CREATE_RATE_LIMIT_PER_HOUR = 20;
export const WISH_CREATE_RATE_WINDOW_MS = 60 * 60 * 1000;
export const WISH_IDEMPOTENCY_SCOPE = "wish.create";
