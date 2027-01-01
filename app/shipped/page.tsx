import type { Metadata } from "next";
import Link from "next/link";
import { PackageCheck } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { AppError } from "@/lib/http/errors";
import { parseInput } from "@/lib/http/validation";
import { formatUtcDate } from "@/lib/ui/format";
import { getActor } from "@/modules/auth/actor";
import { listPublicShipped } from "@/modules/feedback/application/shipped-service";
import { SHIPPED_LIMITS } from "@/modules/feedback/constants";
import {
  shippedQuerySchema,
  type ShippedQuery,
} from "@/modules/feedback/validation";
import { searchParamsToObject } from "@/modules/wish/validation";

export const metadata: Metadata = {
  title: "已交付案例",
  description:
    "经过真实交付与授权试用反馈验证、并达到「已采用」状态的公开案例。",
  alternates: { canonical: "/shipped" },
};

export const dynamic = "force-dynamic";

function parseQuery(
  raw: Record<string, string | string[] | undefined>,
): ShippedQuery {
  try {
    return parseInput(shippedQuerySchema, searchParamsToObject(raw));
  } catch (error) {
    if (error instanceof AppError && error.code === "VALIDATION_ERROR") {
      return {
        page: SHIPPED_LIMITS.defaultPage,
        limit: SHIPPED_LIMITS.defaultLimit,
      };
    }
    throw error;
  }
}

export default async function ShippedPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawQuery = await searchParams;
  const query = parseQuery(rawQuery);
  const [actor, result] = await Promise.all([
    getActor(),
    listPublicShipped(query),
  ]);
  const totalPages = Math.max(1, Math.ceil(result.total / result.limit));

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-10"
      >
        <div className="max-w-3xl">
          <p className="text-xs font-semibold tracking-[0.15em] text-green">
            Shipped · 已采用案例
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            已交付案例
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-muted">
            这里只展示达到「已采用」的公开需求：需求负责人分享公开后，经过真实交付与授权测试者（或原始需求者）的有效正向试用反馈验证。交付被接受不等于采用；被撤回支持反馈或不再公开的案例会立即下架。
          </p>
        </div>

        <Notice tone="info" className="mt-6">
          当前已采用案例共{" "}
          <strong data-testid="shipped-total">{result.total}</strong>{" "}
          个。仅展示经授权的公开字段，不包含测试者身份、邮箱或反馈正文。
        </Notice>

        {result.items.length === 0 ? (
          <div
            className="mt-6 flex flex-col items-start rounded-card border border-dashed border-line bg-white p-8 sm:p-10"
            data-testid="shipped-empty"
          >
            <PackageCheck aria-hidden="true" size={28} className="text-green" />
            <h2 className="mt-4 text-xl font-bold">还没有公开的已采用案例</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
              当需求完成交付、获得有效正向试用反馈并由负责人转为「已采用」后，若需求保持公开，就会出现在这里。
            </p>
            <Link
              href="/build-opportunities"
              className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
            >
              浏览公开建造机会
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {result.items.map((item) => (
                <article
                  key={item.wishSlug}
                  data-testid="shipped-item"
                  className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-green">
                      {item.wishPublicRef}
                    </span>
                    {item.categoryLabel ? (
                      <Badge variant="neutral">{item.categoryLabel}</Badge>
                    ) : null}
                    <span className="text-xs text-muted">
                      采用于 {formatUtcDate(item.adoptedAt)}
                    </span>
                  </div>
                  <h2 className="mt-3 text-lg font-bold break-words">
                    <Link
                      href={`/shipped/${item.wishSlug}`}
                      className="hover:text-green hover:underline"
                    >
                      {item.title}
                    </Link>
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-muted">
                    {item.summary}
                  </p>
                  {item.tags.length > 0 ? (
                    <p className="mt-3 text-xs text-muted">
                      {item.tags.map((tag) => `#${tag}`).join(" ")}
                    </p>
                  ) : null}
                  <Link
                    href={`/shipped/${item.wishSlug}`}
                    className="mt-4 inline-flex text-sm font-semibold text-green hover:underline"
                  >
                    查看案例详情
                  </Link>
                </article>
              ))}
            </div>

            {totalPages > 1 ? (
              <nav
                aria-label="案例分页"
                className="mt-8 flex flex-wrap items-center gap-3 text-sm"
              >
                {result.page > 1 ? (
                  <Link
                    href={`/shipped?page=${result.page - 1}&limit=${result.limit}`}
                    className="rounded-xl border border-line bg-white px-4 py-2 font-semibold text-green hover:bg-green-soft"
                  >
                    上一页
                  </Link>
                ) : null}
                <span className="text-muted">
                  第 {result.page} / {totalPages} 页
                </span>
                {result.page < totalPages ? (
                  <Link
                    href={`/shipped?page=${result.page + 1}&limit=${result.limit}`}
                    className="rounded-xl border border-line bg-white px-4 py-2 font-semibold text-green hover:bg-green-soft"
                  >
                    下一页
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
