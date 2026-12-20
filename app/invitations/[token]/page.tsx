import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, MailWarning, ShieldCheck } from "lucide-react";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { AcceptInvitationButton } from "@/components/workspace/accept-invitation-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { AppError } from "@/lib/http/errors";
import { formatUtcDate } from "@/lib/ui/format";
import { WORKSPACE_ROLE_LABELS } from "@/modules/access/policy";
import { getActor } from "@/modules/auth/actor";
import { getInvitationPreview } from "@/modules/workspace/application/invitation-service";
import type { InvitationPreviewView } from "@/modules/workspace/dto";

export const metadata: Metadata = {
  title: "接受工作区邀请",
  robots: { index: false, follow: false },
};

interface InvitationProblem {
  title: string;
  message: string;
  needsAccountSwitch?: boolean;
}

function problemFromError(error: AppError): InvitationProblem | null {
  switch (error.code) {
    case "INVITATION_EMAIL_MISMATCH":
      return {
        title: "当前账号不是被邀请的邮箱",
        message:
          "这份邀请属于另一个邮箱。请退出当前账号，再用收到邀请的邮箱登录后打开邀请链接。",
        needsAccountSwitch: true,
      };
    case "INVITATION_EXPIRED":
      return {
        title: "这份邀请已过期",
        message: "请联系工作区管理员重新发送邀请。过期的链接不能继续接受。",
      };
    case "INVITATION_NOT_PENDING":
      return {
        title: "这份邀请已经处理过",
        message:
          "邀请只能使用一次；它可能已被接受或已被管理员撤销。你可以返回工作区列表查看自己当前所属的工作区。",
      };
    default:
      return null;
  }
}

export default async function InvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const actor = await getActor();
  const returnPath = `/invitations/${encodeURIComponent(token)}`;

  if (!actor) {
    return (
      <InvitationFrame actor={null}>
        <Badge variant="green">工作区邀请</Badge>
        <h1 className="mt-5 text-3xl font-bold tracking-[-0.035em]">
          先登录，再接受邀请
        </h1>
        <p className="mt-4 text-[15px] leading-7 text-muted">
          接受邀请必须已经登录，并且登录邮箱要与邀请邮箱一致。登录完成后会回到这里继续确认。
        </p>
        <Link
          href={`/sign-in?callbackUrl=${encodeURIComponent(returnPath)}`}
          className={`${buttonVariants({ variant: "primary" })} mt-7`}
        >
          使用邀请邮箱登录
          <ArrowRight aria-hidden="true" size={17} />
        </Link>
      </InvitationFrame>
    );
  }

  let preview: InvitationPreviewView | null = null;
  let problem: InvitationProblem | null = null;
  try {
    preview = await getInvitationPreview(actor, token);
  } catch (error) {
    if (error instanceof AppError) {
      if (error.code === "INVITATION_NOT_FOUND") {
        notFound();
      }
      problem = problemFromError(error);
      if (!problem) {
        throw error;
      }
    } else {
      throw error;
    }
  }

  if (problem) {
    return (
      <InvitationFrame actor={actor}>
        <span className="inline-grid size-12 place-items-center rounded-2xl bg-amber text-ink">
          <MailWarning aria-hidden="true" size={23} />
        </span>
        <h1 className="mt-5 text-3xl font-bold tracking-[-0.035em]">
          {problem.title}
        </h1>
        <p className="mt-4 text-[15px] leading-7 text-muted">
          {problem.message}
        </p>
        <Notice tone="info" className="mt-5">
          当前登录账号：{actor.email}
        </Notice>
        <div className="mt-7 flex flex-wrap gap-3">
          {problem.needsAccountSwitch ? (
            <SignOutButton
              redirectTo={returnPath}
              label="退出并切换账号"
              className={buttonVariants({ variant: "primary" })}
            />
          ) : null}
          <Link
            href="/workspaces"
            className={buttonVariants({ variant: "secondary" })}
          >
            查看我的工作区
          </Link>
        </div>
      </InvitationFrame>
    );
  }

  if (!preview) {
    notFound();
  }

  return (
    <InvitationFrame actor={actor}>
      <span className="inline-grid size-12 place-items-center rounded-2xl bg-green-soft text-green">
        <ShieldCheck aria-hidden="true" size={24} />
      </span>
      <Badge variant="green" className="mt-5">
        待接受 · {WORKSPACE_ROLE_LABELS[preview.role]}
      </Badge>
      <h1 className="mt-4 text-3xl font-bold tracking-[-0.035em] break-words">
        加入「{preview.workspaceName}」
      </h1>
      <p className="mt-4 text-[15px] leading-7 text-muted">
        你将作为 <strong>{WORKSPACE_ROLE_LABELS[preview.role]}</strong>{" "}
        加入这个工作区。接受后可以查看该工作区概览与成员；角色对应的管理能力由服务端检查。
      </p>
      <Notice tone="info" className="mt-5">
        邀请有效期至{" "}
        <time dateTime={preview.expiresAt}>
          {formatUtcDate(preview.expiresAt)}（UTC）
        </time>
        ，接受后这份 Token 立即失效。
      </Notice>
      <div className="mt-7">
        <AcceptInvitationButton token={token} />
      </div>
    </InvitationFrame>
  );
}

function InvitationFrame({
  actor,
  children,
}: {
  actor: Awaited<ReturnType<typeof getActor>>;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-[820px] flex-1 items-center px-4 py-12 sm:px-7 sm:py-16"
      >
        <section className="w-full rounded-[24px] border border-line bg-white p-6 sm:p-10">
          {children}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
