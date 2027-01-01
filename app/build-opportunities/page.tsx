import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Compass, Search } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { inputClassName, selectClassName } from "@/components/ui/form-controls";
import { WishTagList } from "@/components/wish/wish-card";
import { formatUtcDate } from "@/lib/ui/format";
import { getActor } from "@/modules/auth/actor";
import { listPublicOpportunities } from "@/modules/brief/application/opportunity-queries";
import {
  opportunityQuerySchema,
  type OpportunityQuery,
} from "@/modules/brief/validation";
import { listActiveWishCategories } from "@/modules/wish/application/wish-queries";
import { searchParamsToObject } from "@/modules/wish/validation";

export const metadata: Metadata = {
  title: "公开建造机会",
  description:
    "来自真实公开需求、经人工确认并发布 Brief 的建造机会。承接申请由需求负责人审核。",
  alternates: { canonical: "/build-opportunities" },
};

// 2026-12-31 M4 (ADR-0006 §3, AT-014): real public opportunities from PostgreSQL.
export const dynamic = "force-dynamic";

function parseQuery(
  raw: Record<string, string | string[] | undefined>,
): OpportunityQuery {
  try {
    return opportunityQuerySchema.parse(searchParamsToObject(raw));
  } catch {
    return opportunityQuerySchema.parse({});
  }
}

function pageHref(query: OpportunityQuery, page: number): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.category) params.set("category", query.category);
  if (page > 1) params.set("page", String(page));
  const suffix = params.toString();
  return suffix ? `/build-opportunities?${suffix}` : "/build-opportunities";
}

export default async function BuildOpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawParams = await searchParams;
  const query = parseQuery(rawParams);
  const actor = await getActor();
  const [result, categories] = await Promise.all([
    listPublicOpportunities(query),
    listActiveWishCategories(),
  ]);
  const totalPages = Math.max(1, Math.ceil(result.total / result.limit));

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-12"
      >
        <div className="max-w-3xl">
          <p className="text-xs font-semibold tracking-[0.15em] text-green">
            Build Opportunities · 公开建造机会
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            公开建造机会
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-muted">
            这里只列出需求处于公开「待建造」状态、且已有经人工确认并公开发布
            Brief 的真实机会。每个 Brief 都包含问题背景、MVP 范围、非目标和
            Given/When/Then
            验收标准。提交承接申请后为「待处理」，不代表已认领；需求负责人接受后才会创建建造项目。
          </p>
        </div>

        <section
          aria-label="筛选建造机会"
          className="mt-7 rounded-[22px] border border-line bg-white p-4 sm:p-5"
        >
          <form
            method="get"
            action="/build-opportunities"
            className="grid gap-3 sm:grid-cols-[1.6fr_1fr_auto] sm:items-end"
          >
            <div>
              <label
                htmlFor="opportunity-q"
                className="mb-1.5 block text-xs font-semibold text-muted"
              >
                搜索（Brief 标题、问题背景、需求标题）
              </label>
              <input
                id="opportunity-q"
                name="q"
                defaultValue={query.q ?? ""}
                maxLength={120}
                placeholder="例如：发票、自动化、数据同步"
                className={inputClassName}
              />
            </div>
            <div>
              <label
                htmlFor="opportunity-category"
                className="mb-1.5 block text-xs font-semibold text-muted"
              >
                需求类别
              </label>
              <select
                id="opportunity-category"
                name="category"
                defaultValue={query.category ?? ""}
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
            <div className="flex gap-2">
              <button
                type="submit"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
              >
                <Search aria-hidden="true" size={16} />
                筛选
              </button>
              {query.q || query.category ? (
                <Link
                  href="/build-opportunities"
                  className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold text-muted hover:text-ink"
                >
                  清除
                </Link>
              ) : null}
            </div>
          </form>
        </section>

        <section aria-label="建造机会列表" className="mt-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">
              当前公开建造机会 ·{" "}
              <span data-testid="opportunities-total">{result.total}</span> 条
            </h2>
            <p className="text-xs text-muted">
              第 {result.page} / {totalPages} 页
            </p>
          </div>

          {result.items.length > 0 ? (
            <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {result.items.map((item) => (
                <Link
                  key={item.briefId}
                  href={`/build-opportunities/${item.briefId}`}
                  data-testid="opportunity-card"
                  className="group flex flex-col rounded-card border border-line bg-white p-5 transition-colors hover:border-green"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-green">
                      {item.wishPublicRef}
                    </span>
                    <Badge variant="neutral">Brief v{item.version}</Badge>
                    {item.categoryLabel ? (
                      <Badge variant="neutral">{item.categoryLabel}</Badge>
                    ) : null}
                  </div>
                  <h3 className="mt-3 text-lg leading-7 font-bold tracking-[-0.015em] break-words group-hover:text-green">
                    {item.title}
                  </h3>
                  <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 text-muted">
                    {item.summary}
                  </p>
                  {item.tags.length > 0 ? (
                    <div className="mt-3">
                      <WishTagList tags={item.tags} />
                    </div>
                  ) : null}
                  <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
                    发布/更新时间：{formatUtcDate(item.publishedAt)} · 查看
                    Brief 并申请承接 →
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <div
              className="mt-5 flex flex-col items-start rounded-card border border-dashed border-line bg-white p-8 sm:p-10"
              data-testid="opportunities-empty"
            >
              <Compass aria-hidden="true" size={28} className="text-green" />
              <h3 className="mt-4 text-xl font-bold">
                {query.q || query.category
                  ? "没有符合条件的公开建造机会"
                  : "暂时还没有公开建造机会"}
              </h3>
              <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
                这里不会用演示数据填充。只有需求经人工验证、Brief
                完整并确认、发布为公开且进入「待建造」后，才会出现在本列表。
                当前筛选条件不会展示草稿或私有 Brief。
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                {query.q || query.category ? (
                  <Link
                    href="/build-opportunities"
                    className="inline-flex min-h-11 items-center rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
                  >
                    查看全部建造机会
                  </Link>
                ) : null}
                <Link
                  href="/validated"
                  className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold text-ink hover:border-green hover:text-green"
                >
                  浏览已验证需求
                </Link>
                <Link
                  href="/submit"
                  className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold text-ink hover:border-green hover:text-green"
                >
                  提交新问题
                </Link>
              </div>
            </div>
          )}

          {result.total > result.limit ? (
            <nav
              aria-label="建造机会分页"
              className="mt-7 flex items-center justify-between gap-3"
            >
              {result.page > 1 ? (
                <Link
                  href={pageHref(query, result.page - 1)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line px-4 text-sm font-semibold hover:border-green hover:text-green"
                >
                  <ArrowLeft aria-hidden="true" size={15} />
                  上一页
                </Link>
              ) : (
                <span />
              )}
              {result.page < totalPages ? (
                <Link
                  href={pageHref(query, result.page + 1)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line px-4 text-sm font-semibold hover:border-green hover:text-green"
                >
                  下一页
                  <ArrowRight aria-hidden="true" size={15} />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
