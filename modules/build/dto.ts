// 2026-12-31 M4 (ADR-0006 §4): explicit allowlist DTOs for applications and projects.

export interface BuildApplicationDto {
  id: string;
  briefId: string;
  proposal: string;
  estimatedDuration: string | null;
  portfolioUrls: string[];
  status: string;
  decisionReason: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  applicantDisplayName: string;
  projectId: string | null;
}

export interface BuildProjectDto {
  id: string;
  briefId: string;
  applicationId: string | null;
  title: string;
  status: string;
  builderUserId: string;
  builderDisplayName: string;
  wishPublicRef: string;
  wishSlug: string;
  createdAt: string;
  updatedAt: string;
}

export interface BuildProjectStatusHistoryItem {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  createdAt: string;
}

/** Page-only view for /builds (not a public API DTO): adds the opportunity reference. */
export interface MyApplicationView extends BuildApplicationDto {
  briefTitle: string;
  wishPublicRef: string;
  wishSlug: string;
}

export function asPortfolioUrls(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}
