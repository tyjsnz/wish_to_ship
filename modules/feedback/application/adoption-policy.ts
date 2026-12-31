import { Prisma } from "@/lib/generated/prisma/client";
import type { WishDbClient } from "@/modules/wish/application/access";
import {
  ADOPTION_POLICY_VERSION,
  ADOPTION_REQUIREMENT_CODES,
  type AdoptionRequirementCode,
} from "../constants";

// 2026-12-31 M5 (ADR-0007 §2.5): AdoptionPolicy m5-v1. A positive feedback only counts while it is
// active, submitted by the owner or an authorized tester (snapshot basis), attached to the latest
// delivery of one of the Wish's projects, and that delivery is currently submitted or accepted.

export interface CurrentFeedbackRow {
  feedbackId: string;
  deliveryId: string;
  submittedBy: string;
  triedProduct: boolean;
  solvedCoreProblem: boolean;
  testerBasis: string;
  createdAt: Date;
}

export interface AdoptionEvaluation {
  policyVersion: string;
  ready: boolean;
  missingRequirements: AdoptionRequirementCode[];
  positiveFeedbackIds: string[];
  positiveTesterCount: number;
}

/** All active feedback on the latest current delivery of each project of the Wish. */
export async function listCurrentFeedbackForWish(
  db: WishDbClient,
  wishId: string,
): Promise<CurrentFeedbackRow[]> {
  return db.$queryRaw<CurrentFeedbackRow[]>(Prisma.sql`
    SELECT
      f."id" AS "feedbackId",
      f."delivery_id" AS "deliveryId",
      f."submitted_by" AS "submittedBy",
      f."tried_product" AS "triedProduct",
      f."solved_core_problem" AS "solvedCoreProblem",
      f."tester_basis" AS "testerBasis",
      f."created_at" AS "createdAt"
    FROM "adoption_feedback" f
    INNER JOIN "deliveries" d ON d."id" = f."delivery_id"
    INNER JOIN "build_projects" p ON p."id" = d."build_project_id"
    INNER JOIN "briefs" b ON b."id" = p."brief_id"
    LEFT JOIN "wish_tester_authorizations" a ON a."id" = f."tester_authorization_id"
    WHERE f."wish_id" = ${wishId}::uuid
      AND f."withdrawn_at" IS NULL
      AND d."status" IN ('submitted', 'accepted')
      AND b."wish_id" = ${wishId}::uuid
      AND (
        f."tester_basis" = 'wish_owner'
        OR (a."id" IS NOT NULL AND a."wish_id" = f."wish_id")
      )
      AND d."id" = (
        SELECT d2."id"
        FROM "deliveries" d2
        WHERE d2."build_project_id" = p."id"
        ORDER BY d2."created_at" DESC, d2."id" DESC
        LIMIT 1
      )
    ORDER BY f."created_at" ASC, f."id" ASC
  `);
}

export async function evaluateAdoptionForWish(
  db: WishDbClient,
  wishId: string,
): Promise<AdoptionEvaluation> {
  const rows = await listCurrentFeedbackForWish(db, wishId);
  const positive = rows.filter(
    (row) => row.triedProduct && row.solvedCoreProblem,
  );
  const positiveFeedbackIds = positive.map((row) => row.feedbackId);
  const ready = positiveFeedbackIds.length > 0;
  return {
    policyVersion: ADOPTION_POLICY_VERSION,
    ready,
    missingRequirements: ready ? [] : [...ADOPTION_REQUIREMENT_CODES],
    positiveFeedbackIds,
    positiveTesterCount: new Set(positive.map((row) => row.submittedBy)).size,
  };
}
