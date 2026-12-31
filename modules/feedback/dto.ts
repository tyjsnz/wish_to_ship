import type { ContinuedUseIntent, TesterBasis } from "./constants";
import type { DeliveryDto } from "@/modules/build/dto";

// 2026-12-31 M5 (ADR-0007 §2/§4): explicit allowlist DTOs for testers, feedback and shipped cases.

export interface WishTesterDto {
  id: string;
  userId: string;
  displayName: string;
  status: "active" | "revoked";
  note: string | null;
  grantedAt: string;
  revokedAt: string | null;
}

export interface TesterCandidateDto {
  userId: string;
  displayName: string;
}

export interface TesterPanelView {
  owner: { userId: string; displayName: string };
  testers: WishTesterDto[];
  candidates: TesterCandidateDto[];
}

export interface AdoptionFeedbackDto {
  id: string;
  deliveryId: string;
  wishId: string;
  submittedByDisplayName: string;
  testerBasis: TesterBasis;
  triedProduct: boolean;
  solvedCoreProblem: boolean;
  continuedUseIntent: ContinuedUseIntent;
  feedback: string;
  createdAt: string;
  withdrawnAt: string | null;
  withdrawalReason: string | null;
}

export function toFeedbackDto(row: {
  id: string;
  deliveryId: string;
  wishId: string;
  submittedBy: string;
  testerBasis: string;
  triedProduct: boolean;
  solvedCoreProblem: boolean;
  continuedUseIntent: string;
  feedback: string;
  createdAt: Date;
  withdrawnAt: Date | null;
  withdrawalReason: string | null;
  submitter?: { displayName: string } | null;
  submitterDisplayName?: string;
}): AdoptionFeedbackDto {
  return {
    id: row.id,
    deliveryId: row.deliveryId,
    wishId: row.wishId,
    submittedByDisplayName:
      row.submitter?.displayName ?? row.submitterDisplayName ?? "（未知用户）",
    testerBasis: row.testerBasis as TesterBasis,
    triedProduct: row.triedProduct,
    solvedCoreProblem: row.solvedCoreProblem,
    continuedUseIntent: row.continuedUseIntent as ContinuedUseIntent,
    feedback: row.feedback,
    createdAt: row.createdAt.toISOString(),
    withdrawnAt: row.withdrawnAt ? row.withdrawnAt.toISOString() : null,
    withdrawalReason: row.withdrawalReason,
  };
}

export interface ShippedCaseSummary {
  wishPublicRef: string;
  wishSlug: string;
  title: string;
  summary: string;
  categoryKey: string | null;
  categoryLabel: string | null;
  tags: string[];
  adoptedAt: string;
}

export interface ShippedDeliveryDto {
  demoUrl: string | null;
  releaseUrl: string | null;
  sourceUrl: string | null;
  documentationUrl: string | null;
  summary: string;
  knownLimitations: string;
  reviewedAt: string | null;
}

export interface ShippedCaseDetail extends ShippedCaseSummary {
  builderDisplayName: string;
  delivery: ShippedDeliveryDto;
  positiveTesterCount: number;
  trialTesterCount: number;
}

/** Page view for /feedback/[deliveryId]; never exposes emails or unrelated feedback. */
export interface DeliveryFeedbackView {
  delivery: DeliveryDto;
  project: {
    id: string;
    title: string;
    status: string;
    builderDisplayName: string;
    wishSlug: string;
  };
  wish: {
    id: string;
    title: string;
    slug: string;
    publicRef: string;
    status: string;
  };
  viewer: {
    isManager: boolean;
    isOwner: boolean;
    isAuthorizedTester: boolean;
    isBuilder: boolean;
    canSubmitFeedback: boolean;
    myActiveFeedback: AdoptionFeedbackDto | null;
  };
  feedback: AdoptionFeedbackDto[];
}
