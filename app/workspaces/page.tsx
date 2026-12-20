import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Building2, Users } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { CreateWorkspaceForm } from "@/components/workspace/create-workspace-form";
import { WORKSPACE_ROLE_LABELS } from "@/modules/access/policy";
import { getActor } from "@/modules/auth/actor";
import { listWorkspacesForActor } from "@/modules/workspace/application/workspace-service";

export const metadata: Metadata = {
  title: "我的工作区",
  robots: { index: false, follow: false },
};

export default async function WorkspacesPage() {
  const actor = await getActor();
  if (!actor) {
    redirect(`/sign-in?callbackUrl=${encodeURIComponent("/workspaces")}`);
  }

  const workspaces = await listWorkspacesForActor(actor);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />
      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-12"
      >
        <div className="max-w-3xl">
          <p className="text-xs font-semibold tracking-[0.15em] text-green">
            TEAM WORKSPACE
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            我的工作区
          </h1>
          <p className="mt-4 text-[15px] leading-7 text-muted">
            {actor.displayName}
            ，这里只列出你当前所属的私有工作区。你看到的成员和管理操作由服务端角色决定。
          </p>
        </div>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <section aria-labelledby="joined-workspaces-title">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="joined-workspaces-title" className="text-lg font-bold">
                已加入的工作区
              </h2>
              <span className="text-sm text-muted">
                共 {workspaces.length} 个
              </span>
            </div>

            {workspaces.length === 0 ? (
              <div className="rounded-[22px] border border-dashed border-line bg-white p-8 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-green-soft text-green">
                  <Building2 aria-hidden="true" size={23} />
                </span>
                <h3 className="mt-4 text-lg font-bold">还没有工作区</h3>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
                  在右侧创建第一个工作区，或打开管理员发给你的邀请邮件。
                </p>
              </div>
            ) : (
              <ul className="space-y-3">
                {workspaces.map((workspace) => (
                  <li key={workspace.id}>
                    <Link
                      href={`/workspaces/${workspace.slug}`}
                      className="group block rounded-[20px] border border-line bg-white p-5 transition-colors hover:border-green/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green sm:p-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-lg font-bold">
                            {workspace.name}
                          </h3>
                          <p className="mt-0.5 font-mono text-xs text-muted">
                            /workspaces/{workspace.slug}
                          </p>
                        </div>
                        <Badge variant="green">
                          {WORKSPACE_ROLE_LABELS[workspace.role]}
                        </Badge>
                      </div>
                      <p className="mt-3 line-clamp-2 text-sm leading-6 text-muted">
                        {workspace.description ?? "这个工作区还没有填写简介。"}
                      </p>
                      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4 text-sm">
                        <span className="inline-flex items-center gap-1.5 text-muted">
                          <Users aria-hidden="true" size={16} />
                          {workspace.memberCount} 名成员
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-green">
                          进入概览
                          <ArrowRight
                            aria-hidden="true"
                            size={16}
                            className="transition-transform group-hover:translate-x-0.5"
                          />
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <CreateWorkspaceForm />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
