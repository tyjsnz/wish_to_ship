import { getPrismaClient } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { parseInput, validationError } from "@/lib/http/validation";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import { isUuid, lockWishRow } from "@/modules/wish/application/access";
import { loadGovernanceWish } from "@/modules/wish/application/governance-access";
import { wishActionForbidden, wishNotFound } from "@/modules/wish/errors";
import {
  buildEvidenceAccessContext,
  canViewEvidence,
} from "@/modules/evidence/policy";
import { ASSESSMENT_DIMENSION_KEYS } from "../constants";
import { toAssessmentDto, type AssessmentDto } from "../dto";
import { assessmentCreateSchema } from "../validation";

// 2026-12-31 M3 (ADR-0005 §5): append-only versioned five-dimension assessment creation.

export async function createAssessment(
  actor: Actor,
  wishId: string,
  input: unknown,
  meta: { requestId?: string } = {},
): Promise<AssessmentDto> {
  const parsed = parseInput(assessmentCreateSchema, input);
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }

  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    await lockWishRow(tx, wishId);
    const context = await loadGovernanceWish(tx, wishId, actor);
    if (context.accessKind !== "public_moderator" && !context.isManager) {
      throw wishActionForbidden();
    }
    const { wish } = context;

    const allRefs = [
      ...new Set(
        ASSESSMENT_DIMENSION_KEYS.flatMap((key) => parsed[key].evidenceRefs),
      ),
    ];
    const evidenceRows =
      allRefs.length > 0
        ? await tx.evidence.findMany({
            where: { wishId: wish.id, id: { in: allRefs } },
            select: { id: true, consentScope: true, actorUserId: true },
          })
        : [];
    const byId = new Map(evidenceRows.map((row) => [row.id, row]));
    const evContext = buildEvidenceAccessContext(context, actor.id);

    const issues: Array<{ path: PropertyKey[]; message: string }> = [];
    for (const key of ASSESSMENT_DIMENSION_KEYS) {
      const refs = parsed[key].evidenceRefs;
      const invalid = refs.some((refId) => {
        const found = byId.get(refId);
        return !found || !canViewEvidence(found, evContext);
      });
      if (invalid) {
        issues.push({
          path: [key, "evidenceRefs"],
          message: "引用的证据不存在、不属于本需求或你无权查看",
        });
      }
    }
    if (issues.length > 0) {
      throw validationError({ issues });
    }

    const maxAgg = await tx.opportunityAssessment.aggregate({
      where: { wishId: wish.id },
      _max: { version: true },
    });
    const version = (maxAgg._max.version ?? 0) + 1;

    const dimensionData = (
      dim: (typeof parsed)["problemStrength"],
    ): Prisma.InputJsonValue => ({
      rating: dim.rating,
      rationale: dim.rationale,
      evidenceRefs: [...dim.evidenceRefs],
    });

    const created = await tx.opportunityAssessment.create({
      data: {
        wishId: wish.id,
        version,
        problemStrength: dimensionData(parsed.problemStrength),
        evidenceQuality: dimensionData(parsed.evidenceQuality),
        solutionGap: dimensionData(parsed.solutionGap),
        mvpFeasibility: dimensionData(parsed.mvpFeasibility),
        sustainability: dimensionData(parsed.sustainability),
        paymentIntentNote: parsed.paymentIntentNote,
        recommendation: parsed.recommendation,
        overallRationale: parsed.overallRationale,
        assessedBy: actor.id,
      },
    });

    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "opportunity_assessment.created",
      entityType: "opportunity_assessment",
      entityId: created.id,
      changeSummary: {
        version: created.version,
        recommendation: created.recommendation,
        ratings: {
          problemStrength: parsed.problemStrength.rating,
          evidenceQuality: parsed.evidenceQuality.rating,
          solutionGap: parsed.solutionGap.rating,
          mvpFeasibility: parsed.mvpFeasibility.rating,
          sustainability: parsed.sustainability.rating,
        },
        evidenceRefCounts: {
          problemStrength: parsed.problemStrength.evidenceRefs.length,
          evidenceQuality: parsed.evidenceQuality.evidenceRefs.length,
          solutionGap: parsed.solutionGap.evidenceRefs.length,
          mvpFeasibility: parsed.mvpFeasibility.evidenceRefs.length,
          sustainability: parsed.sustainability.evidenceRefs.length,
        },
      },
      requestId: meta.requestId,
    });

    return toAssessmentDto(created);
  });
}
