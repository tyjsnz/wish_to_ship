import { getPrismaClient } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { parseWorkspaceRole } from "@/modules/workspace/application/access";
import { workspaceNotFound } from "@/modules/workspace/errors";
import type { Actor } from "@/modules/auth/types";
import {
  PUBLIC_WISH_STATUSES,
  WISH_LIMITS,
  type PublicWishSort,
} from "../constants";
import {
  toPublicWishDetail,
  toPublicWishSummary,
  toWishPrivateDetail,
  parseWishStatus,
  type PublicWishDetail,
  type PublicWishSummary,
  type WishCategoryDto,
  type WishPrivateDetail,
  type WishStatusHistoryItem,
} from "../dto";
import { wishNotFound } from "../errors";
import type { PrivateWishQuery, PublicWishQuery } from "../validation";
import { computeWishPermissions } from "./policy";
import {
  getActiveWorkspaceRole,
  loadAccessibleWish,
  toPrivateWishSource,
} from "./access";
import { loadGovernanceWish } from "./governance-access";
import {
  getPublicEvidenceSummariesMap,
  getPublicEvidenceSummary,
} from "@/modules/evidence/application/evidence-summary";

export interface WishPage<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

type DbClient = ReturnType<typeof getPrismaClient>;

interface PublicSummaryDbRow {
  publicRef: string;
  slug: string;
  title: string;
  problemStatement: string;
  status: string;
  categoryKey: string | null;
  categoryLabel: string | null;
  tags: string[];
  occurrenceFrequency: string;
  createdAt: Date;
  updatedAt: Date;
}

interface PublicDetailDbRow extends PublicSummaryDbRow {
  targetUser: string;
  usageScenario: string;
  currentSolution: string;
  expectedOutcome: string | null;
  impactDescription: string | null;
}

/** Escape LIKE metacharacters so user input matches literally (C-13). */
export function escapeLikePatternToken(token: string): string {
  return token.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function extractSearchTokens(q: string | undefined): string[] {
  if (!q) return [];
  const tokens = q
    .split(/\s+/u)
    .map((token) => token.trim())
    .filter(Boolean);
  return [...new Set(tokens)].slice(0, WISH_LIMITS.queryMaxTokens);
}

const PUBLIC_STATUS_LIST = [...PUBLIC_WISH_STATUSES];

/** Mandatory public visibility gate — never bypassed by user-supplied filters. */
function publicVisibilityCondition(): Prisma.Sql {
  return Prisma.sql`w."visibility" = 'public' AND w."archived_at" IS NULL AND w."status" IN (${Prisma.join(PUBLIC_STATUS_LIST)})`;
}

function publicFilterConditions(query: PublicWishQuery): Prisma.Sql[] {
  const conditions: Prisma.Sql[] = [publicVisibilityCondition()];
  if (query.status) {
    conditions.push(Prisma.sql`w."status" = ${query.status}`);
  }
  if (query.category) {
    conditions.push(Prisma.sql`w."category_key" = ${query.category}`);
  }
  if (query.tag) {
    conditions.push(Prisma.sql`w."tags" @> ARRAY[${query.tag}]::text[]`);
  }
  for (const token of extractSearchTokens(query.q)) {
    const pattern = `%${escapeLikePatternToken(token)}%`;
    const escapeChar = "\\";
    conditions.push(Prisma.sql`(
      w."title" ILIKE ${pattern} ESCAPE ${escapeChar}
      OR w."problem_statement" ILIKE ${pattern} ESCAPE ${escapeChar}
      OR w."target_user" ILIKE ${pattern} ESCAPE ${escapeChar}
      OR w."usage_scenario" ILIKE ${pattern} ESCAPE ${escapeChar}
    )`);
  }
  return conditions;
}

function publicOrderBy(sort: PublicWishSort): Prisma.Sql {
  switch (sort) {
    case "oldest":
      return Prisma.sql`w."created_at" ASC, w."id" ASC`;
    case "recently_updated":
      return Prisma.sql`w."updated_at" DESC, w."created_at" DESC, w."id" DESC`;
    case "newest":
    default:
      return Prisma.sql`w."created_at" DESC, w."id" DESC`;
  }
}

const PUBLIC_SUMMARY_SELECT = Prisma.sql`
  w."public_ref" AS "publicRef",
  w."slug",
  w."title",
  w."problem_statement" AS "problemStatement",
  w."status",
  w."category_key" AS "categoryKey",
  c."label" AS "categoryLabel",
  w."tags",
  w."occurrence_frequency" AS "occurrenceFrequency",
  w."created_at" AS "createdAt",
  w."updated_at" AS "updatedAt"
`;

// 2026-12-31 M3: exported for moderation queue query (same explicit public column list).
export const PUBLIC_DETAIL_SELECT = Prisma.sql`
  ${PUBLIC_SUMMARY_SELECT},
  w."target_user" AS "targetUser",
  w."usage_scenario" AS "usageScenario",
  w."current_solution" AS "currentSolution",
  w."expected_outcome" AS "expectedOutcome",
  w."impact_description" AS "impactDescription"
`;

export async function listActiveWishCategories(
  db: DbClient = getPrismaClient(),
): Promise<WishCategoryDto[]> {
  return db.wishCategory.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { key: "asc" }],
    select: { key: true, label: true, sortOrder: true },
  });
}

export async function listPublicWishes(
  query: PublicWishQuery,
  db: DbClient = getPrismaClient(),
): Promise<WishPage<PublicWishSummary>> {
  const whereSql = Prisma.join(publicFilterConditions(query), " AND ");
  const orderSql = publicOrderBy(query.sort);
  const offset = (query.page - 1) * query.limit;

  return db.$transaction(async (tx) => {
    const countRows = await tx.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT count(*)::int AS "count"
      FROM "wishes" w
      WHERE ${whereSql}
    `);
    const total = countRows[0]?.count ?? 0;
    // Internal query also fetches id solely to join the aggregate summary map;
    // toPublicWishSummary still emits only the explicit 12 public keys.
    const rows = await tx.$queryRaw<(PublicSummaryDbRow & { id: string })[]>(
      Prisma.sql`
      SELECT ${PUBLIC_SUMMARY_SELECT}, w."id" AS "id"
      FROM "wishes" w
      LEFT JOIN "wish_categories" c ON c."key" = w."category_key"
      WHERE ${whereSql}
      ORDER BY ${orderSql}
      LIMIT ${query.limit} OFFSET ${offset}
    `,
    );
    const summaryMap = await getPublicEvidenceSummariesMap(
      tx,
      rows.map((row) => row.id),
    );

    return {
      items: rows.map((row) =>
        toPublicWishSummary(row, summaryMap.get(row.id)),
      ),
      page: query.page,
      limit: query.limit,
      total,
    };
  });
}

export async function getPublicWishBySlug(
  slug: string,
  db: DbClient = getPrismaClient(),
): Promise<PublicWishDetail> {
  if (!/^[a-z0-9]{18}$/.test(slug)) {
    throw wishNotFound();
  }
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<(PublicDetailDbRow & { id: string })[]>(
      Prisma.sql`
      SELECT ${PUBLIC_DETAIL_SELECT}, w."id" AS "id"
      FROM "wishes" w
      LEFT JOIN "wish_categories" c ON c."key" = w."category_key"
      WHERE ${publicVisibilityCondition()} AND w."slug" = ${slug}
      LIMIT 1
    `,
    );
    const row = rows[0];
    if (!row) {
      throw wishNotFound();
    }
    const evidenceSummary = await getPublicEvidenceSummary(tx, row.id);
    return toPublicWishDetail(row, evidenceSummary);
  });
}

function privateOrderBy(
  sort: PublicWishSort,
): Prisma.WishOrderByWithRelationInput[] {
  switch (sort) {
    case "oldest":
      return [{ createdAt: "asc" }, { id: "asc" }];
    case "recently_updated":
      return [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }];
    case "newest":
    default:
      return [{ createdAt: "desc" }, { id: "desc" }];
  }
}

const privateListInclude = (actorUserId: string) =>
  ({
    category: { select: { label: true } },
    workspace: {
      select: {
        slug: true,
        name: true,
        archivedAt: true,
        memberships: {
          where: { userId: actorUserId },
          select: { role: true },
        },
      },
    },
  }) satisfies Prisma.WishInclude;

export async function listWishesForActor(
  actor: Actor,
  query: PrivateWishQuery,
  db: DbClient = getPrismaClient(),
): Promise<WishPage<WishPrivateDetail>> {
  const where: Prisma.WishWhereInput = {};
  if (query.status) {
    where.status = query.status;
  }
  if (query.visibility) {
    where.visibility = query.visibility;
  }

  const tokens = extractSearchTokens(query.q);
  if (tokens.length > 0) {
    where.AND = tokens.map((token) => ({
      OR: [
        { title: { contains: token, mode: "insensitive" } },
        { problemStatement: { contains: token, mode: "insensitive" } },
        { targetUser: { contains: token, mode: "insensitive" } },
        { usageScenario: { contains: token, mode: "insensitive" } },
      ],
    }));
  }

  if (query.workspaceSlug) {
    const membership = await db.workspaceMembership.findFirst({
      where: {
        userId: actor.id,
        workspace: { slug: query.workspaceSlug, archivedAt: null },
      },
      select: { workspaceId: true },
    });
    if (!membership) {
      throw workspaceNotFound();
    }
    where.workspaceId = membership.workspaceId;
  } else {
    where.OR = [
      { ownerUserId: actor.id, workspaceId: null },
      {
        workspace: {
          archivedAt: null,
          memberships: { some: { userId: actor.id } },
        },
      },
    ];
  }

  const offset = (query.page - 1) * query.limit;
  const include = privateListInclude(actor.id);

  return db.$transaction(async (tx) => {
    const total = await tx.wish.count({ where });
    const rows = await tx.wish.findMany({
      where,
      include,
      orderBy: privateOrderBy(query.sort),
      skip: offset,
      take: query.limit,
    });
    const items = rows.map((row) => {
      const membershipRole =
        row.workspace && !row.workspace.archivedAt
          ? (row.workspace.memberships[0]?.role ?? null)
          : null;
      const workspaceRole = membershipRole
        ? parseWorkspaceRole(membershipRole)
        : null;
      const source = toPrivateWishSource({
        ...row,
        workspace: row.workspace
          ? { slug: row.workspace.slug, name: row.workspace.name }
          : null,
      });
      return toWishPrivateDetail(
        source,
        computeWishPermissions(row, actor.id, workspaceRole),
      );
    });
    return { items, page: query.page, limit: query.limit, total };
  });
}

export async function getPrivateWishForActor(
  actor: Actor,
  wishId: string,
  db: DbClient = getPrismaClient(),
): Promise<WishPrivateDetail> {
  const { wish, workspaceRole } = await loadAccessibleWish(
    db,
    wishId,
    actor.id,
  );
  return toWishPrivateDetail(
    toPrivateWishSource(wish),
    computeWishPermissions(wish, actor.id, workspaceRole),
  );
}

// 2026-12-31 M3: allowed for private Wish readers and public-Wish platform Moderators (ADR-0005 §7.2).
export async function listWishStatusHistoryForActor(
  actor: Actor,
  wishId: string,
  db: DbClient = getPrismaClient(),
): Promise<WishStatusHistoryItem[]> {
  const context = await loadGovernanceWish(db, wishId, actor);
  const rows = await db.wishStatusHistory.findMany({
    where: { wishId: context.wish.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      fromStatus: true,
      toStatus: true,
      reason: true,
      exceptionApproved: true,
      createdAt: true,
    },
  });
  return rows.map((row) => ({
    id: row.id,
    fromStatus: row.fromStatus ? parseWishStatus(row.fromStatus) : null,
    toStatus: parseWishStatus(row.toStatus),
    reason: row.reason,
    exceptionApproved: row.exceptionApproved,
    createdAt: row.createdAt.toISOString(),
  }));
}

/** Non-archived wish count for a workspace overview card (caller verifies member access). */
export async function countActiveWorkspaceWishes(
  workspaceId: string,
  actorUserId: string,
  db: DbClient = getPrismaClient(),
): Promise<number> {
  const role = await getActiveWorkspaceRole(db, actorUserId, workspaceId);
  if (!role) {
    throw workspaceNotFound();
  }
  return db.wish.count({
    where: { workspaceId, status: { not: "archived" }, archivedAt: null },
  });
}

/** 2026-12-31 M3: workspace validation/validated counts for Overview cards. */
export async function countWorkspaceValidationWishes(
  workspaceId: string,
  actorUserId: string,
  db: DbClient = getPrismaClient(),
): Promise<{ validating: number; validated: number }> {
  const role = await getActiveWorkspaceRole(db, actorUserId, workspaceId);
  if (!role) {
    throw workspaceNotFound();
  }
  const [validating, validated] = await Promise.all([
    db.wish.count({
      where: { workspaceId, status: "validating", archivedAt: null },
    }),
    db.wish.count({
      where: { workspaceId, status: "validated", archivedAt: null },
    }),
  ]);
  return { validating, validated };
}
