import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { PublicWishContentView } from "@/components/wish/public-wish-content-view";
import { PublicWishParticipation } from "@/components/wish/public-wish-participation";
import { AppError } from "@/lib/http/errors";
import { getPrismaClient } from "@/lib/db/prisma";
import { getActor } from "@/modules/auth/actor";
import { findPublicOpportunityBriefForWish } from "@/modules/brief/application/opportunity-queries";
import { getPublicWishBySlug } from "@/modules/wish/application/wish-queries";
import type { PublicWishDetail } from "@/modules/wish/dto";

// 2026-12-30 M2: anonymous public detail; private/archived slugs return uniform 404
// and never leak private titles into metadata.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const wish: PublicWishDetail = await getPublicWishBySlug(slug);
    return {
      title: wish.title,
      description: wish.summary,
      alternates: { canonical: `/wishes/${wish.slug}` },
    };
  } catch (error) {
    if (error instanceof AppError && error.code === "WISH_NOT_FOUND") {
      return {
        title: "需求未找到",
        robots: { index: false, follow: false },
      };
    }
    throw error;
  }
}

export default async function PublicWishDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const actor = await getActor();

  let wish: PublicWishDetail;
  try {
    wish = await getPublicWishBySlug(slug);
  } catch (error) {
    if (error instanceof AppError && error.code === "WISH_NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  // 2026-12-31 M3: internal id is passed only as a server-to-client prop for the action URL,
  // never added to PublicWishDetail (which intentionally has no id field).
  const internalRow = await getPrismaClient().wish.findUnique({
    where: { slug: wish.slug },
    select: { id: true },
  });
  if (!internalRow) {
    notFound();
  }

  // 2026-12-31 M4: link to the public build opportunity only when all M4 gates hold.
  const opportunity = await findPublicOpportunityBriefForWish(internalRow.id);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-12"
      >
        <nav
          aria-label="面包屑"
          className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted"
        >
          <Link
            href="/discover"
            className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-green hover:underline"
          >
            <ArrowLeft aria-hidden="true" size={15} />
            返回公开需求列表
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-mono text-xs">{wish.publicRef}</span>
        </nav>

        <div className="grid items-start gap-6 lg:grid-cols-[1.45fr_0.55fr]">
          <PublicWishContentView wish={wish} headingLevel="h1" />

          <aside className="space-y-5 lg:sticky lg:top-24">
            {opportunity ? (
              <section
                aria-label="公开建造机会"
                data-testid="public-opportunity-link"
                className="rounded-[22px] border border-green/30 bg-green-soft p-5 sm:p-6"
              >
                <p className="text-sm font-bold text-green">
                  Brief 已确认并发布
                </p>
                <p className="mt-2 text-sm leading-6 text-ink/90">
                  {opportunity.title}
                </p>
                <Link
                  href={`/build-opportunities/${opportunity.briefId}`}
                  className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
                >
                  查看建造机会并申请承接 →
                </Link>
              </section>
            ) : null}

            <PublicWishParticipation
              wishId={internalRow.id}
              slug={wish.slug}
              isLoggedIn={Boolean(actor)}
            />

            <section
              aria-label="公开范围说明"
              className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
            >
              <p className="flex items-center gap-2 text-sm font-bold">
                <ShieldCheck
                  aria-hidden="true"
                  size={18}
                  className="text-green"
                />
                隐私与公开范围
              </p>
              <ul className="mt-3 space-y-2.5 text-xs leading-6 text-muted">
                <li className="flex items-start gap-2">
                  <Lock
                    aria-hidden="true"
                    size={14}
                    className="mt-1.5 shrink-0"
                  />
                  <span>
                    本页仅展示需求提出者授权公开的字段；不展示邮箱、联系方式、账号
                    ID 或所属工作区信息。
                  </span>
                </li>
                <li>
                  作者可随时将需求转为私有，届时本链接与公开 API
                  会立即停止公开访问（返回 404）。
                </li>
              </ul>
            </section>

            <section
              aria-label="提交相似问题"
              className="rounded-[22px] bg-hero p-5 text-white sm:p-6"
            >
              <p className="text-base font-bold">也遇到了类似的问题？</p>
              <p className="mt-2 text-sm leading-6 text-white/75">
                提交你亲身经历的具体场景。新需求默认私有，只有确认公开后才会出现在公开列表。
              </p>
              <Link
                href="/submit"
                className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-lime px-4 text-sm font-bold text-hero hover:bg-[#c5e55c]"
              >
                提交具体问题
              </Link>
            </section>
          </aside>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
