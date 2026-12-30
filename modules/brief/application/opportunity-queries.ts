import { Prisma } from "@/lib/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { getPublicEvidenceSummary } from "@/modules/evidence/application/evidence-summary";
import { isUuid, type WishDbClient } from "@/modules/wish/application/access";
import {
  escapeLikePatternToken,
  extractSearchTokens,
} from "@/modules/wish/application/wish-queries";
import { buildWishSummary } from "@/modules/wish/dto";
import {
  asAcceptanceCriteria,
  asReferenceLinks,
  asStringArray,
  type PublicOpportunityDetail,
  type PublicOpportunitySummary,
} from "../dto";
import { opportunityNotFound } from "../errors";
import type { OpportunityQuery } from "../validation";

// 2026-12-31 M4 (ADR-0006 §3): public build opportunities. The visibility gate is applied in SQL
// before any user filter; drafts/private Briefs and non-build_ready Wishes never leak.

export interface OpportunityPage<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

function opportunityWishCondition(): Prisma.Sql {
  return Prisma.sql`w."visibility" = 'public'
    AND w."archived_at" IS NULL
    AND w."status" = 'build_ready'
    AND w."public_consent_at" IS NOT NULL`;
}

function opportunityBriefCondition(): Prisma.Sql {
  return Prisma.sql`b."status" = 'published'
    AND b."visibility" = 'public'
    AND b."confirmed_version" = b."current_version"
    AND b."confirmed_at" IS NOT NULL`;
}

const OPPORTUNITY_FROM = Prisma.sql`
  FROM "briefs" b
  INNER JOIN "wishes" w ON w."id" = b."wish_id"
  INNER JOIN "brief_versions" bv ON bv."brief_id" = b."id" AND bv."version" = b."current_version"
`;

function opportunityFilterConditions(query: OpportunityQuery): Prisma.Sql[] {
  const conditions: Prisma.Sql[] = [
    opportunityWishCondition(),
    opportunityBriefCondition(),
  ];
  if (query.category) {
    conditions.push(Prisma.sql`w."category_key" = ${query.category}`);
  }
  for (const token of extractSearchTokens(query.q)) {
    const pattern = `%${escapeLikePatternToken(token)}%`;
    const escapeChar = "\\";
    conditions.push(Prisma.sql`(
      b."title" ILIKE ${pattern} ESCAPE ${escapeChar}
      OR bv."problem_context" ILIKE ${pattern} ESCAPE ${escapeChar}
      OR w."title" ILIKE ${pattern} ESCAPE ${escapeChar}
      OR w."problem_statement" ILIKE ${pattern} ESCAPE ${escapeChar}
    )`);
  }
  return conditions;
}

interface OpportunitySummaryRow {
  briefId: string;
  wishPublicRef: string;
  wishSlug: string;
  title: string;
  problemStatement: string;
  categoryKey: string | null;
  categoryLabel: string | null;
  tags: string[];
  version: number;
  publishedAt: Date;
}

interface OpportunityDetailRow extends OpportunitySummaryRow {
  wishId: string;
  problemContext: string;
  targetUsers: string;
  goals: string;
  mvpScope: unknown;
  nonGoals: unknown;
  userScenarios: unknown;
  functionalRequirements: unknown;
  acceptanceCriteria: unknown;
  risks: unknown;
  referenceLinks: unknown;
  openQuestions: unknown;
}

function toSummaryDto(row: OpportunitySummaryRow): PublicOpportunitySummary {
  return {
    briefId: row.briefId,
    wishPublicRef: row.wishPublicRef,
    wishSlug: row.wishSlug,
    title: row.title,
    summary: buildWishSummary(row.problemStatement),
    categoryKey: row.categoryKey,
    categoryLabel: row.categoryKey ? row.categoryLabel : null,
    tags: [...row.tags],
    version: row.version,
    publishedAt: row.publishedAt.toISOString(),
  };
}

export async function listPublicOpportunities(
  query: OpportunityQuery,
  db: WishDbClient = getPrismaClient(),
): Promise<OpportunityPage<PublicOpportunitySummary>> {
  const whereSql = Prisma.join(opportunityFilterConditions(query), " AND ");
  const offset = (query.page - 1) * query.limit;

  return db.$transaction(async (tx) => {
    const countRows = await tx.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT count(*)::int AS "count"
      ${OPPORTUNITY_FROM}
      WHERE ${whereSql}
    `);
    const total = countRows[0]?.count ?? 0;
    const rows = await tx.$queryRaw<OpportunitySummaryRow[]>(Prisma.sql`
      SELECT
        b."id" AS "briefId",
        w."public_ref" AS "wishPublicRef",
        w."slug" AS "wishSlug",
        b."title" AS "title",
        w."problem_statement" AS "problemStatement",
        w."category_key" AS "categoryKey",
        c."label" AS "categoryLabel",
        w."tags" AS "tags",
        b."current_version" AS "version",
        b."updated_at" AS "publishedAt"
      ${OPPORTUNITY_FROM}
      LEFT JOIN "wish_categories" c ON c."key" = w."category_key"
      WHERE ${whereSql}
      ORDER BY b."updated_at" DESC, b."id" DESC
      LIMIT ${query.limit} OFFSET ${offset}
    `);
    return {
      items: rows.map(toSummaryDto),
      page: query.page,
      limit: query.limit,
      total,
    };
  });
}

export async function getPublicOpportunityDetail(
  briefId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<PublicOpportunityDetail> {
  if (!isUuid(briefId)) {
    throw opportunityNotFound();
  }
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<OpportunityDetailRow[]>(Prisma.sql`
      SELECT
        b."id" AS "briefId",
        w."id" AS "wishId",
        w."public_ref" AS "wishPublicRef",
        w."slug" AS "wishSlug",
        b."title" AS "title",
        w."problem_statement" AS "problemStatement",
        w."category_key" AS "categoryKey",
        c."label" AS "categoryLabel",
        w."tags" AS "tags",
        b."current_version" AS "version",
        b."updated_at" AS "publishedAt",
        bv."problem_context" AS "problemContext",
        bv."target_users" AS "targetUsers",
        bv."goals" AS "goals",
        bv."mvp_scope" AS "mvpScope",
        bv."non_goals" AS "nonGoals",
        bv."user_scenarios" AS "userScenarios",
        bv."functional_requirements" AS "functionalRequirements",
        bv."acceptance_criteria" AS "acceptanceCriteria",
        bv."risks" AS "risks",
        bv."reference_links" AS "referenceLinks",
        bv."open_questions" AS "openQuestions"
      ${OPPORTUNITY_FROM}
      LEFT JOIN "wish_categories" c ON c."key" = w."category_key"
      WHERE ${opportunityWishCondition()}
        AND ${opportunityBriefCondition()}
        AND b."id" = ${briefId}::uuid
      LIMIT 1
    `);
    const row = rows[0];
    if (!row) {
      throw opportunityNotFound();
    }
    const evidenceSummary = await getPublicEvidenceSummary(tx, row.wishId);
    return {
      briefId: row.briefId,
      wishPublicRef: row.wishPublicRef,
      wishSlug: row.wishSlug,
      title: row.title,
      problemContext: row.problemContext,
      targetUsers: row.targetUsers,
      goals: row.goals,
      mvpScope: asStringArray(row.mvpScope),
      nonGoals: asStringArray(row.nonGoals),
      userScenarios: asStringArray(row.userScenarios),
      functionalRequirements: asStringArray(row.functionalRequirements),
      acceptanceCriteria: asAcceptanceCriteria(row.acceptanceCriteria),
      risks: asStringArray(row.risks),
      referenceLinks: asReferenceLinks(row.referenceLinks),
      openQuestions: asStringArray(row.openQuestions),
      version: row.version,
      evidenceSummary,
      publishedAt: row.publishedAt.toISOString(),
    };
  });
}

/** Public entry link shown on the public Wish page when an opportunity is live. */
export async function findPublicOpportunityBriefForWish(
  wishId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<{ briefId: string; title: string } | null> {
  if (!isUuid(wishId)) return null;
  const rows = await db.$queryRaw<Array<{ briefId: string; title: string }>>(
    Prisma.sql`
      SELECT b."id" AS "briefId", b."title" AS "title"
      ${OPPORTUNITY_FROM}
      WHERE ${opportunityWishCondition()}
        AND ${opportunityBriefCondition()}
        AND w."id" = ${wishId}::uuid
      LIMIT 1
    `,
  );
  return rows[0] ?? null;
}
