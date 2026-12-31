import type { WorkspaceRole } from "@/modules/access/policy";
import { WISH_STATUSES, type WishStatus } from "../constants";
import { wishStateConflict } from "../errors";
import type { WishPolicySubject } from "./policy";

// 2026-12-31 M5 (ADR-0007 §3.3–3.4): controlled transition graph.
// M5_MANUAL_TRANSITION_GRAPH is what POST /transition and the UI may use; the full graph also
// contains the system-triggered edges (application accept, delivery submit/review, feedback withdraw).

export const M5_TRANSITION_GRAPH: Record<WishStatus, readonly WishStatus[]> = {
  draft: [],
  submitted: ["triage", "archived"],
  triage: ["validating", "needs_info", "not_now", "archived"],
  needs_info: ["triage", "validating", "archived"],
  validating: ["validated", "not_now", "needs_info", "archived"],
  validated: ["brief_draft", "archived"],
  brief_draft: ["validated", "build_ready", "archived"],
  build_ready: ["building", "archived"],
  building: ["shipped", "archived"],
  shipped: ["adopted", "building", "archived"],
  adopted: ["shipped", "archived"],
  not_now: ["triage", "archived"],
  archived: ["triage"],
};

export const M5_MANUAL_TRANSITION_GRAPH: Record<
  WishStatus,
  readonly WishStatus[]
> = {
  ...M5_TRANSITION_GRAPH,
  build_ready: ["archived"],
  building: ["archived"],
  shipped: ["adopted", "archived"],
  adopted: ["archived"],
};

export const M5_SYSTEM_ONLY_TRANSITIONS: ReadonlyArray<{
  from: WishStatus;
  to: WishStatus;
  trigger: string;
}> = [
  { from: "build_ready", to: "building", trigger: "application_accepted" },
  { from: "building", to: "shipped", trigger: "delivery_submitted" },
  { from: "shipped", to: "building", trigger: "delivery_changes_requested" },
  { from: "adopted", to: "shipped", trigger: "feedback_withdrawn" },
];

export function isWishStatusValue(value: string): value is WishStatus {
  return (WISH_STATUSES as readonly string[]).includes(value);
}

/** Manual /transition graph check (excludes system-triggered edges). */
export function isM5TransitionAllowed(
  fromStatus: string,
  toStatus: WishStatus,
): boolean {
  if (!isWishStatusValue(fromStatus)) return false;
  return M5_MANUAL_TRANSITION_GRAPH[fromStatus].includes(toStatus);
}

/** Throws 409 WISH_STATE_CONFLICT with an accurate hint for out-of-scope targets. */
export function assertM5TransitionAllowed(
  fromStatus: string,
  toStatus: WishStatus,
): void {
  if (isM5TransitionAllowed(fromStatus, toStatus)) {
    return;
  }
  if (toStatus === "building") {
    if (fromStatus === "shipped") {
      throw wishStateConflict(
        "「建造中」由交付被要求修改后自动回退，不能直接流转。",
      );
    }
    if (fromStatus === "build_ready") {
      throw wishStateConflict(
        "「建造中」由需求负责人接受承接申请后自动进入，不能直接流转。",
      );
    }
    throw wishStateConflict("当前需求状态不允许直接转换到「建造中」。");
  }
  if (toStatus === "shipped") {
    throw wishStateConflict(
      "「已交付」由提交交付且没有其他进行中的项目时自动进入，不能直接流转。",
    );
  }
  if (toStatus === "adopted") {
    throw wishStateConflict(
      "只有「已交付」的需求可以转为「已采用」，且需要满足有效试用反馈条件。",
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
