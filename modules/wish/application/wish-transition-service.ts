import { AppError } from "@/lib/http/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/http/rate-limit";
import type { Prisma } from "@/lib/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { validationError } from "@/lib/http/validation";
import { parseInput } from "@/lib/http/validation";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import { isUuid, lockWishRow, toPrivateWishSource } from "./access";
import { loadGovernanceWish } from "./governance-access";
import {
  buildReadinessBlocked,
  wishActionForbidden,
  wishNotFound,
} from "../errors";
import {
  toPublicWishDetail,
  toWishPrivateDetail,
  type PublicWishDetail,
  type WishPrivateDetail,
} from "../dto";
import { wishTransitionInputSchema } from "../validation";
import { computeWishPermissions } from "./policy";
import {
  assertM5TransitionAllowed,
  canRestoreArchivedWish,
  isTransitionReasonRequired,
} from "./transition-policy";
import { evaluateAdoptionForWish } from "@/modules/feedback/application/adoption-policy";
import { adoptionNotReady } from "@/modules/feedback/errors";
import {
  evaluateWishReadinessFromDb,
  isReadinessConditionWaivable,
} from "./readiness-policy";
import { resolveActiveCategoryKey } from "./wish-service";
import { getPublicEvidenceSummary } from "@/modules/evidence/application/evidence-summary";
import { createNotifications } from "@/modules/notification/service";

// 2026-12-31 M3 (ADR-0005 §4 & §6): controlled transition action API with atomic history & audit.

export async function transitionWish(
  actor: Actor,
  wishId: string,
  input: unknown,
  meta: { requestId?: string } = {},
): Promise<{ wish: WishPrivateDetail | PublicWishDetail }> {
  const parsed = parseInput(wishTransitionInputSchema, input);
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }

  type TxOutcome =
    | { kind: "ok"; wish: WishPrivateDetail | PublicWishDetail }
    | { kind: "blocked"; error: AppError };

  const db = getPrismaClient();
  const outcome = await db.$transaction<TxOutcome>(async (tx) => {
    await enforceRateLimit(tx, actor.id, RATE_LIMITS.wishTransition);
    await lockWishRow(tx, wishId);
    let context: Awaited<ReturnType<typeof loadGovernanceWish>>;
    try {
      context = await loadGovernanceWish(tx, wishId, actor);
    } catch (error) {
      // 2026-12-31 M5 (ADR-0007 §2.5): a live public Wish is visible to anyone, so a
      // non-manager transition attempt is 403 (not an invisible 404).
      if (
        error instanceof AppError &&
        error.code === "WISH_NOT_FOUND" &&
        !actor.isPlatformModerator
      ) {
        const publicWish = await tx.wish.findUnique({
          where: { id: wishId },
          select: { visibility: true, archivedAt: true },
        });
        if (
          publicWish &&
          publicWish.visibility === "public" &&
          publicWish.archivedAt === null
        ) {
          throw wishActionForbidden();
        }
      }
      throw error;
    }
    const { wish } = context;

    let governanceScope: "private_manager" | "public_moderator";
    if (context.accessKind === "private" && context.isManager) {
      governanceScope = "private_manager";
    } else if (
      (context.accessKind === "public_moderator" ||
        (context.accessKind === "private" && !context.isManager)) &&
      wish.visibility === "public" &&
      actor.isPlatformModerator
    ) {
      governanceScope = "public_moderator";
    } else {
      throw wishActionForbidden();
    }

    // Non-Moderator exceptionApproved=true is always 403 WISH_ACTION_FORBIDDEN.
    if (parsed.exceptionApproved && !actor.isPlatformModerator) {
      throw wishActionForbidden();
    }

    let exceptionUsed = false;
    let evaluatedPolicyVersion: string | null = null;
    let adoptionMetadata: Record<string, Prisma.InputJsonValue> | null = null;
    let adoptedRecipientIds: string[] = [];

    // build_ready target always evaluates ReadinessPolicy (hard preconditions never waived).
    if (parsed.toStatus === "build_ready") {
      if (parsed.exceptionApproved && !parsed.reason) {
        throw validationError({
          issues: [
            {
              path: ["reason"],
              message: "提交建造准入例外申请必须填写例外原因",
            },
          ],
        });
      }

      const readiness = await evaluateWishReadinessFromDb(tx, wish);
      evaluatedPolicyVersion = readiness.policyVersion;
      const missingConditions = [...readiness.missingConditions];
      const waivableMissingConditions = missingConditions.filter(
        isReadinessConditionWaivable,
      );
      const hardMissingConditions = missingConditions.filter(
        (code) => !isReadinessConditionWaivable(code),
      );
      const needsException = waivableMissingConditions.length > 0;
      const allowed =
        hardMissingConditions.length === 0 &&
        (!needsException || parsed.exceptionApproved);
      const details = {
        policyVersion: readiness.policyVersion,
        missingConditions,
        waivableMissingConditions,
      };

      if (!allowed) {
        if (parsed.exceptionApproved) {
          // Commit this audit row, leave status/history untouched, and throw 409 outside tx.
          await writeAudit(tx, {
            actorUserId: actor.id,
            workspaceId: wish.workspaceId,
            action: "wish.build_ready_exception_blocked",
            entityType: "wish",
            entityId: wish.id,
            changeSummary: {
              reason: parsed.reason,
              missingConditions,
              hardMissingConditions,
              policyVersion: readiness.policyVersion,
            },
            requestId: meta.requestId,
          });
          return { kind: "blocked", error: buildReadinessBlocked(details) };
        }
        throw buildReadinessBlocked(details);
      }

      // Readiness alone is not enough: the Wish must already be in brief_draft
      // (deterministic stage order; no skipping validated -> brief_draft).
      assertM5TransitionAllowed(wish.status, "build_ready");

      // Only count the exception when a waivable condition was actually waived.
      exceptionUsed = parsed.exceptionApproved && needsException;
    }

    if (parsed.exceptionApproved && parsed.toStatus !== "build_ready") {
      throw validationError({
        issues: [
          {
            path: ["exceptionApproved"],
            message: "仅目标状态为 build_ready 时可提交准入例外申请",
          },
        ],
      });
    }

    // 2026-12-31 M5 (ADR-0007 §2.5): adopted is manager-only and requires AdoptionPolicy m5-v1.
    if (parsed.toStatus === "adopted") {
      if (governanceScope === "public_moderator") {
        throw wishActionForbidden();
      }
      assertM5TransitionAllowed(wish.status, "adopted");
      const evaluation = await evaluateAdoptionForWish(tx, wish.id);
      if (!evaluation.ready) {
        throw adoptionNotReady({
          policyVersion: evaluation.policyVersion,
          missingRequirements: [...evaluation.missingRequirements],
        });
      }
      adoptionMetadata = {
        policyVersion: evaluation.policyVersion,
        adoptedByFeedbackIds: evaluation.positiveFeedbackIds,
        positiveTesterCount: evaluation.positiveTesterCount,
      };
      const [projects, positiveFeedback] = await Promise.all([
        tx.buildProject.findMany({
          where: { brief: { wishId: wish.id } },
          select: { builderUserId: true },
        }),
        evaluation.positiveFeedbackIds.length > 0
          ? tx.adoptionFeedback.findMany({
              where: { id: { in: evaluation.positiveFeedbackIds } },
              select: { submittedBy: true },
            })
          : Promise.resolve([]),
      ]);
      adoptedRecipientIds = [
        ...new Set([
          ...projects.map((project) => project.builderUserId),
          ...positiveFeedback.map((item) => item.submittedBy),
        ]),
      ].filter((userId) => userId !== actor.id);
    }

    assertM5TransitionAllowed(wish.status, parsed.toStatus);

    if (
      wish.status === "archived" &&
      governanceScope === "private_manager" &&
      !canRestoreArchivedWish(wish, actor.id, context.workspaceRole)
    ) {
      throw wishActionForbidden();
    }

    if (
      isTransitionReasonRequired({
        fromStatus: wish.status,
        toStatus: parsed.toStatus,
        governanceScope,
        exceptionApproved: exceptionUsed,
      }) &&
      !parsed.reason
    ) {
      throw validationError({
        issues: [{ path: ["reason"], message: "此状态转换必须填写原因说明" }],
      });
    }

    const nextCategoryKey =
      parsed.categoryKey !== undefined
        ? await resolveActiveCategoryKey(tx, parsed.categoryKey)
        : wish.categoryKey;
    const now = new Date();
    const nextArchivedAt =
      parsed.toStatus === "archived" ? (wish.archivedAt ?? now) : null;

    const updated = await tx.wish.update({
      where: { id: wish.id },
      data: {
        status: parsed.toStatus,
        archivedAt: nextArchivedAt,
        categoryKey: nextCategoryKey,
      },
      include: {
        category: { select: { label: true } },
        workspace: { select: { slug: true, name: true } },
      },
    });

    await tx.wishStatusHistory.create({
      data: {
        wishId: wish.id,
        fromStatus: wish.status,
        toStatus: parsed.toStatus,
        actorUserId: actor.id,
        reason: parsed.reason ?? null,
        exceptionApproved: exceptionUsed,
        ...(adoptionMetadata
          ? { metadata: adoptionMetadata as Prisma.InputJsonValue }
          : {}),
      },
    });

    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: updated.workspaceId,
      action: "wish.transitioned",
      entityType: "wish",
      entityId: updated.id,
      changeSummary: {
        fromStatus: wish.status,
        toStatus: updated.status,
        hasReason: Boolean(parsed.reason),
        categoryChanged: nextCategoryKey !== wish.categoryKey,
        governanceScope,
        ...(parsed.toStatus === "build_ready"
          ? {
              exceptionApproved: exceptionUsed,
              policyVersion: evaluatedPolicyVersion,
            }
          : {}),
        ...(parsed.toStatus === "adopted" && adoptionMetadata
          ? { ...adoptionMetadata, trigger: "adoption_verified" }
          : {}),
      },
      requestId: meta.requestId,
    });

    if (parsed.toStatus === "adopted" && adoptedRecipientIds.length > 0) {
      await createNotifications(
        tx,
        adoptedRecipientIds.map((recipientUserId) => ({
          recipientUserId,
          eventType: "wish_adopted",
          title: "需求已被采用",
          body: `需求「${wish.title}」已获得有效正向试用反馈，并被需求负责人转为「已采用」。`,
          targetType: null,
          targetId: null,
        })),
      );
    }

    if (governanceScope === "public_moderator") {
      const summary = await getPublicEvidenceSummary(tx, updated.id);
      return {
        kind: "ok",
        wish: toPublicWishDetail(toPrivateWishSource(updated), summary),
      };
    }

    return {
      kind: "ok",
      wish: toWishPrivateDetail(
        toPrivateWishSource(updated),
        computeWishPermissions(updated, actor.id, context.workspaceRole),
      ),
    };
  });

  if (outcome.kind === "blocked") {
    throw outcome.error;
  }
  return { wish: outcome.wish };
}
