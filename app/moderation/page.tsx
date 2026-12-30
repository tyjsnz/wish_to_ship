import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  inputClassName,
  labelClassName,
  selectClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import { EvidenceSummaryPanel } from "@/components/wish/evidence-summary-panel";
import { StatusPill } from "@/components/wish/status-pill";
import { formatUtcDate } from "@/lib/ui/format";
import { getActor } from "@/modules/auth/actor";
import {
  PUBLIC_WISH_STATUSES,
  WISH_STATUS_LABELS,
} from "@/modules/wish/constants";
import { listModerationWishesForModerator } from "@/modules/wish/application/moderation-queries";
import {
  moderationWishQuerySchema,
  searchParamsToObject,
  type ModerationWishQuery,
} from "@/modules/wish/validation";

export const metadata: Metadata = {
  title: "审核队列",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function buildModerationHref(
  query: ModerationWishQuery,
  targetPage: number,
): string {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.q) params.set("q", query.q);
  if (query.limit !== 20) params.set("limit", String(query.limit));
  if (targetPage > 1) params.set("page", String(targetPage));
  const qs = params.toString();
  return qs ? `/moderation?${qs}` : "/moderation";
}

export default async function ModerationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) {
    redirect(`/sign-in?callbackUrl=${encodeURIComponent("/moderation")}`);
  }

  const rawSearchParams = await searchParams;
  const parsed = moderationWishQuerySchema.safeParse(
    searchParamsToObject(rawSearchParams),
  );
  const query: ModerationWishQuery = parsed.success
    ? parsed.data
    : moderationWishQuerySchema.parse({});
  const rawQ =
    typeof rawSearchParams.q === "string"
      ? rawSearchParams.q
      : (rawSearchParams.q?.[0] ?? "");

  if (!actor.isPlatformModerator) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader actor={actor} />
        <main
          id="main-content"
          className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-10 sm:px-7"
        >
          <div className="mx-auto max-w-xl rounded-[22px] border border-line bg-white p-6 sm:p-8">
            <ShieldCheck aria-hidden="true" size={28} className="text-green" />
            <h1 className="mt-4 text-2xl font-bold">仅平台审核员可访问</h1>
            <p className="mt-3 text-sm leading-6 text-muted">
              当前账户（{actor.displayName}
              ）不是平台审核员，不能查看公共审核队列，也不能对公开需求执行分诊、归档恢复或例外放行。
            </p>
            <p className="mt-3 text-sm leading-6 text-muted">
              需要平台审核能力时，请由服务器管理员在项目目录运行
              <code className="mx-1 rounded bg-paper px-1.5 py-0.5 font-mono text-xs">
                pnpm moderator:grant {actor.email}
              </code>
              ，然后重新登录或刷新本页。
            </p>
            <Link
              href="/discover"
              className={`${buttonVariants({ variant: "secondary" })} mt-6`}
            >
              返回公开需求市场
            </Link>
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  const result = await listModerationWishesForModerator(actor, query);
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
            Moderation · 平台审核
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            公开需求审核队列
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-muted">
            这里只列出公开需求（含已归档的公开需求，便于按规则恢复）。平台审核员不能看到个人私有需求或非公开工作区信息；所有分诊、恢复与状态推进都会记录操作者、原因与审计日志。
          </p>
        </div>

        <Notice tone="info" className="mt-6">
          待处理建议：优先查看「已提交」与「待补充信息」的公开需求，核实问题描述后推进至「分诊中」，再根据证据情况推进到「验证中」或「已验证」；如内容不当可填写原因后归档。
        </Notice>

        <form
          method="get"
          action="/moderation"
          aria-label="筛选审核队列"
          className="mt-7 rounded-[22px] border border-line bg-white p-5"
        >
          <div className="grid gap-4 sm:grid-cols-[1fr_220px_auto] sm:items-end">
            <div>
              <label htmlFor="moderation-q" className={labelClassName}>
                关键词
              </label>
              <input
                id="moderation-q"
                name="q"
                type="search"
                maxLength={120}
                defaultValue={parsed.success ? (query.q ?? "") : rawQ}
                placeholder="标题、问题描述、目标用户或场景"
                className={inputClassName}
              />
            </div>
            <div>
              <label htmlFor="moderation-status" className={labelClassName}>
                状态
              </label>
              <select
                id="moderation-status"
                name="status"
                defaultValue={query.status ?? ""}
                className={selectClassName}
              >
                <option value="">全部状态</option>
                {PUBLIC_WISH_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {WISH_STATUS_LABELS[status]}
                  </option>
                ))}
                <option value="archived">{WISH_STATUS_LABELS.archived}</option>
              </select>
            </div>
            <button
              type="submit"
              className={buttonVariants({ variant: "primary" })}
            >
              筛选
            </button>
          </div>
        </form>

        {!parsed.success ? (
          <Notice tone="warning" className="mt-5">
            部分筛选参数无效，已回退为默认队列。请使用下方筛选条件重新查询。
          </Notice>
        ) : null}

        <section aria-label="审核队列列表" className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">
              共 <span data-testid="moderation-total">{result.total}</span>{" "}
              条公开需求
            </h2>
            <span className="text-xs text-muted">
              第 {result.page} / {totalPages} 页 · 每页 {result.limit} 条
            </span>
          </div>

          {result.items.length === 0 ? (
            <div className="mt-5 rounded-[22px] border border-dashed border-line bg-white p-8 text-center sm:p-10">
              <ShieldCheck
                aria-hidden="true"
                size={28}
                className="mx-auto text-green"
              />
              <p className="mt-4 text-lg font-bold">没有符合条件的公开需求</p>
              <p className="mt-2 text-sm leading-6 text-muted">
                可以清空关键词或状态筛选后再查看。
              </p>
              <Link
                href="/moderation"
                className={`${buttonVariants({ variant: "secondary" })} mt-5`}
              >
                清空筛选
              </Link>
            </div>
          ) : (
            <ul className="mt-5 space-y-4">
              {result.items.map((wish) => (
                <li
                  key={wish.id}
                  className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
                  data-testid="moderation-item"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={wish.status} />
                    <Badge variant="green">公开</Badge>
                    {wish.archivedAt ? (
                      <Badge variant="neutral">
                        归档于 {formatUtcDate(wish.archivedAt)}
                      </Badge>
                    ) : null}
                    {wish.categoryLabel ? (
                      <Badge variant="neutral">{wish.categoryLabel}</Badge>
                    ) : null}
                    <span className="ml-auto font-mono text-xs text-muted">
                      {wish.publicRef}
                    </span>
                  </div>
                  <h3 className="mt-3 text-lg leading-7 font-bold break-words">
                    <Link
                      href={`/moderation/wishes/${wish.id}`}
                      className="hover:text-green"
                    >
                      {wish.title}
                    </Link>
                  </h3>
                  <p className="mt-2 line-clamp-2 text-sm leading-6 break-words text-muted">
                    {wish.summary}
                  </p>
                  <div className="mt-3 rounded-xl border border-line/70 bg-paper/60 px-3 py-2.5">
                    <EvidenceSummaryPanel
                      summary={wish.evidenceSummary}
                      compact
                    />
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-xs text-muted">
                    <span>更新于 {formatUtcDate(wish.updatedAt)}</span>
                    <div className="flex flex-wrap gap-3 font-semibold">
                      <Link
                        href={`/wishes/${wish.slug}`}
                        className="inline-flex min-h-9 items-center text-muted hover:text-green"
                      >
                        查看公开页
                      </Link>
                      <Link
                        href={`/moderation/wishes/${wish.id}`}
                        className="inline-flex min-h-9 items-center text-green hover:underline"
                      >
                        审核与推进 →
                      </Link>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {totalPages > 1 ? (
            <nav
              aria-label="审核队列分页"
              className="mt-6 flex items-center justify-between gap-3 text-sm"
            >
              {result.page > 1 ? (
                <Link
                  href={buildModerationHref(query, result.page - 1)}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  上一页
                </Link>
              ) : (
                <span />
              )}
              <span className="text-xs text-muted">
                第 {result.page} / {totalPages} 页
              </span>
              {result.page < totalPages ? (
                <Link
                  href={buildModerationHref(query, result.page + 1)}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  下一页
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
