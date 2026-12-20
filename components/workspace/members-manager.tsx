"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Crown, MailPlus, ShieldCheck, Trash2, UserRound } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  fieldErrorClassName,
  fieldHintClassName,
  inputClassName,
  labelClassName,
  selectClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";
import { formatUtcDate } from "@/lib/ui/format";
import {
  canChangeMemberRole,
  canInvite,
  canRemoveMember,
  canRevokeInvitation,
  canTransferOwnership,
  WORKSPACE_ROLE_LABELS,
  type MemberRole,
  type WorkspaceRole,
} from "@/modules/access/policy";
import type {
  CreatedInvitationView,
  PendingInvitationView,
  WorkspaceMemberView,
} from "@/modules/workspace/dto";

function roleBadgeVariant(role: WorkspaceRole) {
  return role === "owner" ? "green" : role === "admin" ? "lime" : "neutral";
}

const ROLE_ICONS = {
  owner: Crown,
  admin: ShieldCheck,
  member: UserRound,
} as const;

export function MembersManager({
  actorId,
  currentRole,
  workspaceSlug,
  members,
  invitations,
}: {
  actorId: string;
  currentRole: WorkspaceRole;
  workspaceSlug: string;
  members: WorkspaceMemberView[];
  invitations: PendingInvitationView[];
}) {
  const router = useRouter();
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<MemberRole>("member");
  const [invitePending, setInvitePending] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteFieldErrors, setInviteFieldErrors] = useState<
    Record<string, string[]>
  >({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const canManage = currentRole === "owner" || currentRole === "admin";

  const reportSuccess = (message: string) => {
    setActionError(null);
    setActionSuccess(message);
  };
  const reportError = (message: string) => {
    setActionSuccess(null);
    setActionError(message);
  };

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInvitePending(true);
    setInviteError(null);
    setInviteFieldErrors({});
    setActionError(null);
    setActionSuccess(null);

    try {
      const response = await apiRequest<{
        invitation: CreatedInvitationView;
      }>(`/api/v1/workspaces/${workspaceSlug}/invitations`, {
        method: "POST",
        body: { email: inviteEmail.trim(), role: inviteRole },
      });
      setInviteEmail("");
      setInviteRole("member");
      setActionSuccess(
        `已向 ${response.invitation.invitedEmail} 发送 ${WORKSPACE_ROLE_LABELS[response.invitation.role]} 邀请。`,
      );
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        setInviteFieldErrors(caught.fields);
      }
      setInviteError(messageFromClientError(caught));
      if (
        caught instanceof ApiClientError &&
        caught.code === "INVITATION_EMAIL_DELIVERY_FAILED"
      ) {
        router.refresh();
      }
    } finally {
      setInvitePending(false);
    }
  }

  async function handleRevoke(invitation: PendingInvitationView) {
    if (!window.confirm(`确定撤销发给 ${invitation.invitedEmail} 的邀请？`)) {
      return;
    }
    setRevokingId(invitation.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await apiRequest(
        `/api/v1/workspaces/${workspaceSlug}/invitations/${invitation.id}/revoke`,
        { method: "POST", body: {} },
      );
      reportSuccess(`已撤销发给 ${invitation.invitedEmail} 的邀请。`);
      router.refresh();
    } catch (caught) {
      reportError(messageFromClientError(caught));
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="space-y-8">
      {actionError ? <Notice tone="error">{actionError}</Notice> : null}
      {actionSuccess ? <Notice tone="success">{actionSuccess}</Notice> : null}

      {!canManage ? (
        <Notice tone="info">
          当前是 Member
          只读视图。你可以查看工作区成员，但不能邀请、调整角色、移除成员或转移所有权。
        </Notice>
      ) : null}

      {canManage ? (
        <section
          aria-labelledby="invite-member-title"
          className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-green-soft text-green">
              <MailPlus aria-hidden="true" size={19} />
            </span>
            <div>
              <h2 id="invite-member-title" className="text-lg font-bold">
                邀请成员
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted">
                对方必须使用邀请邮箱登录后才能接受。邮件链接只使用一次，数据库只保存
                Token 哈希。
              </p>
            </div>
          </div>

          {inviteError ? (
            <Notice tone="error" className="mt-4">
              {inviteError}
            </Notice>
          ) : null}

          <form
            onSubmit={handleInvite}
            className="mt-5 grid gap-4 sm:grid-cols-[1fr_170px_auto] sm:items-end"
          >
            <div>
              <label htmlFor="invite-email" className={labelClassName}>
                邮箱地址
              </label>
              <input
                id="invite-email"
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="off"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                className={inputClassName}
                aria-invalid={Boolean(inviteFieldErrors.email)}
                aria-describedby={
                  inviteFieldErrors.email ? "invite-email-error" : undefined
                }
                placeholder="teammate@example.com"
              />
              {inviteFieldErrors.email ? (
                <p id="invite-email-error" className={fieldErrorClassName}>
                  {inviteFieldErrors.email[0]}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="invite-role" className={labelClassName}>
                初始角色
              </label>
              <select
                id="invite-role"
                name="role"
                value={inviteRole}
                onChange={(event) =>
                  setInviteRole(event.target.value as MemberRole)
                }
                disabled={!canInvite(currentRole, "admin")}
                className={selectClassName}
                aria-describedby="invite-role-hint"
              >
                <option value="member">Member</option>
                {canInvite(currentRole, "admin") ? (
                  <option value="admin">Admin</option>
                ) : null}
              </select>
              <p id="invite-role-hint" className={fieldHintClassName}>
                {currentRole === "owner"
                  ? "Owner 可邀请 Admin 或 Member。"
                  : "Admin 只能邀请 Member。"}
              </p>
            </div>
            <Button type="submit" disabled={invitePending} className="sm:mb-6">
              {invitePending ? "发送中…" : "发送邀请"}
            </Button>
          </form>
        </section>
      ) : null}

      <section aria-labelledby="members-list-title">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="members-list-title" className="text-lg font-bold">
            工作区成员
          </h2>
          <span className="text-sm text-muted">共 {members.length} 人</span>
        </div>
        <ul className="space-y-3">
          {members.map((member) => (
            <MemberRow
              key={`${member.userId}-${member.role}`}
              member={member}
              actorId={actorId}
              currentRole={currentRole}
              workspaceSlug={workspaceSlug}
              onSuccess={reportSuccess}
              onError={reportError}
            />
          ))}
        </ul>
      </section>

      {canManage ? (
        <section aria-labelledby="pending-invitations-title">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="pending-invitations-title" className="text-lg font-bold">
              待处理邀请
            </h2>
            <span className="text-sm text-muted">
              共 {invitations.length} 条
            </span>
          </div>
          {invitations.length === 0 ? (
            <div className="rounded-[20px] border border-dashed border-line bg-white/70 px-5 py-7 text-center text-sm text-muted">
              当前没有未过期的待处理邀请。
            </div>
          ) : (
            <ul className="divide-y divide-line rounded-[20px] border border-line bg-white">
              {invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold">
                        {invitation.invitedEmail}
                      </p>
                      <Badge variant={roleBadgeVariant(invitation.role)}>
                        {WORKSPACE_ROLE_LABELS[invitation.role]}
                      </Badge>
                      <Badge variant="neutral">待接受</Badge>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-muted">
                      由 {invitation.invitedByName} 邀请 · 有效期至{" "}
                      <time dateTime={invitation.expiresAt}>
                        {formatUtcDate(invitation.expiresAt)}（UTC）
                      </time>
                    </p>
                  </div>
                  {canRevokeInvitation(currentRole, invitation.role) ? (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={revokingId === invitation.id}
                      onClick={() => void handleRevoke(invitation)}
                      className="shrink-0"
                    >
                      <Trash2 aria-hidden="true" size={16} />
                      {revokingId === invitation.id ? "撤销中…" : "撤销邀请"}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted">
                      仅 Owner 可撤销此角色的邀请
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}

function MemberRow({
  member,
  actorId,
  currentRole,
  workspaceSlug,
  onSuccess,
  onError,
}: {
  member: WorkspaceMemberView;
  actorId: string;
  currentRole: WorkspaceRole;
  workspaceSlug: string;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}) {
  const router = useRouter();
  const RoleIcon = ROLE_ICONS[member.role];
  const selectableRole: MemberRole =
    member.role === "admin" ? "admin" : "member";
  const [selectedRole, setSelectedRole] = useState<MemberRole>(selectableRole);
  const [pendingAction, setPendingAction] = useState<
    "role" | "remove" | "transfer" | null
  >(null);
  const canChange =
    canChangeMemberRole(currentRole, member.role, selectedRole) &&
    member.role !== "owner";
  const canRemove = canRemoveMember(currentRole, member.role);
  const canTransfer =
    canTransferOwnership(currentRole) &&
    member.role !== "owner" &&
    member.userId !== actorId;
  const hasActions = canChange || canRemove || canTransfer;

  async function changeRole() {
    setPendingAction("role");
    onError("");
    try {
      await apiRequest<{ member: WorkspaceMemberView }>(
        `/api/v1/workspaces/${workspaceSlug}/members/${member.userId}`,
        {
          method: "PATCH",
          body: { role: selectedRole },
        },
      );
      onSuccess(
        `已将 ${member.displayName} 调整为 ${WORKSPACE_ROLE_LABELS[selectedRole]}。`,
      );
      router.refresh();
    } catch (caught) {
      onError(messageFromClientError(caught));
    } finally {
      setPendingAction(null);
    }
  }

  async function removeMember() {
    if (!window.confirm(`确定将 ${member.displayName} 移出工作区？`)) {
      return;
    }
    setPendingAction("remove");
    try {
      await apiRequest(
        `/api/v1/workspaces/${workspaceSlug}/members/${member.userId}`,
        { method: "DELETE", body: {} },
      );
      onSuccess(`已将 ${member.displayName} 移出工作区。`);
      router.refresh();
    } catch (caught) {
      onError(messageFromClientError(caught));
    } finally {
      setPendingAction(null);
    }
  }

  async function transferOwnership() {
    if (
      !window.confirm(
        `确定把工作区所有权转移给 ${member.displayName}？转移后你会成为 Admin，只有对方可以再次转移所有权。`,
      )
    ) {
      return;
    }
    setPendingAction("transfer");
    try {
      await apiRequest<{ ownerUserId: string }>(
        `/api/v1/workspaces/${workspaceSlug}/transfer-ownership`,
        { method: "POST", body: { userId: member.userId } },
      );
      onSuccess(`已将工作区所有权转移给 ${member.displayName}。`);
      router.refresh();
    } catch (caught) {
      onError(messageFromClientError(caught));
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <li className="rounded-[20px] border border-line bg-white p-4 sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-paper text-green">
            <RoleIcon aria-hidden="true" size={20} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-bold">{member.displayName}</h3>
              <Badge variant={roleBadgeVariant(member.role)}>
                {WORKSPACE_ROLE_LABELS[member.role]}
              </Badge>
              {member.userId === actorId ? (
                <Badge variant="neutral">你</Badge>
              ) : null}
            </div>
            <p className="mt-1 truncate text-sm text-muted">{member.email}</p>
            <p className="mt-1 text-xs text-muted">
              加入于{" "}
              <time dateTime={member.joinedAt}>
                {formatUtcDate(member.joinedAt)}
              </time>
            </p>
          </div>
        </div>

        {hasActions ? (
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            {canChange ? (
              <div className="flex items-center gap-2">
                <label htmlFor={`role-${member.userId}`} className="sr-only">
                  调整 {member.displayName} 的角色
                </label>
                <select
                  id={`role-${member.userId}`}
                  value={selectedRole}
                  onChange={(event) =>
                    setSelectedRole(event.target.value as MemberRole)
                  }
                  className={`${selectClassName} w-32`}
                  disabled={pendingAction !== null}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={
                    pendingAction !== null || selectedRole === member.role
                  }
                  onClick={() => void changeRole()}
                >
                  {pendingAction === "role" ? "保存中…" : "更新角色"}
                </Button>
              </div>
            ) : null}
            {canTransfer ? (
              <Button
                type="button"
                variant="secondary"
                disabled={pendingAction !== null}
                onClick={() => void transferOwnership()}
              >
                <Crown aria-hidden="true" size={16} />
                {pendingAction === "transfer" ? "转移中…" : "转移所有权"}
              </Button>
            ) : null}
            {canRemove ? (
              <Button
                type="button"
                variant="ghost"
                disabled={pendingAction !== null}
                onClick={() => void removeMember()}
                className="text-red-700 hover:bg-red-50"
              >
                <Trash2 aria-hidden="true" size={16} />
                {pendingAction === "remove" ? "移除中…" : "移除"}
              </Button>
            ) : null}
          </div>
        ) : (
          <span className="text-xs text-muted">
            {member.role === "owner"
              ? "所有权只能通过显式转移变更"
              : "你的角色不能管理该成员"}
          </span>
        )}
      </div>
    </li>
  );
}
