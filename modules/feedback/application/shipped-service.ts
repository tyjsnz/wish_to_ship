import { Prisma } from "@/lib/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { buildWishSummary } from "@/modules/wish/dto";
import type { WishDbClient } from "@/modules/wish/application/access";
import type {
  ShippedCaseDetail,
  ShippedCaseSummary,
  ShippedDeliveryDto,
} from "../dto";
import { shippedCaseNotFound } from "../errors";

// 2026-12-31 M5 (ADR-0007 §4): public shipped cases. Only adopted + public + consented + live
// Wishes are listed; exposed fields are a strict allowlist (no tester identity, feedback body or
// internal IDs).

interface ShippedRow {
  id: string;
  publicRef: string;
  slug: string;
  title: string;
  problemStatement: string;
  categoryKey: string | null;
  categoryLabel: string | null;
  tags: string[];
  adoptedAt: Date;
}

export interface ShippedListResult {
  items: ShippedCaseSummary[];
  page: number;
  limit: number;
  total: number;
}

const SHIPPED_WHERE = Prisma.sql`
  w."status" = 'adopted'
  AND w."visibility" = 'public'
  AND w."archived_at" IS NULL
  AND w."public_consent_at" IS NOT NULL
`;

// Latest shipped → adopted history time (fallback updatedAt for defensive reads).
const ADOPTED_AT_SQL = Prisma.sql`
  COALESCE((
    SELECT MAX(h."created_at")
    FROM "wish_status_history" h
    WHERE h."wish_id" = w."id"
      AND h."from_status" = 'shipped'
      AND h."to_status" = 'adopted'
  ), w."updated_at")
`;

function toShippedSummary(row: ShippedRow): ShippedCaseSummary {
  return {
    wishPublicRef: row.publicRef,
    wishSlug: row.slug,
    title: row.title,
    summary: buildWishSummary(row.problemStatement),
    categoryKey: row.categoryKey,
    categoryLabel: row.categoryKey ? row.categoryLabel : null,
    tags: [...row.tags],
    adoptedAt: row.adoptedAt.toISOString(),
  };
}

export async function listPublicShipped(
  query: { page: number; limit: number },
  db: WishDbClient = getPrismaClient(),
): Promise<ShippedListResult> {
  const offset = (query.page - 1) * query.limit;
  const [rows, countRows] = await Promise.all([
    db.$queryRaw<ShippedRow[]>(Prisma.sql`
      SELECT
        w."id" AS "id",
        w."public_ref" AS "publicRef",
        w."slug" AS "slug",
        w."title" AS "title",
        w."problem_statement" AS "problemStatement",
        w."category_key" AS "categoryKey",
        c."label" AS "categoryLabel",
        w."tags" AS "tags",
        ${ADOPTED_AT_SQL} AS "adoptedAt"
      FROM "wishes" w
      LEFT JOIN "wish_categories" c ON c."key" = w."category_key"
      WHERE ${SHIPPED_WHERE}
      ORDER BY ${ADOPTED_AT_SQL} DESC, w."id" DESC
      LIMIT ${query.limit} OFFSET ${offset}
    `),
    db.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
      SELECT COUNT(*)::bigint AS "total"
      FROM "wishes" w
      WHERE ${SHIPPED_WHERE}
    `),
  ]);
  const total = Number(countRows[0]?.total ?? 0);
  return {
    items: rows.map(toShippedSummary),
    page: query.page,
    limit: query.limit,
    total,
  };
}

export async function getPublicShippedBySlug(
  slug: string,
  db: WishDbClient = getPrismaClient(),
): Promise<ShippedCaseDetail> {
  const rows = await db.$queryRaw<ShippedRow[]>(Prisma.sql`
    SELECT
      w."id" AS "id",
      w."public_ref" AS "publicRef",
      w."slug" AS "slug",
      w."title" AS "title",
      w."problem_statement" AS "problemStatement",
      w."category_key" AS "categoryKey",
      c."label" AS "categoryLabel",
      w."tags" AS "tags",
      ${ADOPTED_AT_SQL} AS "adoptedAt"
    FROM "wishes" w
    LEFT JOIN "wish_categories" c ON c."key" = w."category_key"
    WHERE ${SHIPPED_WHERE} AND w."slug" = ${slug}
    LIMIT 1
  `);
  const wish = rows[0];
  if (!wish) {
    throw shippedCaseNotFound();
  }

  const deliveryScope = {
    project: { brief: { wishId: wish.id } },
    status: { in: ["submitted", "accepted"] },
  } as const;
  const deliveryInclude = {
    project: {
      select: { builder: { select: { displayName: true } } },
    },
  } as const;
  const accepted = await db.delivery.findFirst({
    where: { ...deliveryScope, status: "accepted" },
    include: deliveryInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const delivery =
    accepted ??
    (await db.delivery.findFirst({
      where: { ...deliveryScope, status: "submitted" },
      include: deliveryInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }));
  if (!delivery) {
    throw shippedCaseNotFound();
  }

  const [positiveTesterCount, trialTesterCount] = await Promise.all([
    db.adoptionFeedback.count({
      where: {
        wishId: wish.id,
        withdrawnAt: null,
        triedProduct: true,
        solvedCoreProblem: true,
      },
    }),
    db.adoptionFeedback.count({
      where: { wishId: wish.id, withdrawnAt: null },
    }),
  ]);

  const shippedDelivery: ShippedDeliveryDto = {
    demoUrl: delivery.demoUrl,
    releaseUrl: delivery.releaseUrl,
    sourceUrl: delivery.sourceUrl,
    documentationUrl: delivery.documentationUrl,
    summary: delivery.summary,
    knownLimitations: delivery.knownLimitations,
    reviewedAt: delivery.reviewedAt ? delivery.reviewedAt.toISOString() : null,
  };

  return {
    ...toShippedSummary(wish),
    builderDisplayName: delivery.project.builder.displayName,
    delivery: shippedDelivery,
    positiveTesterCount,
    trialTesterCount,
  };
}
