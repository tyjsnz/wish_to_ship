import { getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";
import { loadGovernanceWish } from "@/modules/wish/application/governance-access";
import type { WishDbClient } from "@/modules/wish/application/access";
import { toEvidenceDto, type EvidenceDto } from "../dto";
import {
  buildEvidenceAccessContext,
  canVerifyEvidence,
  canViewEvidence,
} from "../policy";

// 2026-12-31 M3 (ADR-0005 §2.3): list evidence filtered by actor's exact visibility scope.

export async function listEvidenceForActor(
  actor: Actor,
  wishId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<EvidenceDto[]> {
  const context = await loadGovernanceWish(db, wishId, actor);
  const rows = await db.evidence.findMany({
    where: { wishId: context.wish.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const evContext = buildEvidenceAccessContext(context, actor.id);
  return rows
    .filter((row) => canViewEvidence(row, evContext))
    .map((row) => {
      const canVerify = canVerifyEvidence(row, evContext);
      return { ...toEvidenceDto(row), canVerify };
    });
}
