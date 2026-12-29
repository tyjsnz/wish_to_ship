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
}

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

/** Explicit public summary allowlist (11 fields). */
export function toPublicWishSummary(
  row: PublicSummarySource,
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
  };
}

/** Explicit public detail allowlist (17 fields); never includes private identity/workspace keys. */
export function toPublicWishDetail(row: PublicWishSource): PublicWishDetail {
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
