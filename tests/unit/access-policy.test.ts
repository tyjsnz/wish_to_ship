import { describe, expect, it } from "vitest";

import {
  canChangeMemberRole,
  canInvite,
  canRemoveMember,
  canRevokeInvitation,
  canTransferOwnership,
  canViewInvitations,
  isWorkspaceRole,
  wouldRemoveLastOwner,
} from "@/modules/access/policy";

describe("workspace role policy", () => {
  it("recognizes only the three accepted workspace roles", () => {
    expect(["owner", "admin", "member"].every(isWorkspaceRole)).toBe(true);
    expect(isWorkspaceRole("superadmin")).toBe(false);
    expect(isWorkspaceRole("platform_admin")).toBe(false);
  });

  it("allows only owners to invite admins and admins to invite members", () => {
    expect(canInvite("owner", "admin")).toBe(true);
    expect(canInvite("owner", "member")).toBe(true);
    expect(canInvite("admin", "member")).toBe(true);
    expect(canInvite("admin", "admin")).toBe(false);
    expect(canInvite("member", "member")).toBe(false);
    expect(canInvite("member", "admin")).toBe(false);
  });

  it("limits invitation visibility and revocation by role", () => {
    expect(canViewInvitations("owner")).toBe(true);
    expect(canViewInvitations("admin")).toBe(true);
    expect(canViewInvitations("member")).toBe(false);

    expect(canRevokeInvitation("owner", "admin")).toBe(true);
    expect(canRevokeInvitation("admin", "member")).toBe(true);
    expect(canRevokeInvitation("admin", "admin")).toBe(false);
    expect(canRevokeInvitation("member", "member")).toBe(false);
  });

  it("allows only an owner to change a non-owner role", () => {
    expect(canChangeMemberRole("owner", "member", "admin")).toBe(true);
    expect(canChangeMemberRole("owner", "admin", "member")).toBe(true);
    expect(canChangeMemberRole("owner", "owner", "admin")).toBe(false);
    expect(canChangeMemberRole("admin", "member", "admin")).toBe(false);
    expect(canChangeMemberRole("admin", "member", "member")).toBe(false);
    expect(canChangeMemberRole("member", "member", "admin")).toBe(false);
  });

  it("never lets any role remove the owner", () => {
    expect(canRemoveMember("owner", "owner")).toBe(false);
    expect(canRemoveMember("admin", "owner")).toBe(false);
    expect(canRemoveMember("member", "owner")).toBe(false);
  });

  it("lets owners remove admins/members and admins remove only members", () => {
    expect(canRemoveMember("owner", "admin")).toBe(true);
    expect(canRemoveMember("owner", "member")).toBe(true);
    expect(canRemoveMember("admin", "admin")).toBe(false);
    expect(canRemoveMember("admin", "member")).toBe(true);
    expect(canRemoveMember("member", "member")).toBe(false);
  });

  it("permits only an owner to transfer ownership", () => {
    expect(canTransferOwnership("owner")).toBe(true);
    expect(canTransferOwnership("admin")).toBe(false);
    expect(canTransferOwnership("member")).toBe(false);
  });

  it("identifies the last-owner protection case", () => {
    expect(wouldRemoveLastOwner(1, "owner")).toBe(true);
    expect(wouldRemoveLastOwner(0, "owner")).toBe(true);
    expect(wouldRemoveLastOwner(2, "owner")).toBe(false);
    expect(wouldRemoveLastOwner(1, "admin")).toBe(false);
  });
});
