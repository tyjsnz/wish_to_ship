import { Prisma } from "@/lib/generated/prisma/client";
import { PUBLIC_WISH_STATUSES } from "@/modules/wish/constants";
import {
  emptyPublicEvidenceSummary,
  type PublicEvidenceSummary,
} from "@/modules/wish/dto";
import type { WishDbClient } from "@/modules/wish/application/access";

// 2026-12-31 M3 (ADR-0005 §3): single GROUP BY query for public evidence aggregate counts.

interface SummaryAggregateRow {
  wishId: string;
  totalEvidenceCount: number;
  verifiedEvidenceCount: number;
  independentParticipantCount: number;
  sampleOfferCount: number;
  interviewOptInCount: number;
  trialOptInCount: number;
  paymentIntentCount: number;
  workflowDataCount: number;
}

const PUBLIC_STATUS_LIST = [...PUBLIC_WISH_STATUSES];

export async function getPublicEvidenceSummariesMap(
  db: WishDbClient,
  wishIds: readonly string[],
): Promise<Map<string, PublicEvidenceSummary>> {
  const result = new Map<string, PublicEvidenceSummary>();
  const uniqueIds = [...new Set(wishIds)];
  if (uniqueIds.length === 0) {
    return result;
  }

  // Parent Wish must pass the public gate as well; counts never include private/workspace/rejected rows.
  const rows = await db.$queryRaw<SummaryAggregateRow[]>(Prisma.sql`
    SELECT
      e."wish_id" AS "wishId",
      COUNT(*)::int AS "totalEvidenceCount",
      COUNT(*) FILTER (WHERE e."verification_status" = 'verified')::int AS "verifiedEvidenceCount",
      COUNT(DISTINCT e."actor_user_id")::int AS "independentParticipantCount",
      COUNT(*) FILTER (WHERE e."evidence_type" = 'sample_offer')::int AS "sampleOfferCount",
      COUNT(*) FILTER (WHERE e."evidence_type" = 'interview_opt_in')::int AS "interviewOptInCount",
      COUNT(*) FILTER (WHERE e."evidence_type" = 'trial_opt_in')::int AS "trialOptInCount",
      COUNT(*) FILTER (WHERE e."evidence_type" = 'payment_intent')::int AS "paymentIntentCount",
      COUNT(*) FILTER (WHERE e."evidence_type" = 'workflow_data')::int AS "workflowDataCount"
    FROM "evidence" e
    INNER JOIN "wishes" pw ON pw."id" = e."wish_id"
    WHERE e."consent_scope" = 'public'
      AND e."verification_status" <> 'rejected'
      AND pw."visibility" = 'public'
      AND pw."archived_at" IS NULL
      AND pw."status" IN (${Prisma.join(PUBLIC_STATUS_LIST)})
      AND e."wish_id" IN (${Prisma.join(uniqueIds)})
    GROUP BY e."wish_id"
  `);

  for (const row of rows) {
    result.set(row.wishId, {
      totalEvidenceCount: Number(row.totalEvidenceCount),
      verifiedEvidenceCount: Number(row.verifiedEvidenceCount),
      independentParticipantCount: Number(row.independentParticipantCount),
      sampleOfferCount: Number(row.sampleOfferCount),
      interviewOptInCount: Number(row.interviewOptInCount),
      trialOptInCount: Number(row.trialOptInCount),
      paymentIntentCount: Number(row.paymentIntentCount),
      workflowDataCount: Number(row.workflowDataCount),
    });
  }
  return result;
}

export async function getPublicEvidenceSummary(
  db: WishDbClient,
  wishId: string,
): Promise<PublicEvidenceSummary> {
  const map = await getPublicEvidenceSummariesMap(db, [wishId]);
  return map.get(wishId) ?? emptyPublicEvidenceSummary();
}
