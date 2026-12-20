import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowRight,
  Clock3,
  EyeOff,
  FileText,
  FlaskConical,
  Rocket,
  ShieldCheck,
  Users,
} from "lucide-react";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { AppError } from "@/lib/http/errors";
import {
  WORKSPACE_ROLE_LABELS,
  canViewInvitations,
} from "@/modules/access/policy";
import { getActor } from "@/modules/auth/actor";
import { getWorkspaceOverview } from "@/modules/workspace/application/workspace-service";

export const metadata: Metadata = {
  title: "工作区概览",
  robots: { index: false, follow: false },
};

export default async function WorkspaceOverviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const actor = await getActor();
  if (!actor) {
    redirect(
      `/sign-in?callbackUrl=${encodeURIComponent(`/workspaces/${slug}`)}`,
    );
  }

  let workspace;
  try {
    workspace = await getWorkspaceOverview(actor, slug);
  } catch (error) {
    if (error instanceof AppError && error.code === "WORKSPACE_NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  const managesInvitations = canViewInvitations(workspace.role);
  const futureModules = [
    {
      title: "需求与证据",
      milestone: "M2–M3",
      description:
        "结构化需求、公开/私有可见性、证据类型与人工验证会在后续里程碑接入。",
      icon: FlaskConical,
    },
    {
      title: "Brief 与建造",
      milestone: "M4–M5",
      description:
        "人工确认的 Brief、公开建造机会、申请/项目、交付与试用反馈尚未实现。",
      icon: Rocket,
    },
    {
      title: "通知与反馈",
      milestone: "M4–M5",
      description:
        "站内通知、交付审核与采用反馈将按依赖顺序推进，不用占位按钮冒充能力。",
      icon: FileText,
    },
  ] as const;

  return (
    <WorkspaceShell
      actor={actor}
      workspace={workspace}
      currentRole={workspace.role}
      active="overview"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="green">
              {WORKSPACE_ROLE_LABELS[workspace.role]}
            </Badge>
            <Badge variant="neutral">
              <EyeOff aria-hidden="true" size={13} className="mr-1" />
              私有工作区
            </Badge>
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-[-0.035em] break-words sm:text-4xl">
            {workspace.name}
          </h1>
          <p className="mt-1.5 font-mono text-xs text-muted">
            /workspaces/{workspace.slug}
          </p>
          <p className="mt-4 max-w-2xl text-[15px] leading-7 text-muted">
            {workspace.description ??
              "这个工作区还没有填写简介。你可以先从成员与角色开始，后续里程碑再接入需求验证。"}
          </p>
        </div>
        <Link
          href={`/workspaces/${workspace.slug}/members`}
          className={`${buttonVariants({ variant: "secondary" })} shrink-0`}
        >
          <Users aria-hidden="true" size={17} />
          查看成员
          <ArrowRight aria-hidden="true" size={16} />
        </Link>
      </div>

      <section
        aria-label="工作区真实概况"
        className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <div className="rounded-[20px] border border-line bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-muted">当前成员</p>
            <Users aria-hidden="true" size={19} className="text-green" />
          </div>
          <p className="mt-4 font-mono text-4xl font-bold tracking-tight">
            {workspace.memberCount}
          </p>
          <p className="mt-2 text-xs leading-5 text-muted">
            来自真实的工作区成员关系。
          </p>
        </div>
        <div className="rounded-[20px] border border-line bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-muted">你的角色</p>
            <ShieldCheck aria-hidden="true" size={19} className="text-green" />
          </div>
          <p className="mt-4 text-2xl font-bold">
            {WORKSPACE_ROLE_LABELS[workspace.role]}
          </p>
          <p className="mt-2 text-xs leading-5 text-muted">
            {workspace.role === "owner"
              ? "可管理管理员与一般成员，并可显式转移所有权。"
              : workspace.role === "admin"
                ? "可邀请和移除一般成员；不能管理 Owner 或其他 Admin。"
                : "可查看工作区与成员；不能邀请、改角色或移除成员。"}
          </p>
        </div>
        {managesInvitations && workspace.pendingInvitationCount !== null ? (
          <div className="rounded-[20px] border border-line bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-muted">待接受邀请</p>
              <Clock3 aria-hidden="true" size={19} className="text-green" />
            </div>
            <p className="mt-4 font-mono text-4xl font-bold tracking-tight">
              {workspace.pendingInvitationCount}
            </p>
            <p className="mt-2 text-xs leading-5 text-muted">
              仅统计未过期的 pending 邀请。
            </p>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="next-modules-title" className="mt-10">
        <p className="text-xs font-semibold tracking-[0.15em] text-green">
          M1 BOUNDARY
        </p>
        <h2
          id="next-modules-title"
          className="mt-2 text-2xl font-bold tracking-[-0.025em]"
        >
          这个里程碑先做好身份、工作区与权限
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">
          当前页面只展示真实的成员关系与角色能力。下面这些模块尚未开放，所以使用不可操作的说明卡片。
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {futureModules.map((module) => {
            const Icon = module.icon;
            return (
              <article
                key={module.title}
                className="rounded-[20px] border border-dashed border-line bg-white/70 p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-paper text-muted">
                    <Icon aria-hidden="true" size={19} />
                  </span>
                  <Badge variant="neutral">{module.milestone}</Badge>
                </div>
                <h3 className="mt-5 font-bold">{module.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">
                  {module.description}
                </p>
              </article>
            );
          })}
        </div>
      </section>
    </WorkspaceShell>
  );
}
