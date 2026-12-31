import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { AppError } from "@/lib/http/errors";
import { formatUtcDate } from "@/lib/ui/format";
import { getActor } from "@/modules/auth/actor";
import { getPublicShippedBySlug } from "@/modules/feedback/application/shipped-service";
import type { ShippedCaseDetail } from "@/modules/feedback/dto";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const shippedCase = await getPublicShippedBySlug(slug);
    return {
      title: `${shippedCase.title} · 已交付案例`,
      description: shippedCase.summary.slice(0, 160),
      alternates: { canonical: `/shipped/${shippedCase.wishSlug}` },
    };
  } catch (error) {
    if (error instanceof AppError && error.code === "SHIPPED_CASE_NOT_FOUND") {
      return { title: "案例未找到", robots: { index: false, follow: false } };
    }
    throw error;
  }
}

function safeHttpUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function DeliveryLink({ label, url }: { label: string; url: string | null }) {
  const safe = safeHttpUrl(url);
  if (!safe) return null;
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="text-sm font-semibold break-all text-green hover:underline"
    >
      {label}
    </a>
  );
}

export default async function ShippedDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let shippedCase: ShippedCaseDetail;
  try {
    shippedCase = await getPublicShippedBySlug(slug);
  } catch (error) {
    if (error instanceof AppError && error.code === "SHIPPED_CASE_NOT_FOUND") {
      notFound();
    }
    throw error;
  }
  const actor = await getActor();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-10"
      >
        <Link
          href="/shipped"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-green hover:underline"
        >
          <ArrowLeft aria-hidden="true" size={15} />
          返回已交付案例
        </Link>

        <header className="mt-3 rounded-[22px] border border-line bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-bold text-green">
              {shippedCase.wishPublicRef}
            </span>
            <Badge variant="green">已采用</Badge>
            {shippedCase.categoryLabel ? (
              <Badge variant="neutral">{shippedCase.categoryLabel}</Badge>
            ) : null}
            <span className="text-xs text-muted">
              采用于 {formatUtcDate(shippedCase.adoptedAt)}
            </span>
          </div>
          <h1 className="mt-3 text-3xl leading-tight font-bold tracking-[-0.03em] break-words">
            {shippedCase.title}
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-muted">
            {shippedCase.summary}
          </p>
          {shippedCase.tags.length > 0 ? (
            <p className="mt-3 text-xs text-muted">
              {shippedCase.tags.map((tag) => `#${tag}`).join(" ")}
            </p>
          ) : null}
          <p className="mt-3 text-sm text-muted">
            建造者：
            <span className="font-semibold text-ink">
              {shippedCase.builderDisplayName}
            </span>
            {" · "}
            <Link
              href={`/wishes/${shippedCase.wishSlug}`}
              className="font-semibold text-green hover:underline"
            >
              查看公开需求
            </Link>
          </p>
        </header>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <section
            aria-label="交付物"
            className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
          >
            <h2 className="text-base font-bold">交付物</h2>
            <div className="mt-3 flex flex-wrap gap-4">
              <DeliveryLink
                label="演示环境"
                url={shippedCase.delivery.demoUrl}
              />
              <DeliveryLink
                label="发布 / 下载"
                url={shippedCase.delivery.releaseUrl}
              />
              <DeliveryLink label="源码" url={shippedCase.delivery.sourceUrl} />
              <DeliveryLink
                label="文档"
                url={shippedCase.delivery.documentationUrl}
              />
            </div>
            <div className="mt-4 rounded-xl bg-paper/70 p-4">
              <h3 className="text-xs font-semibold text-muted">完成说明</h3>
              <p className="mt-1 text-sm leading-6 whitespace-pre-wrap">
                {shippedCase.delivery.summary}
              </p>
            </div>
            <div className="mt-3 rounded-xl bg-paper/70 p-4">
              <h3 className="text-xs font-semibold text-muted">已知限制</h3>
              <p className="mt-1 text-sm leading-6 whitespace-pre-wrap">
                {shippedCase.delivery.knownLimitations}
              </p>
            </div>
            {shippedCase.delivery.reviewedAt ? (
              <p className="mt-3 text-xs text-muted">
                交付审核于 {formatUtcDate(shippedCase.delivery.reviewedAt)}
              </p>
            ) : null}
          </section>

          <section
            aria-label="试用反馈统计"
            className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
          >
            <h2 className="text-base font-bold">真实试用支撑</h2>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-green-soft p-4">
                <dt className="text-xs font-semibold text-muted">
                  有效正向反馈
                </dt>
                <dd
                  className="mt-1 font-mono text-2xl font-bold text-green"
                  data-testid="shipped-positive-count"
                >
                  {shippedCase.positiveTesterCount}
                </dd>
              </div>
              <div className="rounded-xl bg-paper p-4">
                <dt className="text-xs font-semibold text-muted">
                  有效试用反馈
                </dt>
                <dd
                  className="mt-1 font-mono text-2xl font-bold text-ink"
                  data-testid="shipped-trial-count"
                >
                  {shippedCase.trialTesterCount}
                </dd>
              </div>
            </dl>
            <Notice tone="info" className="mt-4">
              采用依据是真实的试用反馈：未完成试用或未解决核心问题的反馈不计入正向反馈，已撤回的反馈不计入统计。为保护参与者，公开页面不展示测试者身份与反馈正文。
            </Notice>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
