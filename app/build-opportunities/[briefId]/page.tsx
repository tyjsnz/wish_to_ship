import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, ShieldCheck } from "lucide-react";

import { ApplyForm } from "@/components/build/apply-form";
import { BriefContentView } from "@/components/build/brief-content-view";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { EvidenceSummaryPanel } from "@/components/wish/evidence-summary-panel";
import { AppError } from "@/lib/http/errors";
import { getPrismaClient } from "@/lib/db/prisma";
import { formatUtcDate } from "@/lib/ui/format";
import { getActor } from "@/modules/auth/actor";
import { getPublicOpportunityDetail } from "@/modules/brief/application/opportunity-queries";
import type {
  BriefContentDto,
  PublicOpportunityDetail,
} from "@/modules/brief/dto";
import { getMyApplicationForBrief } from "@/modules/build/application/application-service";

// 2026-12-31 M4 (ADR-0006 §3): anonymous public opportunity detail.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ briefId: string }>;
}): Promise<Metadata> {
  const { briefId } = await params;
  try {
    const opportunity = await getPublicOpportunityDetail(briefId);
    return {
      title: `${opportunity.title} · 建造机会`,
      description: opportunity.problemContext.slice(0, 160),
      alternates: { canonical: `/build-opportunities/${opportunity.briefId}` },
    };
  } catch (error) {
    if (error instanceof AppError && error.code === "OPPORTUNITY_NOT_FOUND") {
      return {
        title: "建造机会未找到",
        robots: { index: false, follow: false },
      };
    }
    throw error;
  }
}

function toBriefContent(opportunity: PublicOpportunityDetail): BriefContentDto {
  return {
    problemContext: opportunity.problemContext,
    targetUsers: opportunity.targetUsers,
    goals: opportunity.goals,
    mvpScope: opportunity.mvpScope,
    nonGoals: opportunity.nonGoals,
    userScenarios: opportunity.userScenarios,
    functionalRequirements: opportunity.functionalRequirements,
    acceptanceCriteria: opportunity.acceptanceCriteria,
    risks: opportunity.risks,
    referenceLinks: opportunity.referenceLinks,
    openQuestions: opportunity.openQuestions,
  };
}

export default async function BuildOpportunityDetailPage({
  params,
}: {
  params: Promise<{ briefId: string }>;
}) {
  const { briefId } = await params;
  let opportunity: PublicOpportunityDetail;
  try {
    opportunity = await getPublicOpportunityDetail(briefId);
  } catch (error) {
    if (error instanceof AppError && error.code === "OPPORTUNITY_NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  const actor = await getActor();
  const briefRow = await getPrismaClient().brief.findUnique({
    where: { id: briefId },
    select: { wish: { select: { ownerUserId: true } } },
  });
  const isOwner = Boolean(
    actor && briefRow && briefRow.wish.ownerUserId === actor.id,
  );
  const existingApplication =
    actor && !isOwner ? await getMyApplicationForBrief(actor, briefId) : null;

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
            href="/build-opportunities"
            className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-green hover:underline"
          >
            <ArrowLeft aria-hidden="true" size={15} />
            返回公开建造机会
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-mono text-xs">{opportunity.wishPublicRef}</span>
        </nav>

        <div className="grid items-start gap-6 lg:grid-cols-[1.45fr_0.55fr]">
          <div className="space-y-6">
            <section className="rounded-[22px] border border-line bg-white p-5 sm:p-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold text-green">
                  {opportunity.wishPublicRef}
                </span>
                <span className="rounded-full bg-lime px-2.5 py-1 text-xs font-bold text-hero">
                  Brief v{opportunity.version}
                </span>
                <span className="text-xs text-muted">
                  发布日期：{formatUtcDate(opportunity.publishedAt)}
                </span>
              </div>
              <h1 className="mt-4 text-2xl leading-9 font-bold tracking-[-0.025em] break-words sm:text-3xl">
                {opportunity.title}
              </h1>
              <p className="mt-3 text-sm leading-6 text-muted">
                本页只展示已公开确认的 Brief
                内容与公开证据汇总计数，不展示需求提出者或工作区身份信息。
              </p>
              <div className="mt-5 border-t border-line pt-5">
                <BriefContentView content={toBriefContent(opportunity)} />
              </div>
            </section>

            <section
              aria-label="公开证据摘要"
              className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
            >
              <h2 className="text-base font-bold">公开证据摘要</h2>
              <p className="mt-2 text-sm leading-6 text-muted">
                仅展示经授权公开的真实证据汇总计数，不公开证据正文、来源标签或提交者身份。
              </p>
              <div className="mt-4 border-t border-line pt-4">
                <EvidenceSummaryPanel summary={opportunity.evidenceSummary} />
              </div>
            </section>
          </div>

          <aside className="space-y-5 lg:sticky lg:top-24">
            <ApplyForm
              briefId={opportunity.briefId}
              isLoggedIn={Boolean(actor)}
              isOwner={isOwner}
              existingApplication={existingApplication}
            />

            <section
              aria-label="对应需求"
              className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
            >
              <p className="text-sm font-bold">对应公开需求</p>
              <p className="mt-2 text-sm leading-6 text-muted">
                该建造机会由一条公开需求经验证、Brief
                确认并发布后产生。需求的问题背景与当前解决办法可在公开需求页查看。
              </p>
              <Link
                href={`/wishes/${opportunity.wishSlug}`}
                className="mt-3 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-green hover:underline"
              >
                查看公开需求页
                <ArrowUpRight aria-hidden="true" size={15} />
              </Link>
            </section>

            <section
              aria-label="公开范围说明"
              className="rounded-[22px] bg-hero p-5 text-white sm:p-6"
            >
              <p className="flex items-center gap-2 text-sm font-bold">
                <ShieldCheck
                  aria-hidden="true"
                  size={18}
                  className="text-lime"
                />
                申请与认领规则
              </p>
              <ul className="mt-3 space-y-2.5 text-xs leading-6 text-white/78">
                <li>
                  提交承接申请只表示意向，状态为「待处理」，不创建项目、不改变需求状态。
                </li>
                <li>
                  只有需求负责人接受申请后，才会创建「进行中」的建造项目并记录状态历史。
                </li>
                <li>
                  同一个 Brief
                  可以接受多个不同申请人的独立实现；需求负责人不能申请自己的需求。
                </li>
              </ul>
            </section>
          </aside>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
