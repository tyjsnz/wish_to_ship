import type { WorkspaceRole } from "@/modules/access/policy";
import { WISH_STATUSES, type WishStatus } from "../constants";
import { wishStateConflict } from "../errors";
import type { WishPolicySubject } from "./policy";

// 2026-12-31 M4 (ADR-0006 §2): controlled transition graph — no skip-level, no implicit rollback.
// building is reached only atomically when a Wish manager accepts an application;
// shipped / adopted remain M5-only targets.

export const M4_TRANSITION_GRAPH: Record<WishStatus, readonly WishStatus[]> = {
  draft: [],
  submitted: ["triage", "archived"],
  triage: ["validating", "needs_info", "not_now", "archived"],
  needs_info: ["triage", "validating", "archived"],
  validating: ["validated", "not_now", "needs_info", "archived"],
  validated: ["brief_draft", "archived"],
  brief_draft: ["validated", "build_ready", "archived"],
  build_ready: ["archived"],
  building: ["archived"],
  shipped: [],
  adopted: [],
  not_now: ["triage", "archived"],
  archived: ["triage"],
};

export function isWishStatusValue(value: string): value is WishStatus {
  return (WISH_STATUSES as readonly string[]).includes(value);
}

export function isM4TransitionAllowed(
  fromStatus: string,
  toStatus: WishStatus,
): boolean {
  if (!isWishStatusValue(fromStatus)) return false;
  return M4_TRANSITION_GRAPH[fromStatus].includes(toStatus);
}

/** Throws 409 WISH_STATE_CONFLICT with an accurate milestone hint for out-of-scope targets. */
export function assertM4TransitionAllowed(
  fromStatus: string,
  toStatus: WishStatus,
): void {
  if (isM4TransitionAllowed(fromStatus, toStatus)) {
    return;
  }
  if (toStatus === "building") {
    throw wishStateConflict(
      "「建造中」由需求负责人接受承接申请后自动进入，不能直接流转。",
    );
  }
  if (toStatus === "shipped" || toStatus === "adopted") {
    throw wishStateConflict(
      "交付与采用属于后续里程碑（M5），不能通过当前流转接口进入。",
    );
  }
  if (toStatus === "build_ready") {
    throw wishStateConflict(
      "进入「待建造」需要需求先进入「Brief 起草中」，并通过建造准入策略评估。",
    );
  }
  if (toStatus === "brief_draft") {
    throw wishStateConflict("只有「已验证」的需求可以进入「Brief 起草中」。");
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
