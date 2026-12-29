import type { WorkspaceRole } from "@/modules/access/policy";
import type { WishPermissions } from "../dto";

// 2026-12-30 M2: 纯权限与状态策略（无 IO，便于单元测试覆盖权限矩阵）。

export interface WishPolicySubject {
  ownerUserId: string;
  workspaceId: string | null;
  status: string;
  archivedAt: Date | null;
}

/**
 * Private detail/list visibility:
 * - Personal wish (workspaceId = null): creator only.
 * - Workspace wish: current active workspace members only. A creator removed
 *   from the workspace no longer reads workspace-scoped data.
 * Platform moderator status intentionally grants no private wish access in M2.
 */
export function canViewPrivateWish(
  subject: Pick<WishPolicySubject, "ownerUserId" | "workspaceId">,
  viewerUserId: string,
  workspaceRole: WorkspaceRole | null,
): boolean {
  if (subject.workspaceId === null) {
    return subject.ownerUserId === viewerUserId;
  }
  return workspaceRole !== null;
}

/**
 * Content edit / visibility change / archive management:
 * - Personal wish: creator.
 * - Workspace wish: creator (still a member) or workspace Owner/Admin.
 */
export function canManageWish(
  subject: Pick<WishPolicySubject, "ownerUserId" | "workspaceId">,
  actorUserId: string,
  workspaceRole: WorkspaceRole | null,
): boolean {
  if (subject.workspaceId === null) {
    return subject.ownerUserId === actorUserId;
  }
  if (workspaceRole === "owner" || workspaceRole === "admin") {
    return true;
  }
  return workspaceRole !== null && subject.ownerUserId === actorUserId;
}

/** M2 exposes only the submitted -> archived transition via a dedicated action. */
export function canArchiveFromStatus(status: string): boolean {
  return status === "submitted";
}

export function computeWishPermissions(
  subject: WishPolicySubject,
  actorUserId: string,
  workspaceRole: WorkspaceRole | null,
): WishPermissions {
  const manager = canManageWish(subject, actorUserId, workspaceRole);
  const active =
    manager && subject.archivedAt === null && subject.status !== "archived";
  return {
    canEdit: active,
    canChangeVisibility: active,
    canArchive: active && canArchiveFromStatus(subject.status),
  };
}

/** Public discovery invariant (SQL always applies it before user filters). */
export function isPubliclyDiscoverable(
  subject: Pick<WishPolicySubject, "status" | "archivedAt"> & {
    visibility: string;
  },
): boolean {
  return (
    subject.visibility === "public" &&
    subject.archivedAt === null &&
    subject.status !== "archived" &&
    subject.status !== "draft"
  );
}
