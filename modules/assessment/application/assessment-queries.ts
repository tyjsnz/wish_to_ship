import { getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";
import { loadGovernanceWish } from "@/modules/wish/application/governance-access";
import type { WishDbClient } from "@/modules/wish/application/access";
import { toAssessmentDto, type AssessmentDto } from "../dto";

// 2026-12-31 M3 (ADR-0005 §5.6): list versions for private readers or public Moderators.

export async function listAssessmentsForActor(
  actor: Actor,
  wishId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<AssessmentDto[]> {
  const context = await loadGovernanceWish(db, wishId, actor);
  const rows = await db.opportunityAssessment.findMany({
    where: { wishId: context.wish.id },
    orderBy: [{ version: "desc" }, { id: "desc" }],
  });
  return rows.map(toAssessmentDto);
}
