import { getPrismaClient } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { getPublicEvidenceSummariesMap } from "@/modules/evidence/application/evidence-summary";
import type { Actor } from "@/modules/auth/types";
import { toModerationWishItem, type ModerationWishItem } from "../dto";
import { wishActionForbidden } from "../errors";
import { parseInput } from "@/lib/http/validation";
import {
  moderationWishQuerySchema,
  type ModerationWishQuery,
} from "../validation";
import type { WishDbClient } from "./access";
import type { WishPage } from "./wish-queries";
import {
  PUBLIC_DETAIL_SELECT,
  escapeLikePatternToken,
  extractSearchTokens,
} from "./wish-queries";

// 2026-12-31 M3 (ADR-0005 §4.5): platform Moderator public-only triage queue.

interface ModerationDbRow {
  id: string;
  archivedAt: Date | null;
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
  targetUser: string;
  usageScenario: string;
  currentSolution: string;
  expectedOutcome: string | null;
  impactDescription: string | null;
}

export async function listModerationWishesForModerator(
  actor: Actor,
  query: ModerationWishQuery,
  db: WishDbClient = getPrismaClient(),
): Promise<WishPage<ModerationWishItem>> {
  if (!actor.isPlatformModerator) {
    throw wishActionForbidden();
  }
  const parsed = parseInput(moderationWishQuerySchema, query);

  // Hard SQL invariant: platform Moderators NEVER see private wishes in moderation.
  // Archived public wishes ARE included so Moderators can find and restore them.
  const conditions: Prisma.Sql[] = [Prisma.sql`w."visibility" = 'public'`];
  if (parsed.status) {
    conditions.push(Prisma.sql`w."status" = ${parsed.status}`);
  }
  for (const token of extractSearchTokens(parsed.q)) {
    const pattern = `%${escapeLikePatternToken(token)}%`;
    const escapeChar = "\\";
    conditions.push(Prisma.sql`(
      w."title" ILIKE ${pattern} ESCAPE ${escapeChar}
      OR w."problem_statement" ILIKE ${pattern} ESCAPE ${escapeChar}
      OR w."target_user" ILIKE ${pattern} ESCAPE ${escapeChar}
      OR w."usage_scenario" ILIKE ${pattern} ESCAPE ${escapeChar}
    )`);
  }

  const whereSql = Prisma.join(conditions, " AND ");
  const offset = (parsed.page - 1) * parsed.limit;

  return db.$transaction(async (tx) => {
    const countRows = await tx.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT count(*)::int AS "count"
      FROM "wishes" w
      WHERE ${whereSql}
    `);
    const total = countRows[0]?.count ?? 0;
    const rows = await tx.$queryRaw<ModerationDbRow[]>(Prisma.sql`
      SELECT w."id" AS "id", w."archived_at" AS "archivedAt", ${PUBLIC_DETAIL_SELECT}
      FROM "wishes" w
      LEFT JOIN "wish_categories" c ON c."key" = w."category_key"
      WHERE ${whereSql}
      ORDER BY w."updated_at" DESC, w."created_at" DESC, w."id" DESC
      LIMIT ${parsed.limit} OFFSET ${offset}
    `);

    const summaryMap = await getPublicEvidenceSummariesMap(
      tx,
      rows.map((row) => row.id),
    );
    return {
      items: rows.map((row) =>
        toModerationWishItem(row, summaryMap.get(row.id)),
      ),
      page: parsed.page,
      limit: parsed.limit,
      total,
    };
  });
}
