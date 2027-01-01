import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { WishForm } from "@/components/wish/wish-form";
import { getActor } from "@/modules/auth/actor";
import { WORKSPACE_SLUG_PATTERN } from "@/modules/wish/constants";
import { listActiveWishCategories } from "@/modules/wish/application/wish-queries";
import { listWorkspacesForActor } from "@/modules/workspace/application/workspace-service";

export const metadata: Metadata = {
  title: "提交问题",
  robots: { index: false, follow: false },
};

const workspaceSlugRegex = new RegExp(WORKSPACE_SLUG_PATTERN);

function firstParam(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : value?.[0];
}

export default async function SubmitPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawWorkspaceSlug = firstParam(params.workspaceSlug)?.trim();
  const requestedWorkspaceSlug =
    rawWorkspaceSlug && workspaceSlugRegex.test(rawWorkspaceSlug)
      ? rawWorkspaceSlug
      : undefined;

  const actor = await getActor();
  if (!actor) {
    const callbackPath = requestedWorkspaceSlug
      ? `/submit?workspaceSlug=${encodeURIComponent(requestedWorkspaceSlug)}`
      : "/submit";
    redirect(`/sign-in?callbackUrl=${encodeURIComponent(callbackPath)}`);
  }

  const [categories, workspaces] = await Promise.all([
    listActiveWishCategories(),
    listWorkspacesForActor(actor),
  ]);

  const matchedWorkspace = requestedWorkspaceSlug
    ? workspaces.find((workspace) => workspace.slug === requestedWorkspaceSlug)
    : undefined;
  if (requestedWorkspaceSlug && !matchedWorkspace) {
    // Non-members or archived workspaces return a uniform 404.
    notFound();
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-12"
      >
        <div className="mb-8 max-w-3xl">
          <p className="text-xs font-semibold tracking-[0.15em] text-green">
            Submit a Problem · 提交具体问题
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            把卡住你的具体问题讲清楚
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-muted">
            好的需求不是一句「做个某某工具」，而是谁、在什么场景、多久遇到一次、现在怎么解决。表单默认私有；选择公开时会实时展示与公开页面完全一致的内容预览。
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
            <span>
              已登录为：
              <strong className="text-ink">{actor.displayName}</strong>
            </span>
            <Link
              href="/wishes"
              className="font-semibold text-green hover:underline"
            >
              查看我的需求
            </Link>
            <Link
              href="/discover"
              className="font-semibold text-green hover:underline"
            >
              先看看公开需求
            </Link>
            <span>
              提交前请阅读{" "}
              <Link
                href="/privacy"
                className="font-semibold text-green hover:underline"
              >
                《隐私政策》
              </Link>{" "}
              与{" "}
              <Link
                href="/guidelines"
                className="font-semibold text-green hover:underline"
              >
                《内容与社区规范》
              </Link>
              ；请勿在内容中粘贴真实客户姓名、邮箱、电话或内部数据。
            </span>
          </div>
        </div>

        <WishForm
          mode="create"
          categories={categories}
          workspaces={workspaces.map((workspace) => ({
            slug: workspace.slug,
            name: workspace.name,
          }))}
          defaultWorkspaceSlug={matchedWorkspace?.slug}
        />
      </main>

      <SiteFooter />
    </div>
  );
}
