import type { Prisma } from "@/lib/generated/prisma/client";
import {
  EVIDENCE_CONSENT_SCOPES,
  EVIDENCE_TYPES,
  EVIDENCE_VERIFICATION_STATUSES,
  type EvidenceConsentScope,
  type EvidenceType,
  type EvidenceVerificationStatus,
} from "./constants";

// 2026-12-31 M3 (ADR-0005 §2.2): 13-field explicit Evidence DTO (never includes submitter email/name).

export interface EvidenceDto {
  id: string;
  wishId: string;
  actorUserId: string;
  evidenceType: EvidenceType;
  summary: string;
  sourceLabel: string;
  payload: Record<string, unknown>;
  consentScope: EvidenceConsentScope;
  verificationStatus: EvidenceVerificationStatus;
  verifiedBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  // 2026-12-31 M3: 仅用于客户端渲染，服务端查询时会被填充。
  canVerify?: boolean;
}

type EvidenceRow = Prisma.EvidenceGetPayload<Record<string, never>>;

function assertInSet<T extends string>(
  value: string,
  allowed: readonly T[],
  label: string,
): T {
  if ((allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw new Error(`Invalid ${label} stored in the database.`);
}

export function toEvidenceDto(row: EvidenceRow): EvidenceDto {
  const payload =
    row.payload &&
    typeof row.payload === "object" &&
    !Array.isArray(row.payload)
      ? { ...(row.payload as Record<string, unknown>) }
      : {};
  return {
    id: row.id,
    wishId: row.wishId,
    actorUserId: row.actorUserId,
    evidenceType: assertInSet(row.evidenceType, EVIDENCE_TYPES, "evidenceType"),
    summary: row.summary,
    sourceLabel: row.sourceLabel,
    payload,
    consentScope: assertInSet(
      row.consentScope,
      EVIDENCE_CONSENT_SCOPES,
      "consentScope",
    ),
    verificationStatus: assertInSet(
      row.verificationStatus,
      EVIDENCE_VERIFICATION_STATUSES,
      "verificationStatus",
    ),
    verifiedBy: row.verifiedBy,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
