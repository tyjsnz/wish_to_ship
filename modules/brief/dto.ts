import type { PublicEvidenceSummary } from "@/modules/wish/dto";

// 2026-12-31 M4 (ADR-0006): explicit allowlist DTOs for Brief and public opportunities.

export interface AcceptanceCriterionDto {
  given: string;
  when: string;
  then: string;
}

export interface ReferenceLinkDto {
  label: string;
  url: string | null;
}

export interface BriefContentDto {
  problemContext: string;
  targetUsers: string;
  goals: string;
  mvpScope: string[];
  nonGoals: string[];
  userScenarios: string[];
  functionalRequirements: string[];
  acceptanceCriteria: AcceptanceCriterionDto[];
  risks: string[];
  referenceLinks: ReferenceLinkDto[];
  openQuestions: string[];
}

export interface BriefVersionSummary {
  version: number;
  createdAt: string;
  isCurrent: boolean;
  confirmed: boolean;
}

export interface BriefDto {
  id: string;
  wishId: string;
  title: string;
  status: string;
  visibility: string;
  currentVersion: number;
  confirmedVersion: number | null;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
  content: BriefContentDto;
  versions: BriefVersionSummary[];
}

export interface BriefVersionDto extends BriefContentDto {
  id: string;
  briefId: string;
  version: number;
  evidenceSummary: PublicEvidenceSummary;
  createdAt: string;
}

export interface PublicOpportunitySummary {
  briefId: string;
  wishPublicRef: string;
  wishSlug: string;
  title: string;
  summary: string;
  categoryKey: string | null;
  categoryLabel: string | null;
  tags: string[];
  version: number;
  publishedAt: string;
}

export interface PublicOpportunityDetail {
  briefId: string;
  wishPublicRef: string;
  wishSlug: string;
  title: string;
  problemContext: string;
  targetUsers: string;
  goals: string;
  mvpScope: string[];
  nonGoals: string[];
  userScenarios: string[];
  functionalRequirements: string[];
  acceptanceCriteria: AcceptanceCriterionDto[];
  risks: string[];
  referenceLinks: ReferenceLinkDto[];
  openQuestions: string[];
  version: number;
  evidenceSummary: PublicEvidenceSummary;
  publishedAt: string;
}

/** Safe conversion helpers for JSONB columns (never spread raw rows into DTOs). */
export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export function asAcceptanceCriteria(value: unknown): AcceptanceCriterionDto[] {
  if (!Array.isArray(value)) return [];
  const result: AcceptanceCriterionDto[] = [];
  for (const item of value) {
    if (item && typeof item === "object") {
      const record = item as Record<string, unknown>;
      if (
        typeof record.given === "string" &&
        typeof record.when === "string" &&
        typeof record.then === "string"
      ) {
        result.push({
          given: record.given,
          when: record.when,
          then: record.then,
        });
      }
    }
  }
  return result;
}

export function asReferenceLinks(value: unknown): ReferenceLinkDto[] {
  if (!Array.isArray(value)) return [];
  const result: ReferenceLinkDto[] = [];
  for (const item of value) {
    if (item && typeof item === "object") {
      const record = item as Record<string, unknown>;
      if (typeof record.label === "string") {
        result.push({
          label: record.label,
          url: typeof record.url === "string" ? record.url : null,
        });
      }
    }
  }
  return result;
}

export function asEvidenceSummary(value: unknown): PublicEvidenceSummary {
  const record =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const count = (key: string): number => {
    const raw = record[key];
    return typeof raw === "number" && Number.isFinite(raw) && raw >= 0
      ? Math.trunc(raw)
      : 0;
  };
  return {
    totalEvidenceCount: count("totalEvidenceCount"),
    verifiedEvidenceCount: count("verifiedEvidenceCount"),
    independentParticipantCount: count("independentParticipantCount"),
    sampleOfferCount: count("sampleOfferCount"),
    interviewOptInCount: count("interviewOptInCount"),
    trialOptInCount: count("trialOptInCount"),
    paymentIntentCount: count("paymentIntentCount"),
    workflowDataCount: count("workflowDataCount"),
  };
}
