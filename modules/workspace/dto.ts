import type { InvitableRole, WorkspaceRole } from "@/modules/access/policy";

export interface WorkspaceView {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  visibility: "private" | "public";
  role: WorkspaceRole;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceOverviewView extends WorkspaceView {
  pendingInvitationCount: number | null;
}

export interface WorkspaceMemberView {
  userId: string;
  displayName: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface PendingInvitationView {
  id: string;
  invitedEmail: string;
  role: InvitableRole;
  status: "pending";
  expiresAt: string;
  createdAt: string;
  invitedByName: string;
}

export interface WorkspaceMembersView {
  workspace: {
    id: string;
    slug: string;
    name: string;
  };
  currentRole: WorkspaceRole;
  members: WorkspaceMemberView[];
  invitations: PendingInvitationView[];
}

export interface CreatedInvitationView extends PendingInvitationView {
  delivery: "sent";
}

export interface InvitationPreviewView {
  workspaceName: string;
  role: InvitableRole;
  expiresAt: string;
}

export interface AcceptedInvitationView {
  workspaceSlug: string;
  workspaceName: string;
  role: InvitableRole;
}
