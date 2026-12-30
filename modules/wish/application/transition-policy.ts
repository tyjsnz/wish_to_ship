import type { WorkspaceRole } from "@/modules/access/policy";
import { WISH_STATUSES, type WishStatus } from "../constants";
import { wishStateConflict } from "../errors";
import type { WishPolicySubject } from "./policy";

// 2026-12-31 M3 (ADR-0005 §4, PRD §6.1): controlled transition graph — no skip-level, no implicit rollback.
// brief_draft / build_ready are M4 entry points and are intentionally not reachable in M3.

export const M3_TRANSITION_GRAPH: Record<WishStatus, readonly WishStatus[]> = {
  draft: [],
  submitted: ["triage", "archived"],
  triage: ["validating", "needs_info", "not_now", "archived"],
  needs_info: ["triage", "validating", "archived"],
  validating: ["validated", "not_now", "needs_info", "archived"],
  validated: ["archived"],
  brief_draft: [],
  build_ready: [],
  building: [],
  shipped: [],
  adopted: [],
  not_now: ["triage", "archived"],
  archived: ["triage"],
};

export function isWishStatusValue(value: string): value is WishStatus {
  return (WISH_STATUSES as readonly string[]).includes(value);
}

export function isM3TransitionAllowed(
  fromStatus: string,
  toStatus: WishStatus,
): boolean {
  if (!isWishStatusValue(fromStatus)) return false;
  return M3_TRANSITION_GRAPH[fromStatus].includes(toStatus);
}

/** Throws 409 WISH_STATE_CONFLICT with an accurate milestone hint for out-of-scope targets. */
export function assertM3TransitionAllowed(
  fromStatus: string,
  toStatus: WishStatus,
): void {
  if (isM3TransitionAllowed(fromStatus, toStatus)) {
    return;
  }
  if (toStatus === "brief_draft") {
    throw wishStateConflict(
      "需求包（Brief）将在 M4 阶段开放，当前不能直接转入 Brief 起草状态。",
    );
  }
  if (toStatus === "build_ready") {
    throw wishStateConflict(
      "进入 build_ready 需通过建造准入策略（ReadinessPolicy）评估，当前需求不满足条件。",
    );
  }
  if (
    toStatus === "building" ||
    toStatus === "shipped" ||
    toStatus === "adopted"
  ) {
    throw wishStateConflict(
      "建造、交付与采用属于后续里程碑（M4–M5），不能通过当前流转接口进入。",
    );
  }
  throw wishStateConflict(
    "当前需求状态不允许直接转换到目标状态，请按分诊与验证流程逐步推进。",
  );
}

/**
 * Restore archived -> triage permission (ADR-0005 §4.1 matrix):
 * - Personal wish creator;
 * - Workspace Owner/Admin;
 * - A plain workspace member creator is NOT allowed to restore (unlike normal manage actions).
 * Public Moderators use the public_moderator governance path instead.
 */
export function canRestoreArchivedWish(
  subject: Pick<WishPolicySubject, "ownerUserId" | "workspaceId">,
  actorUserId: string,
  workspaceRole: WorkspaceRole | null,
): boolean {
  if (subject.workspaceId === null) {
    return subject.ownerUserId === actorUserId;
  }
  return workspaceRole === "owner" || workspaceRole === "admin";
}

export function isTransitionReasonRequired(options: {
  fromStatus: string;
  toStatus: WishStatus;
  governanceScope: "private_manager" | "public_moderator";
  exceptionApproved: boolean;
}): boolean {
  if (options.exceptionApproved) return true;
  if (options.governanceScope === "public_moderator") return true;
  if (options.fromStatus === "archived" && options.toStatus === "triage") {
    return true;
  }
  return (
    options.toStatus === "needs_info" ||
    options.toStatus === "not_now" ||
    options.toStatus === "archived"
  );
}
