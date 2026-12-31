// 2026-12-31 M4 (ADR-0006 §4): shared constants for build applications and projects.

export const BUILD_APPLICATION_STATUSES = [
  "pending",
  "accepted",
  "rejected",
] as const;
export type BuildApplicationStatus =
  (typeof BUILD_APPLICATION_STATUSES)[number];

export const BUILD_APPLICATION_STATUS_LABELS: Record<
  BuildApplicationStatus,
  string
> = {
  pending: "待处理",
  accepted: "已接受",
  rejected: "已拒绝",
};

export const BUILD_PROJECT_STATUSES = [
  "in_progress",
  "submitted",
  "accepted",
] as const;
export type BuildProjectStatus = (typeof BUILD_PROJECT_STATUSES)[number];

export const BUILD_PROJECT_STATUS_LABELS: Record<BuildProjectStatus, string> = {
  in_progress: "进行中",
  submitted: "已交付待审核",
  accepted: "已验收",
};

// 2026-12-31 M5 (ADR-0007 §3): delivery states and limits.
export const DELIVERY_STATUSES = [
  "submitted",
  "accepted",
  "changes_requested",
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  submitted: "待审核",
  accepted: "已接受",
  changes_requested: "要求修改",
};

export const DELIVERY_REVIEW_DECISIONS = ["accept", "request_changes"] as const;
export type DeliveryReviewDecision = (typeof DELIVERY_REVIEW_DECISIONS)[number];

export const DELIVERY_LIMITS = {
  urlMax: 500,
  summaryMin: 20,
  summaryMax: 5000,
  knownLimitationsMin: 2,
  knownLimitationsMax: 3000,
  runInstructionsMin: 2,
  runInstructionsMax: 5000,
  acceptanceResultMax: 30,
  acceptanceNoteMax: 1000,
  reviewNoteMax: 3000,
  requestChangesNoteMin: 10,
  updateBodyMin: 5,
  updateBodyMax: 5000,
  updateStatusLabelMax: 80,
} as const;

/** 2026-12-31 M5 (ADR-0007 §3.4): project statuses after which the builder may still post updates. */
export const BUILD_UPDATE_ALLOWED_PROJECT_STATUSES = [
  "in_progress",
  "submitted",
] as const;

/** 2026-12-31 M5: project statuses whose latest delivery counts as the current deliverable. */
export const CURRENT_DELIVERY_STATUSES = ["submitted", "accepted"] as const;

export const BUILD_LIMITS = {
  proposalMin: 30,
  proposalMax: 5000,
  estimatedDurationMax: 120,
  portfolioMaxCount: 5,
  portfolioUrlMax: 500,
  decisionReasonMin: 2,
  decisionReasonMax: 2000,
} as const;

/** Wish statuses in which a published opportunity accepts applications. */
export const OPPORTUNITY_OPEN_WISH_STATUSES = [
  "build_ready",
  "building",
] as const;

/** Wish statuses from which an accepted application atomically moves the Wish to building. */
export const WISH_STATUSES_THAT_TRANSITION_ON_ACCEPT = ["build_ready"] as const;
