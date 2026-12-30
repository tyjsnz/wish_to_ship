import Link from "next/link";
import { ArrowUpRight, EyeOff, Globe2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  OCCURRENCE_FREQUENCY_LABELS,
  WISH_VISIBILITY_LABELS,
} from "@/modules/wish/constants";
import type { PublicWishSummary, WishPrivateDetail } from "@/modules/wish/dto";
import { formatUtcDate } from "@/lib/ui/format";
import { StatusPill } from "./status-pill";
import { EvidenceSummaryPanel } from "./evidence-summary-panel";

// 2026-12-30 M2: plain-text React rendering only; never render unescaped HTML.

export function WishTagList({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <ul aria-label="标签" className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li
          key={tag}
          className="rounded-full border border-line bg-paper px-2 py-0.5 text-xs text-muted"
        >
          {tag}
        </li>
      ))}
    </ul>
  );
}

export function WishCard({ wish }: { wish: PublicWishSummary }) {
  return (
    <article className="flex h-full flex-col rounded-card border border-line bg-white p-5 transition-colors hover:border-green/40 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={wish.status} />
        {wish.categoryLabel ? (
          <Badge variant="neutral">{wish.categoryLabel}</Badge>
        ) : null}
        <span className="ml-auto font-mono text-xs text-muted">
          {wish.publicRef}
        </span>
      </div>

      <h3 className="mt-4 text-lg leading-7 font-bold tracking-[-0.015em] break-words">
        <Link
          href={`/wishes/${wish.slug}`}
          className="rounded-md hover:text-green focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-green"
        >
          {wish.title}
        </Link>
      </h3>

      <p className="mt-3 line-clamp-3 text-sm leading-6 break-words text-muted">
        {wish.summary}
      </p>

      {wish.tags.length > 0 ? (
        <div className="mt-4">
          <WishTagList tags={wish.tags} />
        </div>
      ) : null}

      <div className="mt-4 rounded-xl border border-line/70 bg-paper/60 px-3 py-2.5">
        <EvidenceSummaryPanel summary={wish.evidenceSummary} compact />
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-5 text-xs text-muted">
        <span>
          频率：{OCCURRENCE_FREQUENCY_LABELS[wish.occurrenceFrequency]} · 发布于{" "}
          {formatUtcDate(wish.createdAt)}
        </span>
        <Link
          href={`/wishes/${wish.slug}`}
          className="inline-flex items-center gap-1 font-semibold text-green hover:underline"
        >
          查看详情
          <ArrowUpRight aria-hidden="true" size={14} />
        </Link>
      </div>
    </article>
  );
}

export function PrivateWishCard({ wish }: { wish: WishPrivateDetail }) {
  const isPublic = wish.visibility === "public";
  return (
    <article className="rounded-card border border-line bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={wish.status} />
        <Badge variant={isPublic ? "green" : "neutral"}>
          {isPublic ? (
            <Globe2 aria-hidden="true" size={12} className="mr-1" />
          ) : (
            <EyeOff aria-hidden="true" size={12} className="mr-1" />
          )}
          {WISH_VISIBILITY_LABELS[wish.visibility]}
        </Badge>
        {wish.categoryLabel ? (
          <Badge variant="neutral">{wish.categoryLabel}</Badge>
        ) : null}
        <span className="ml-auto font-mono text-xs text-muted">
          {wish.publicRef}
        </span>
      </div>

      <h3 className="mt-4 text-lg leading-7 font-bold tracking-[-0.015em] break-words">
        <Link
          href={`/wishes/edit/${wish.id}`}
          className="rounded-md hover:text-green focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-green"
        >
          {wish.title}
        </Link>
      </h3>

      <p className="mt-2 text-xs text-muted">
        {wish.workspaceSlug
          ? `工作区：${wish.workspaceName ?? wish.workspaceSlug}`
          : "个人需求（不属于工作区）"}
      </p>

      <p className="mt-3 line-clamp-2 text-sm leading-6 break-words text-muted">
        {wish.summary}
      </p>

      {wish.tags.length > 0 ? (
        <div className="mt-4">
          <WishTagList tags={wish.tags} />
        </div>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-xs text-muted">
        <span>
          更新于 {formatUtcDate(wish.updatedAt)} · 频率：
          {OCCURRENCE_FREQUENCY_LABELS[wish.occurrenceFrequency]}
        </span>
        <div className="flex flex-wrap items-center gap-4">
          {isPublic && wish.status !== "archived" ? (
            <Link
              href={`/wishes/${wish.slug}`}
              className="font-semibold text-muted hover:text-green hover:underline"
            >
              查看公开页
            </Link>
          ) : null}
          <Link
            href={`/wishes/edit/${wish.id}`}
            className="inline-flex items-center gap-1 font-semibold text-green hover:underline"
          >
            {wish.permissions.canEdit ? "管理需求" : "查看详情"}
            <ArrowUpRight aria-hidden="true" size={14} />
          </Link>
        </div>
      </div>
    </article>
  );
}
