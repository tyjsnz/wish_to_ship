import { describe, expect, it } from "vitest";

import {
  canArchiveFromStatus,
  canManageWish,
  canViewPrivateWish,
  computeWishPermissions,
  isPubliclyDiscoverable,
  type WishPolicySubject,
} from "@/modules/wish/application/policy";

// 2026-12-30 M2: pure policy matrix tests (ADR-0004).

const personalWish: WishPolicySubject = {
  ownerUserId: "user-a",
  workspaceId: null,
  status: "submitted",
  archivedAt: null,
};

const workspaceWish: WishPolicySubject = {
  ownerUserId: "user-b",
  workspaceId: "ws-1",
  status: "submitted",
  archivedAt: null,
};

describe("wish policy (M2)", () => {
  it("restricts personal private wishes to the creator", () => {
    expect(canViewPrivateWish(personalWish, "user-a", null)).toBe(true);
    expect(canViewPrivateWish(personalWish, "user-b", "owner")).toBe(false);
    expect(canViewPrivateWish(personalWish, "user-b", "admin")).toBe(false);
    expect(canViewPrivateWish(personalWish, "user-b", "member")).toBe(false);

    expect(canManageWish(personalWish, "user-a", null)).toBe(true);
    expect(canManageWish(personalWish, "user-b", "owner")).toBe(false);
  });

  it("lets all workspace members view workspace wishes but limits management", () => {
    for (const role of ["owner", "admin", "member"] as const) {
      expect(canViewPrivateWish(workspaceWish, "someone", role)).toBe(true);
    }
    expect(canViewPrivateWish(workspaceWish, "outsider", null)).toBe(false);
    // Removed creator no longer reads workspace-scoped wishes.
    expect(canViewPrivateWish(workspaceWish, "user-b", null)).toBe(false);

    // Creator (still a member) can manage own workspace wish.
    expect(canManageWish(workspaceWish, "user-b", "member")).toBe(true);
    // Workspace Owner/Admin can manage another member's wish.
    expect(canManageWish(workspaceWish, "user-a", "owner")).toBe(true);
    expect(canManageWish(workspaceWish, "user-c", "admin")).toBe(true);
    // Plain member cannot manage someone else's wish.
    expect(canManageWish(workspaceWish, "user-c", "member")).toBe(false);
    // Non-member creator loses management rights on workspace wishes.
    expect(canManageWish(workspaceWish, "user-b", null)).toBe(false);
  });

  it("computes server-derived permission flags for UI hints", () => {
    expect(computeWishPermissions(personalWish, "user-a", null)).toEqual({
      canEdit: true,
      canChangeVisibility: true,
      canArchive: true,
    });
    expect(
      computeWishPermissions(
        { ...workspaceWish, status: "triage" },
        "user-b",
        "member",
      ),
    ).toEqual({ canEdit: true, canChangeVisibility: true, canArchive: false });
    const archived = {
      ...personalWish,
      status: "archived",
      archivedAt: new Date(),
    };
    expect(computeWishPermissions(archived, "user-a", null)).toEqual({
      canEdit: false,
      canChangeVisibility: false,
      canArchive: false,
    });
    expect(computeWishPermissions(personalWish, "user-z", null)).toEqual({
      canEdit: false,
      canChangeVisibility: false,
      canArchive: false,
    });
  });

  it("allows archive only from submitted in M2", () => {
    expect(canArchiveFromStatus("submitted")).toBe(true);
    for (const status of [
      "draft",
      "triage",
      "validating",
      "validated",
      "archived",
    ]) {
      expect(canArchiveFromStatus(status)).toBe(false);
    }
  });

  it("enforces public discoverability invariants", () => {
    const base = {
      visibility: "public",
      status: "submitted",
      archivedAt: null,
    };
    expect(isPubliclyDiscoverable(base)).toBe(true);
    expect(isPubliclyDiscoverable({ ...base, visibility: "private" })).toBe(
      false,
    );
    expect(isPubliclyDiscoverable({ ...base, status: "draft" })).toBe(false);
    expect(isPubliclyDiscoverable({ ...base, status: "archived" })).toBe(false);
    expect(isPubliclyDiscoverable({ ...base, archivedAt: new Date() })).toBe(
      false,
    );
  });
});
