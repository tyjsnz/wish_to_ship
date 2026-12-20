export const WORKSPACE_ROLES = ["owner", "admin", "member"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const INVITABLE_ROLES = ["admin", "member"] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export const MEMBER_ROLES = ["admin", "member"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const WORKSPACE_ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

export function isWorkspaceRole(value: string): value is WorkspaceRole {
  return (WORKSPACE_ROLES as readonly string[]).includes(value);
}

export function isInvitableRole(value: string): value is InvitableRole {
  return (INVITABLE_ROLES as readonly string[]).includes(value);
}

export function canViewInvitations(actorRole: WorkspaceRole): boolean {
  return actorRole === "owner" || actorRole === "admin";
}

export function canInvite(
  actorRole: WorkspaceRole,
  invitedRole: InvitableRole,
): boolean {
  if (actorRole === "owner") {
    return true;
  }
  return actorRole === "admin" && invitedRole === "member";
}

export function canRevokeInvitation(
  actorRole: WorkspaceRole,
  invitedRole: InvitableRole,
): boolean {
  if (actorRole === "owner") {
    return true;
  }
  return actorRole === "admin" && invitedRole === "member";
}

export function canChangeMemberRole(
  actorRole: WorkspaceRole,
  targetRole: WorkspaceRole,
  nextRole: MemberRole,
): boolean {
  return (
    actorRole === "owner" &&
    targetRole !== "owner" &&
    (MEMBER_ROLES as readonly string[]).includes(nextRole)
  );
}

export function canRemoveMember(
  actorRole: WorkspaceRole,
  targetRole: WorkspaceRole,
): boolean {
  if (actorRole === "owner") {
    return targetRole !== "owner";
  }
  return actorRole === "admin" && targetRole === "member";
}

export function canTransferOwnership(actorRole: WorkspaceRole): boolean {
  return actorRole === "owner";
}

export function wouldRemoveLastOwner(
  ownerCount: number,
  targetRole: WorkspaceRole,
): boolean {
  return targetRole === "owner" && ownerCount <= 1;
}
