import {
  OCCURRENCE_FREQUENCIES,
  WISH_LIMITS,
  WISH_STATUSES,
  WISH_VISIBILITIES,
  type OccurrenceFrequency,
  type WishStatus,
  type WishVisibility,
} from "./constants";

// 2026-12-30 M2 (C-07/C-12): 显式逐字段构造 DTO，绝不展开原始数据库行。

// 2026-12-31 M3 (ADR-0005 §3): public aggregate evidence counts only — never body/source/URLs/actor IDs.
export interface PublicEvidenceSummary {
  totalEvidenceCount: number;
  verifiedEvidenceCount: number;
  independentParticipantCount: number;
  sampleOfferCount: number;
  interviewOptInCount: number;
  trialOptInCount: number;
  paymentIntentCount: number;
  workflowDataCount: number;
}

export function emptyPublicEvidenceSummary(): PublicEvidenceSummary {
  return {
    totalEvidenceCount: 0,
    verifiedEvidenceCount: 0,
    independentParticipantCount: 0,
    sampleOfferCount: 0,
    interviewOptInCount: 0,
    trialOptInCount: 0,
    paymentIntentCount: 0,
    workflowDataCount: 0,
  };
}

export interface PublicWishSummary {
  publicRef: string;
  slug: string;
  title: string;
  summary: string;
  status: WishStatus;
  categoryKey: string | null;
  categoryLabel: string | null;
  tags: string[];
  occurrenceFrequency: OccurrenceFrequency;
  createdAt: string;
  updatedAt: string;
  evidenceSummary: PublicEvidenceSummary;
}

export interface PublicWishDetail {
  publicRef: string;
  slug: string;
  title: string;
  summary: string;
  status: WishStatus;
  categoryKey: string | null;
  categoryLabel: string | null;
  tags: string[];
  occurrenceFrequency: OccurrenceFrequency;
  createdAt: string;
  updatedAt: string;
  problemStatement: string;
  targetUser: string;
  usageScenario: string;
  currentSolution: string;
  expectedOutcome: string | null;
  impactDescription: string | null;
  evidenceSummary: PublicEvidenceSummary;
}

/** Explicit 20-field moderator queue item (public fields + id + archivedAt); never ownerUserId/email. */
export type ModerationWishItem = PublicWishDetail & {
  id: string;
  archivedAt: string | null;
};

export interface WishPermissions {
  canEdit: boolean;
  canChangeVisibility: boolean;
  canArchive: boolean;
}

export interface WishPrivateDetail {
  id: string;
  publicRef: string;
  slug: string;
  title: string;
  summary: string;
  status: WishStatus;
  categoryKey: string | null;
  categoryLabel: string | null;
  tags: string[];
  occurrenceFrequency: OccurrenceFrequency;
  createdAt: string;
  updatedAt: string;
  problemStatement: string;
  targetUser: string;
  usageScenario: string;
  currentSolution: string;
  expectedOutcome: string | null;
  impactDescription: string | null;
  visibility: WishVisibility;
  ownerUserId: string;
  workspaceId: string | null;
  workspaceSlug: string | null;
  workspaceName: string | null;
  publicConsentAt: string | null;
  archivedAt: string | null;
  permissions: WishPermissions;
}

export interface WishCategoryDto {
  key: string;
  label: string;
  sortOrder: number;
}

export interface WishStatusHistoryItem {
  id: string;
  fromStatus: WishStatus | null;
  toStatus: WishStatus;
  reason: string | null;
  exceptionApproved: boolean;
  createdAt: string;
}

export interface PublicSummarySource {
  publicRef: string;
  slug: string;
  title: string;
  problemStatement: string;
  status: string;
  categoryKey: string | null;
  categoryLabel: string | null;
  tags: string[];
  occurrenceFrequency: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicWishSource extends PublicSummarySource {
  targetUser: string;
  usageScenario: string;
  currentSolution: string;
  expectedOutcome: string | null;
  impactDescription: string | null;
}

export interface PrivateWishSource extends PublicWishSource {
  id: string;
  visibility: string;
  ownerUserId: string;
  workspaceId: string | null;
  workspaceSlug: string | null;
  workspaceName: string | null;
  publicConsentAt: Date | null;
  archivedAt: Date | null;
}

export function parseWishStatus(value: string): WishStatus {
  if ((WISH_STATUSES as readonly string[]).includes(value)) {
    return value as WishStatus;
  }
  throw new Error("Invalid wish status stored in the database.");
}

export function parseOccurrenceFrequency(value: string): OccurrenceFrequency {
  if ((OCCURRENCE_FREQUENCIES as readonly string[]).includes(value)) {
    return value as OccurrenceFrequency;
  }
  throw new Error("Invalid occurrence frequency stored in the database.");
}

export function parseWishVisibility(value: string): WishVisibility {
  if ((WISH_VISIBILITIES as readonly string[]).includes(value)) {
    return value as WishVisibility;
  }
  throw new Error("Invalid wish visibility stored in the database.");
}

export function buildWishSummary(
  problemStatement: string,
  maxLength: number = WISH_LIMITS.summaryMaxLength,
): string {
  const compact = problemStatement.replace(/\s+/g, " ").trim();
  const chars = Array.from(compact);
  if (chars.length <= maxLength) {
    return compact;
  }
  return `${chars.slice(0, maxLength).join("")}…`;
}

/** Explicit public summary allowlist (12 fields including evidenceSummary). */
export function toPublicWishSummary(
  row: PublicSummarySource,
  evidenceSummary: PublicEvidenceSummary = emptyPublicEvidenceSummary(),
): PublicWishSummary {
  return {
    publicRef: row.publicRef,
    slug: row.slug,
    title: row.title,
    summary: buildWishSummary(row.problemStatement),
    status: parseWishStatus(row.status),
    categoryKey: row.categoryKey,
    categoryLabel: row.categoryKey ? row.categoryLabel : null,
    tags: [...row.tags],
    occurrenceFrequency: parseOccurrenceFrequency(row.occurrenceFrequency),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    evidenceSummary: { ...evidenceSummary },
  };
}

/** Explicit public detail allowlist (18 fields including evidenceSummary); never includes private identity/workspace keys. */
export function toPublicWishDetail(
  row: PublicWishSource,
  evidenceSummary: PublicEvidenceSummary = emptyPublicEvidenceSummary(),
): PublicWishDetail {
  return {
    publicRef: row.publicRef,
    slug: row.slug,
    title: row.title,
    summary: buildWishSummary(row.problemStatement),
    status: parseWishStatus(row.status),
    categoryKey: row.categoryKey,
    categoryLabel: row.categoryKey ? row.categoryLabel : null,
    tags: [...row.tags],
    occurrenceFrequency: parseOccurrenceFrequency(row.occurrenceFrequency),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    problemStatement: row.problemStatement,
    targetUser: row.targetUser,
    usageScenario: row.usageScenario,
    currentSolution: row.currentSolution,
    expectedOutcome: row.expectedOutcome,
    impactDescription: row.impactDescription,
    evidenceSummary: { ...evidenceSummary },
  };
}

/** 2026-12-31 M3: explicit 20-field public-only moderation DTO. Never leaks ownerUserId or workspace private fields. */
export function toModerationWishItem(
  row: PublicWishSource & { id: string; archivedAt: Date | null },
  evidenceSummary: PublicEvidenceSummary = emptyPublicEvidenceSummary(),
): ModerationWishItem {
  const detail = toPublicWishDetail(row, evidenceSummary);
  return {
    id: row.id,
    publicRef: detail.publicRef,
    slug: detail.slug,
    title: detail.title,
    summary: detail.summary,
    status: detail.status,
    categoryKey: detail.categoryKey,
    categoryLabel: detail.categoryLabel,
    tags: detail.tags,
    occurrenceFrequency: detail.occurrenceFrequency,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    problemStatement: detail.problemStatement,
    targetUser: detail.targetUser,
    usageScenario: detail.usageScenario,
    currentSolution: detail.currentSolution,
    expectedOutcome: detail.expectedOutcome,
    impactDescription: detail.impactDescription,
    evidenceSummary: detail.evidenceSummary,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
  };
}

/** Private/authorized detail DTO. Caller must have already authorized access. */
export function toWishPrivateDetail(
  row: PrivateWishSource,
  permissions: WishPermissions,
): WishPrivateDetail {
  return {
    id: row.id,
    publicRef: row.publicRef,
    slug: row.slug,
    title: row.title,
    summary: buildWishSummary(row.problemStatement),
    status: parseWishStatus(row.status),
    categoryKey: row.categoryKey,
    categoryLabel: row.categoryKey ? row.categoryLabel : null,
    tags: [...row.tags],
    occurrenceFrequency: parseOccurrenceFrequency(row.occurrenceFrequency),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    problemStatement: row.problemStatement,
    targetUser: row.targetUser,
    usageScenario: row.usageScenario,
    currentSolution: row.currentSolution,
    expectedOutcome: row.expectedOutcome,
    impactDescription: row.impactDescription,
    visibility: parseWishVisibility(row.visibility),
    ownerUserId: row.ownerUserId,
    workspaceId: row.workspaceId,
    workspaceSlug: row.workspaceSlug,
    workspaceName: row.workspaceName,
    publicConsentAt: row.publicConsentAt
      ? row.publicConsentAt.toISOString()
      : null,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    permissions: { ...permissions },
  };
}
