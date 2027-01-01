import type { Metadata } from "next";
import Link from "next/link";
import { Filter, Search, SearchX } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Button } from "@/components/ui/button";
import {
  inputClassName,
  labelClassName,
  selectClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import { WishCard } from "@/components/wish/wish-card";
import { cn } from "@/lib/ui/cn";
import { getActor } from "@/modules/auth/actor";
import {
  PUBLIC_WISH_SORTS,
  PUBLIC_WISH_SORT_LABELS,
  PUBLIC_WISH_STATUSES,
  WISH_STATUS_LABELS,
} from "@/modules/wish/constants";
import {
  listActiveWishCategories,
  listPublicWishes,
} from "@/modules/wish/application/wish-queries";
import {
  publicWishQuerySchema,
  searchParamsToObject,
  type PublicWishQuery,
} from "@/modules/wish/validation";

export const metadata: Metadata = {
  title: "发现需求",
  description: "浏览真实公开且未归档的问题，按关键词、类别、标签与状态筛选。",
  alternates: { canonical: "/discover" },
};

export const dynamic = "force-dynamic";

function buildPageHref(query: PublicWishQuery, targetPage: number): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status) params.set("status", query.status);
  if (query.category) params.set("category", query.category);
  if (query.tag) params.set("tag", query.tag);
  if (query.sort !== "newest") params.set("sort", query.sort);
  if (query.limit !== 20) params.set("limit", String(query.limit));
  if (targetPage > 1) params.set("page", String(targetPage));
  const qs = params.toString();
  return qs ? `/discover?${qs}` : "/discover";
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : value?.[0];
}

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawSearchParams = await searchParams;
  const parsed = publicWishQuerySchema.safeParse(
    searchParamsToObject(rawSearchParams),
  );
  const query: PublicWishQuery = parsed.success
    ? parsed.data
    : publicWishQuerySchema.parse({});

  const actor = await getActor();
  const [categories, result] = await Promise.all([
    listActiveWishCategories(),
    listPublicWishes(query),
  ]);

  const totalPages = Math.max(1, Math.ceil(result.total / result.limit));
  const hasActiveFilter = Boolean(
    query.q || query.status || query.category || query.tag,
  );
  // Only carry recognized primitive params back into the form's initial values.
  const formDefaults = {
    q: parsed.success ? (query.q ?? "") : (firstParam(rawSearchParams.q) ?? ""),
    category: parsed.success
      ? (query.category ?? "")
      : (firstParam(rawSearchParams.category) ?? ""),
    tag: parsed.success
      ? (query.tag ?? "")
      : (firstParam(rawSearchParams.tag) ?? ""),
    status: query.status ?? "",
    sort: query.sort,
  };

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-12"
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.15em] text-green">
              Discover · 公开需求市场
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
              发现值得解决的真实问题
            </h1>
            <p className="mt-3 text-[15px] leading-7 text-muted">
              这里只列出作者明确授权公开、且未归档的需求。列表与详情不展示邮箱、联系方式或工作区私密信息；证据摘要按类型汇总公开授权且去重的计数，不展示虚构的点赞数。
            </p>
          </div>
          <Link
            href="/submit"
            className="inline-flex min-h-11 shrink-0 items-center justify-center self-start rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42] lg:self-auto"
          >
            提交我的问题
          </Link>
        </div>

        {!parsed.success ? (
          <Notice tone="warning" className="mt-6">
            部分筛选参数无效（例如不支持的状态、标签或分页大小），已为你展示默认的公开需求列表。请调整下方筛选条件。
          </Notice>
        ) : null}

        <form
          method="get"
          action="/discover"
          aria-label="筛选公开需求"
          className="mt-8 rounded-[22px] border border-line bg-white p-5 sm:p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
            <div className="sm:col-span-2 lg:col-span-4">
              <label htmlFor="discover-q" className={labelClassName}>
                关键词
              </label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  size={16}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
                />
                <input
                  id="discover-q"
                  name="q"
                  type="search"
                  maxLength={120}
                  defaultValue={formDefaults.q}
                  placeholder="搜索标题、问题、目标用户、场景（如：发票 整理）"
                  className={cn(inputClassName, "ps-9")}
                />
              </div>
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="discover-category" className={labelClassName}>
                类别
              </label>
              <select
                id="discover-category"
                name="category"
                defaultValue={formDefaults.category}
                className={selectClassName}
              >
                <option value="">全部类别</option>
                {categories.map((category) => (
                  <option key={category.key} value={category.key}>
                    {category.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="discover-status" className={labelClassName}>
                公开状态
              </label>
              <select
                id="discover-status"
                name="status"
                defaultValue={formDefaults.status}
                className={selectClassName}
              >
                <option value="">全部公开状态</option>
                {PUBLIC_WISH_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {WISH_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="discover-tag" className={labelClassName}>
                标签（精确匹配）
              </label>
              <input
                id="discover-tag"
                name="tag"
                type="text"
                maxLength={32}
                defaultValue={formDefaults.tag}
                placeholder="例如：发票"
                className={inputClassName}
              />
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="discover-sort" className={labelClassName}>
                排序
              </label>
              <select
                id="discover-sort"
                name="sort"
                defaultValue={formDefaults.sort}
                className={selectClassName}
              >
                {PUBLIC_WISH_SORTS.map((sort) => (
                  <option key={sort} value={sort}>
                    {PUBLIC_WISH_SORT_LABELS[sort]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button type="submit">
              <Filter aria-hidden="true" size={16} />
              筛选需求
            </Button>
            <Link
              href="/discover"
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-muted hover:bg-paper hover:text-ink"
            >
              重置筛选
            </Link>
            <span className="text-xs text-muted sm:ml-auto">
              多个关键词用空格分隔（需全部命中）；不会匹配私有或已归档需求。
            </span>
          </div>
        </form>

        <section aria-labelledby="discover-results-title" className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="discover-results-title" className="text-lg font-bold">
              {hasActiveFilter ? "筛选结果" : "全部公开需求"} ·{" "}
              <span data-testid="discover-total">{result.total}</span> 条
            </h2>
            {result.total > 0 ? (
              <p className="text-xs text-muted">
                第 {result.page} 页 / 共 {totalPages} 页 · 每页 {result.limit}{" "}
                条
              </p>
            ) : null}
          </div>

          {result.items.length > 0 ? (
            <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {result.items.map((wish) => (
                <WishCard key={wish.slug} wish={wish} />
              ))}
            </div>
          ) : (
            <div className="mt-5 flex flex-col items-start rounded-card border border-dashed border-line bg-white p-8 sm:p-10">
              <SearchX aria-hidden="true" size={28} className="text-green" />
              <h3 className="mt-4 text-xl font-bold">
                {hasActiveFilter
                  ? "没有找到符合条件的公开需求"
                  : "公开需求市场暂时还没有公开需求"}
              </h3>
              <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
                {hasActiveFilter
                  ? "可以换个关键词、清空标签或类别后重试；私有和已归档的需求不会出现在公开结果中。"
                  : "这里只展示数据库中真实公开的需求，不会用原型演示数据填充。欢迎提交第一个公开问题。"}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                {hasActiveFilter ? (
                  <Link
                    href="/discover"
                    className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-bold text-ink hover:bg-paper"
                  >
                    清除筛选条件
                  </Link>
                ) : null}
                <Link
                  href="/submit"
                  className="inline-flex min-h-11 items-center rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
                >
                  提交新问题
                </Link>
              </div>
            </div>
          )}

          {totalPages > 1 ? (
            <nav
              aria-label="分页"
              className="mt-8 flex flex-wrap items-center justify-center gap-3"
            >
              {result.page > 1 ? (
                <Link
                  href={buildPageHref(query, result.page - 1)}
                  rel="prev"
                  className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-bold text-ink hover:bg-paper"
                >
                  上一页
                </Link>
              ) : (
                <span className="inline-flex min-h-11 cursor-not-allowed items-center rounded-xl border border-line px-4 text-sm font-semibold text-muted/50">
                  上一页
                </span>
              )}
              <span className="text-sm text-muted">
                第 {result.page} / {totalPages} 页
              </span>
              {result.page < totalPages ? (
                <Link
                  href={buildPageHref(query, result.page + 1)}
                  rel="next"
                  className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-bold text-ink hover:bg-paper"
                >
                  下一页
                </Link>
              ) : (
                <span className="inline-flex min-h-11 cursor-not-allowed items-center rounded-xl border border-line px-4 text-sm font-semibold text-muted/50">
                  下一页
                </span>
              )}
            </nav>
          ) : null}
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
