import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowRight,
  Clock3,
  EyeOff,
  FileText,
  FlaskConical,
  MessageSquarePlus,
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
import {
  countActiveWorkspaceWishes,
  countWorkspaceValidationWishes,
} from "@/modules/wish/application/wish-queries";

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
  // 2026-12-30 M2: real non-archived wish count scoped to this workspace and member.
  const [activeWishCount, validationCounts] = await Promise.all([
    countActiveWorkspaceWishes(workspace.id, actor.id),
    countWorkspaceValidationWishes(workspace.id, actor.id),
  ]);
  const moduleCards: ReadonlyArray<{
    title: string;
    milestone: string;
    description: string;
    icon: typeof FlaskConical;
    href: string | null;
  }> = [
    {
      title: "证据、分诊与机会评估",
      milestone: "已开放",
      description:
        "在需求详情页提交样本、访谈、试用意愿与工作流数据等证据，经人工核验后按受控状态逐步推进，并填写五维机会评估。",
      icon: FlaskConical,
      href: `/wishes?workspaceSlug=${encodeURIComponent(workspace.slug)}`,
    },
    {
      title: "Brief 与建造承接",
      milestone: "已开放",
      description:
        "在需求管理页起草、确认与发布 Brief，公开后进入建造机会；负责人可审核承接申请，接受后创建建造项目并自动进入建造中。",
      icon: Rocket,
      href: `/wishes?workspaceSlug=${encodeURIComponent(workspace.slug)}`,
    },
    {
      title: "交付与采用反馈",
      milestone: "M5",
      description:
        "交付物提交、授权试用反馈与「已采用」判定尚未实现；通知随后续里程碑一并补齐。",
      icon: FileText,
      href: null,
    },
  ];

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
              "这个工作区还没有填写简介。你可以先提交工作区需求，或在需求详情页补充证据并推进验证。"}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <Link
            href={`/wishes?workspaceSlug=${encodeURIComponent(workspace.slug)}`}
            className={`${buttonVariants({ variant: "secondary" })} shrink-0`}
          >
            工作区需求
            <ArrowRight aria-hidden="true" size={16} />
          </Link>
          <Link
            href={`/workspaces/${workspace.slug}/members`}
            className={`${buttonVariants({ variant: "secondary" })} shrink-0`}
          >
            <Users aria-hidden="true" size={17} />
            查看成员
          </Link>
        </div>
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
        <div className="rounded-[20px] border border-line bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-muted">未归档需求</p>
            <MessageSquarePlus
              aria-hidden="true"
              size={19}
              className="text-green"
            />
          </div>
          <p className="mt-4 font-mono text-4xl font-bold tracking-tight">
            {activeWishCount}
          </p>
          <p className="mt-2 text-xs leading-5 text-muted">
            来自数据库中属于本工作区且未归档的真实需求（含公开与私有）。
          </p>
          <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold">
            <Link
              href={`/wishes?workspaceSlug=${encodeURIComponent(workspace.slug)}`}
              className="text-green hover:underline"
            >
              查看工作区需求
            </Link>
            <Link
              href={`/submit?workspaceSlug=${encodeURIComponent(workspace.slug)}`}
              className="text-green hover:underline"
            >
              提交工作区需求
            </Link>
          </div>
        </div>
        <div className="rounded-[20px] border border-line bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-muted">验证进展</p>
            <FlaskConical aria-hidden="true" size={19} className="text-green" />
          </div>
          <p className="mt-4 flex items-baseline gap-2 font-mono text-4xl font-bold tracking-tight">
            {validationCounts.validated}
            <span className="text-sm font-semibold text-muted">
              已验证 / {validationCounts.validating} 验证中
            </span>
          </p>
          <p className="mt-2 text-xs leading-5 text-muted">
            来自本工作区仍在流程中需求的真实现状；打开任一需求详情即可补充证据、推进状态或填写评估。
          </p>
          <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold">
            <Link
              href={`/wishes?workspaceSlug=${encodeURIComponent(workspace.slug)}&status=validating`}
              className="text-green hover:underline"
            >
              查看验证中需求
            </Link>
            <Link
              href={`/wishes?workspaceSlug=${encodeURIComponent(workspace.slug)}&status=validated`}
              className="text-green hover:underline"
            >
              查看已验证需求
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="next-modules-title" className="mt-10">
        <p className="text-xs font-semibold tracking-[0.15em] text-green">
          能力边界
        </p>
        <h2
          id="next-modules-title"
          className="mt-2 text-2xl font-bold tracking-[-0.025em]"
        >
          验证已开放，Brief 与建造按里程碑推进
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">
          当前页面只展示真实的成员关系、角色能力与需求计数。「证据、分诊与机会评估」已在需求详情页可用；下面标注后续里程碑的模块尚未开放，因此只展示说明卡片，不提供占位按钮。
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {moduleCards.map((module) => {
            const Icon = module.icon;
            const isOpen = module.href !== null;
            return (
              <article
                key={module.title}
                className={`rounded-[20px] border p-5 ${
                  isOpen
                    ? "border-line bg-white"
                    : "border-dashed border-line bg-white/70"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`grid size-10 place-items-center rounded-xl ${
                      isOpen
                        ? "bg-green-soft text-green"
                        : "bg-paper text-muted"
                    }`}
                  >
                    <Icon aria-hidden="true" size={19} />
                  </span>
                  <Badge variant={isOpen ? "green" : "neutral"}>
                    {module.milestone}
                  </Badge>
                </div>
                <h3 className="mt-5 font-bold">{module.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">
                  {module.description}
                </p>
                {module.href ? (
                  <Link
                    href={module.href}
                    className="mt-4 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-green hover:underline"
                  >
                    进入工作区需求
                    <ArrowRight aria-hidden="true" size={14} />
                  </Link>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>
    </WorkspaceShell>
  );
}
