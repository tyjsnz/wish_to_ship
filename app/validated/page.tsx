import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { WishCard } from "@/components/wish/wish-card";
import { Notice } from "@/components/ui/notice";
import { getActor } from "@/modules/auth/actor";
import { listPublicWishes } from "@/modules/wish/application/wish-queries";

export const metadata: Metadata = {
  title: "已验证需求",
  description:
    "经过人工分诊与证据验证、进入 validated 状态的真实公开需求（不等于交付后已采用）。",
  alternates: { canonical: "/validated" },
};

// 2026-12-31 M3: real validated wishes from PostgreSQL (replaces M2 placeholder).
export const dynamic = "force-dynamic";

export default async function ValidatedPage() {
  const actor = await getActor();
  const result = await listPublicWishes({
    status: "validated",
    sort: "newest",
    page: 1,
    limit: 24,
  });

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-12"
      >
        <div className="max-w-3xl">
          <p className="text-xs font-semibold tracking-[0.15em] text-green">
            Validated · 证据验证结果
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            已验证需求
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-muted">
            这里只列出经过「已提交 → 分诊 → 验证中 →
            已验证」受控流转、且当前公开未归档的真实需求。「已验证」代表问题与价值假设获得了证据支持，不等于已经交付或被采用。
          </p>
        </div>

        <Notice tone="info" className="mt-6">
          「已采用（adopted）」必须等交付后由授权试用者给出真实反馈、确认核心问题被解决（M5）；付费意愿声明也不等于实际付款。
        </Notice>

        <section aria-label="已验证需求列表" className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">
              当前已验证公开需求 ·{" "}
              <span data-testid="validated-total">{result.total}</span> 条
            </h2>
            <Link
              href="/discover?status=validated"
              className="text-sm font-semibold text-green hover:underline"
            >
              在发现页按「已验证」筛选
            </Link>
          </div>

          {result.items.length > 0 ? (
            <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {result.items.map((wish) => (
                <WishCard key={wish.slug} wish={wish} />
              ))}
            </div>
          ) : (
            <div
              className="mt-5 flex flex-col items-start rounded-card border border-dashed border-line bg-white p-8 sm:p-10"
              data-testid="validated-empty"
            >
              <BadgeCheck aria-hidden="true" size={28} className="text-green" />
              <h3 className="mt-4 text-xl font-bold">
                暂时还没有进入「已验证」的公开需求
              </h3>
              <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
                这里不会用演示数据填充。真实需求需依次经过分诊与验证流程，由有权限的管理者或平台审核员确认后才进入本列表。
              </p>
              <Link
                href="/discover"
                className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
              >
                浏览公开需求市场
              </Link>
            </div>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
