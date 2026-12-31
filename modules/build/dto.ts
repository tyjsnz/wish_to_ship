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

// 2026-12-31 M5 (ADR-0007 §3): explicit allowlist DTOs for updates and deliveries.

export interface BuildUpdateDto {
  id: string;
  projectId: string;
  authorDisplayName: string;
  statusLabel: string | null;
  body: string;
  createdAt: string;
}

export interface AcceptanceResultDto {
  criterionIndex: number;
  given: string;
  when: string;
  then: string;
  passed: boolean;
  note: string | null;
}

export interface DeliveryDto {
  id: string;
  projectId: string;
  briefVersion: number;
  demoUrl: string | null;
  releaseUrl: string | null;
  sourceUrl: string | null;
  documentationUrl: string | null;
  summary: string;
  knownLimitations: string;
  runInstructions: string;
  acceptanceResults: AcceptanceResultDto[];
  status: string;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export function asAcceptanceResults(value: unknown): AcceptanceResultDto[] {
  if (!Array.isArray(value)) return [];
  const items: AcceptanceResultDto[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    if (
      typeof record.criterionIndex !== "number" ||
      typeof record.given !== "string" ||
      typeof record.when !== "string" ||
      typeof record.then !== "string" ||
      typeof record.passed !== "boolean"
    ) {
      continue;
    }
    items.push({
      criterionIndex: record.criterionIndex,
      given: record.given,
      when: record.when,
      then: record.then,
      passed: record.passed,
      note: typeof record.note === "string" ? record.note : null,
    });
  }
  return items;
}
