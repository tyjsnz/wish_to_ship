import { AppError } from "@/lib/http/errors";
import type { WorkspaceRole } from "@/modules/access/policy";
import type { Actor } from "@/modules/auth/types";
import { wishNotFound } from "../errors";
import {
  isUuid,
  loadAccessibleWish,
  wishRelationsInclude,
  type WishDbClient,
  type WishWithRelations,
} from "./access";
import { canManageWish } from "./policy";

// 2026-12-31 M3 (ADR-0005 §4.2): unified governance context loader.
// Private readers load via canViewPrivateWish (kind = 'private'). On 404, platform
// Moderators may fall back to a public-visibility Wish only (kind = 'public_moderator').
// Private Wishes stay 404 for pure platform Moderators — never readable via governance.

export type GovernanceAccessKind = "private" | "public_moderator";

export interface GovernanceWishContext {
  wish: WishWithRelations;
  workspaceRole: WorkspaceRole | null;
  accessKind: GovernanceAccessKind;
  /** True when canManageWish passes (private path). Pure Moderator governance never sets this. */
  isManager: boolean;
}

export async function loadGovernanceWish(
  db: WishDbClient,
  wishId: string,
  actor: Actor,
): Promise<GovernanceWishContext> {
  try {
    const { wish, workspaceRole } = await loadAccessibleWish(
      db,
      wishId,
      actor.id,
    );
    return {
      wish,
      workspaceRole,
      accessKind: "private",
      isManager: canManageWish(wish, actor.id, workspaceRole),
    };
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== "WISH_NOT_FOUND") {
      throw error;
    }
  }

  if (!actor.isPlatformModerator || !isUuid(wishId)) {
    throw wishNotFound();
  }

  const publicWish = await db.wish.findUnique({
    where: { id: wishId },
    include: wishRelationsInclude,
  });
  if (!publicWish || publicWish.visibility !== "public") {
    throw wishNotFound();
  }

  return {
    wish: publicWish,
    workspaceRole: null,
    accessKind: "public_moderator",
    isManager: false,
  };
}
