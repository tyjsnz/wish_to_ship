import type { AppError } from "@/lib/http/errors";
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
  assertM3TransitionAllowed,
  canRestoreArchivedWish,
  isTransitionReasonRequired,
} from "./transition-policy";
import {
  evaluateWishReadinessFromDb,
  isReadinessConditionWaivable,
} from "./readiness-policy";
import { resolveActiveCategoryKey } from "./wish-service";
import { getPublicEvidenceSummary } from "@/modules/evidence/application/evidence-summary";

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
    await lockWishRow(tx, wishId);
    const context = await loadGovernanceWish(tx, wishId, actor);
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
      const details = {
        policyVersion: readiness.policyVersion,
        missingConditions: [...readiness.missingConditions],
        waivableMissingConditions: readiness.missingConditions.filter(
          isReadinessConditionWaivable,
        ),
      };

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
            missingConditions: details.missingConditions,
            policyVersion: details.policyVersion,
          },
          requestId: meta.requestId,
        });
        return { kind: "blocked", error: buildReadinessBlocked(details) };
      }

      throw buildReadinessBlocked(details);
    }

    if (parsed.exceptionApproved) {
      throw validationError({
        issues: [
          {
            path: ["exceptionApproved"],
            message: "仅目标状态为 build_ready 时可提交准入例外申请",
          },
        ],
      });
    }

    assertM3TransitionAllowed(wish.status, parsed.toStatus);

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
        exceptionApproved: parsed.exceptionApproved,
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
        exceptionApproved: false,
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
      },
      requestId: meta.requestId,
    });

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
