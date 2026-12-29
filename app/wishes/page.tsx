import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Filter, Inbox } from "lucide-react";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  inputClassName,
  labelClassName,
  selectClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import { PrivateWishCard } from "@/components/wish/wish-card";
import { AppError } from "@/lib/http/errors";
import { getActor } from "@/modules/auth/actor";
import {
  WISH_STATUSES,
  WISH_STATUS_LABELS,
  WISH_VISIBILITIES,
  WISH_VISIBILITY_LABELS,
} from "@/modules/wish/constants";
import { listWishesForActor } from "@/modules/wish/application/wish-queries";
import {
  privateWishQuerySchema,
  searchParamsToObject,
  type PrivateWishQuery,
} from "@/modules/wish/validation";
import { listWorkspacesForActor } from "@/modules/workspace/application/workspace-service";
import type { Actor } from "@/modules/auth/types";
import type { WorkspaceView } from "@/modules/workspace/dto";

export const metadata: Metadata = {
  title: "我的需求",
  robots: { index: false, follow: false },
};

function buildPrivateHref(query: PrivateWishQuery, targetPage: number): string {
  const params = new URLSearchParams();
  if (query.workspaceSlug) params.set("workspaceSlug", query.workspaceSlug);
  if (query.status) params.set("status", query.status);
  if (query.visibility) params.set("visibility", query.visibility);
  if (query.q) params.set("q", query.q);
  if (query.sort !== "newest") params.set("sort", query.sort);
  if (query.limit !== 20) params.set("limit", String(query.limit));
  if (targetPage > 1) params.set("page", String(targetPage));
  const qs = params.toString();
  return qs ? `/wishes?${qs}` : "/wishes";
}

async function PrivateWishListContent({
  actor,
  rawSearchParams,
  query,
  parsedSuccess,
  workspaces,
}: {
  actor: Actor;
  rawSearchParams: Record<string, string | string[] | undefined>;
  query: PrivateWishQuery;
  parsedSuccess: boolean;
  workspaces: WorkspaceView[];
}) {
  let result;
  try {
    result = await listWishesForActor(actor, query);
  } catch (error) {
    if (error instanceof AppError && error.code === "WORKSPACE_NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  const totalPages = Math.max(1, Math.ceil(result.total / result.limit));
  const hasFilter = Boolean(
    query.workspaceSlug || query.status || query.visibility || query.q,
  );
  const currentWorkspace = query.workspaceSlug
    ? workspaces.find((item) => item.slug === query.workspaceSlug)
    : undefined;
  const rawQ =
    typeof rawSearchParams.q === "string"
      ? rawSearchParams.q
      : (rawSearchParams.q?.[0] ?? "");

  return (
    <>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.15em] text-green">
            {currentWorkspace ? "Workspace Wishes" : "My Wishes"}
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] break-words sm:text-4xl">
            {currentWorkspace ? `${currentWorkspace.name} · 需求` : "我的需求"}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">
            {currentWorkspace
              ? "仅展示该工作区当前有效成员可见的需求。管理权限：创建者本人（仍为成员）或工作区 Owner / Admin。"
              : "包含你创建的个人需求，以及你当前所在工作区的需求。私有需求不会出现在公开页；退出工作区后将不再看到该工作区的需求。"}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2.5">
          {currentWorkspace ? (
            <Link
              href={`/workspaces/${currentWorkspace.slug}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              工作区概览
            </Link>
          ) : null}
          <Link
            href={
              currentWorkspace
                ? `/submit?workspaceSlug=${encodeURIComponent(currentWorkspace.slug)}`
                : "/submit"
            }
            className={buttonVariants({ variant: "primary" })}
          >
            提交新需求
          </Link>
        </div>
      </div>

      {!parsedSuccess ? (
        <Notice tone="warning" className="mt-6">
          部分筛选参数无效，已回退为默认列表。请使用下方筛选条件重新查询。
        </Notice>
      ) : null}

      <form
        method="get"
        action="/wishes"
        aria-label="筛选我的需求"
        className="mt-7 rounded-[22px] border border-line bg-white p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor="my-wishes-q" className={labelClassName}>
              关键词
            </label>
            <input
              id="my-wishes-q"
              name="q"
              type="search"
              maxLength={120}
              defaultValue={query.q ?? (parsedSuccess ? "" : rawQ)}
              placeholder="标题或描述关键词"
              className={inputClassName}
            />
          </div>
          <div>
            <label htmlFor="my-wishes-workspace" className={labelClassName}>
              所属范围
            </label>
            <select
              id="my-wishes-workspace"
              name="workspaceSlug"
              defaultValue={query.workspaceSlug ?? ""}
              className={selectClassName}
            >
              <option value="">个人 + 我所在的工作区</option>
              {workspaces.map((workspace) => (
                <option key={workspace.slug} value={workspace.slug}>
                  工作区：{workspace.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="my-wishes-visibility" className={labelClassName}>
              可见性
            </label>
            <select
              id="my-wishes-visibility"
              name="visibility"
              defaultValue={query.visibility ?? ""}
              className={selectClassName}
            >
              <option value="">全部（公开与私有）</option>
              {WISH_VISIBILITIES.map((visibility) => (
                <option key={visibility} value={visibility}>
                  {WISH_VISIBILITY_LABELS[visibility]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="my-wishes-status" className={labelClassName}>
              状态
            </label>
            <select
              id="my-wishes-status"
              name="status"
              defaultValue={query.status ?? ""}
              className={selectClassName}
            >
              <option value="">全部状态</option>
              {WISH_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {WISH_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="submit">
            <Filter aria-hidden="true" size={15} />
            筛选
          </Button>
          <Link
            href="/wishes"
            className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-muted hover:bg-paper hover:text-ink"
          >
            重置
          </Link>
        </div>
      </form>

      <section aria-label="需求列表" className="mt-7">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold">
            共 <span className="font-mono">{result.total}</span> 条可见需求
          </h2>
          {hasFilter ? <Badge variant="neutral">已应用筛选</Badge> : null}
        </div>

        {result.items.length > 0 ? (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {result.items.map((wish) => (
              <PrivateWishCard key={wish.id} wish={wish} />
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-card border border-dashed border-line bg-white p-8 text-center">
            <Inbox
              aria-hidden="true"
              size={28}
              className="mx-auto text-green"
            />
            <p className="mt-3 text-lg font-bold">
              {hasFilter ? "没有符合筛选条件的需求" : "你还没有可见的需求"}
            </p>
            <p className="mt-2 text-sm text-muted">
              {hasFilter
                ? "尝试调整状态、可见性或关键词筛选。"
                : "点击上方「提交新需求」创建第一个真实问题。"}
            </p>
          </div>
        )}

        {totalPages > 1 ? (
          <nav
            aria-label="分页"
            className="mt-8 flex flex-wrap items-center justify-center gap-3"
          >
            {result.page > 1 ? (
              <Link
                href={buildPrivateHref(query, result.page - 1)}
                rel="prev"
                className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-bold hover:bg-paper"
              >
                上一页
              </Link>
            ) : null}
            <span className="text-sm text-muted">
              第 {result.page} / {totalPages} 页
            </span>
            {result.page < totalPages ? (
              <Link
                href={buildPrivateHref(query, result.page + 1)}
                rel="next"
                className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-bold hover:bg-paper"
              >
                下一页
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>
    </>
  );
}

export default async function MyWishesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawSearchParams = await searchParams;
  const parsed = privateWishQuerySchema.safeParse(
    searchParamsToObject(rawSearchParams),
  );
  const query: PrivateWishQuery = parsed.success
    ? parsed.data
    : privateWishQuerySchema.parse({});

  const actor = await getActor();
  if (!actor) {
    const qs = new URLSearchParams();
    for (const key of ["workspaceSlug", "q", "status", "visibility"] as const) {
      const value = rawSearchParams[key];
      const single = typeof value === "string" ? value : value?.[0];
      if (single) qs.set(key, single);
    }
    const encoded = qs.toString();
    const callbackPath = encoded ? `/wishes?${encoded}` : "/wishes";
    redirect(`/sign-in?callbackUrl=${encodeURIComponent(callbackPath)}`);
  }

  const workspaces = await listWorkspacesForActor(actor);
  const currentWorkspace = query.workspaceSlug
    ? workspaces.find((workspace) => workspace.slug === query.workspaceSlug)
    : undefined;
  if (query.workspaceSlug && !currentWorkspace) {
    notFound();
  }

  if (currentWorkspace) {
    return (
      <WorkspaceShell
        actor={actor}
        workspace={currentWorkspace}
        currentRole={currentWorkspace.role}
        active="wishes"
      >
        <PrivateWishListContent
          actor={actor}
          rawSearchParams={rawSearchParams}
          query={query}
          parsedSuccess={parsed.success}
          workspaces={workspaces}
        />
      </WorkspaceShell>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />
      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-12"
      >
        <PrivateWishListContent
          actor={actor}
          rawSearchParams={rawSearchParams}
          query={query}
          parsedSuccess={parsed.success}
          workspaces={workspaces}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
