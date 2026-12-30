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

export const BUILD_PROJECT_STATUSES = ["in_progress"] as const;
export type BuildProjectStatus = (typeof BUILD_PROJECT_STATUSES)[number];

export const BUILD_PROJECT_STATUS_LABELS: Record<BuildProjectStatus, string> = {
  in_progress: "进行中",
};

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
