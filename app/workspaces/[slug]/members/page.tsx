import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { MembersManager } from "@/components/workspace/members-manager";
import { AppError } from "@/lib/http/errors";
import { getActor } from "@/modules/auth/actor";
import { getWorkspaceMembersView } from "@/modules/workspace/application/workspace-service";

export const metadata: Metadata = {
  title: "工作区成员",
  robots: { index: false, follow: false },
};

export default async function WorkspaceMembersPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const actor = await getActor();
  if (!actor) {
    redirect(
      `/sign-in?callbackUrl=${encodeURIComponent(`/workspaces/${slug}/members`)}`,
    );
  }

  let view;
  try {
    view = await getWorkspaceMembersView(actor, slug);
  } catch (error) {
    if (error instanceof AppError && error.code === "WORKSPACE_NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  return (
    <WorkspaceShell
      actor={actor}
      workspace={view.workspace}
      currentRole={view.currentRole}
      active="members"
    >
      <div className="max-w-3xl">
        <p className="text-xs font-semibold tracking-[0.15em] text-green">
          MEMBERS &amp; ROLES
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
          成员与角色
        </h1>
        <p className="mt-4 text-[15px] leading-7 text-muted">
          邀请、角色调整、移除与所有权转移均由服务端策略判断，并在同一事务中写入审计。界面根据你的角色显示可用操作，但隐藏按钮本身不承担授权。
        </p>
      </div>

      <div className="mt-8">
        <MembersManager
          actorId={actor.id}
          currentRole={view.currentRole}
          workspaceSlug={view.workspace.slug}
          members={view.members}
          invitations={view.invitations}
        />
      </div>
    </WorkspaceShell>
  );
}
