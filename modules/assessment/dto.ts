import type { Prisma } from "@/lib/generated/prisma/client";
import {
  ASSESSMENT_RATINGS,
  ASSESSMENT_RECOMMENDATIONS,
  type AssessmentRating,
  type AssessmentRecommendation,
} from "./constants";

// 2026-12-31 M3 (ADR-0005 §5.7): 13-field explicit Assessment DTO (never a synthetic total score).

export interface AssessmentDimensionDto {
  rating: AssessmentRating;
  rationale: string;
  evidenceRefs: string[];
}

export interface AssessmentDto {
  id: string;
  wishId: string;
  version: number;
  problemStrength: AssessmentDimensionDto;
  evidenceQuality: AssessmentDimensionDto;
  solutionGap: AssessmentDimensionDto;
  mvpFeasibility: AssessmentDimensionDto;
  sustainability: AssessmentDimensionDto;
  paymentIntentNote: string | null;
  recommendation: AssessmentRecommendation;
  overallRationale: string;
  assessedBy: string;
  createdAt: string;
}

type AssessmentRow = Prisma.OpportunityAssessmentGetPayload<
  Record<string, never>
>;

function toDimensionDto(value: Prisma.JsonValue): AssessmentDimensionDto {
  const raw: Record<string, unknown> =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const rating =
    typeof raw.rating === "string" &&
    (ASSESSMENT_RATINGS as readonly string[]).includes(raw.rating)
      ? (raw.rating as AssessmentRating)
      : "unknown";
  return {
    rating,
    rationale: typeof raw.rationale === "string" ? raw.rationale : "",
    evidenceRefs: Array.isArray(raw.evidenceRefs)
      ? raw.evidenceRefs.filter(
          (item): item is string => typeof item === "string",
        )
      : [],
  };
}

export function toAssessmentDto(row: AssessmentRow): AssessmentDto {
  const recommendation = (
    ASSESSMENT_RECOMMENDATIONS as readonly string[]
  ).includes(row.recommendation)
    ? (row.recommendation as AssessmentRecommendation)
    : "continue_validation";
  return {
    id: row.id,
    wishId: row.wishId,
    version: row.version,
    problemStrength: toDimensionDto(row.problemStrength),
    evidenceQuality: toDimensionDto(row.evidenceQuality),
    solutionGap: toDimensionDto(row.solutionGap),
    mvpFeasibility: toDimensionDto(row.mvpFeasibility),
    sustainability: toDimensionDto(row.sustainability),
    paymentIntentNote: row.paymentIntentNote,
    recommendation,
    overallRationale: row.overallRationale,
    assessedBy: row.assessedBy,
    createdAt: row.createdAt.toISOString(),
  };
}
