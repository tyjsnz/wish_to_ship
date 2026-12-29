import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Lock } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { ArchiveWishButton } from "@/components/wish/archive-wish-button";
import { PrivacyNotice } from "@/components/wish/privacy-notice";
import { StatusPill } from "@/components/wish/status-pill";
import { VisibilityActions } from "@/components/wish/visibility-actions";
import { WishForm } from "@/components/wish/wish-form";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { AppError } from "@/lib/http/errors";
import { formatUtcDate } from "@/lib/ui/format";
import { getActor } from "@/modules/auth/actor";
import {
  OCCURRENCE_FREQUENCY_LABELS,
  WISH_STATUS_LABELS,
  WISH_VISIBILITY_LABELS,
} from "@/modules/wish/constants";
import type {
  WishPrivateDetail,
  WishStatusHistoryItem,
} from "@/modules/wish/dto";
import { WishTagList } from "@/components/wish/wish-card";
import {
  getPrivateWishForActor,
  listActiveWishCategories,
  listWishStatusHistoryForActor,
} from "@/modules/wish/application/wish-queries";

export const metadata: Metadata = {
  title: "需求详情与管理",
  robots: { index: false, follow: false },
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function ReadOnlyWishFields({ wish }: { wish: WishPrivateDetail }) {
  const items: Array<{ label: string; value: string | null }> = [
    { label: "问题描述", value: wish.problemStatement },
    { label: "目标用户 / 角色", value: wish.targetUser },
    { label: "使用场景", value: wish.usageScenario },
    { label: "当前解决办法", value: wish.currentSolution },
    { label: "期望结果", value: wish.expectedOutcome },
    { label: "影响 / 损失说明", value: wish.impactDescription },
  ];
  return (
    <section
      aria-label="需求内容详情"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-7"
    >
      <h2 className="text-lg font-bold">问题内容</h2>
      <dl className="mt-5 space-y-5">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-sm font-bold">{item.label}</dt>
            <dd className="mt-1.5 text-sm leading-7 break-words whitespace-pre-wrap text-muted">
              {item.value ?? "（未填写）"}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 text-xs text-muted">
        类别：{wish.categoryLabel ?? "未指定"} · 发生频率：
        {OCCURRENCE_FREQUENCY_LABELS[wish.occurrenceFrequency]}
      </p>
    </section>
  );
}

function StatusHistoryList({ history }: { history: WishStatusHistoryItem[] }) {
  return (
    <section
      aria-label="状态历史"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <h2 className="text-lg font-bold">状态历史</h2>
      <p className="mt-1.5 text-xs leading-5 text-muted">
        仅对有权访问此私有详情的人展示；不会出现在公开页面。
      </p>
      <ol className="mt-4 space-y-3">
        {history.map((entry) => (
          <li
            key={entry.id}
            className="rounded-xl border border-line bg-paper p-3 text-xs leading-5"
          >
            <p className="font-semibold text-ink">
              {entry.fromStatus
                ? `${WISH_STATUS_LABELS[entry.fromStatus]} → `
                : "创建 → "}
              {WISH_STATUS_LABELS[entry.toStatus]}
            </p>
            <p className="mt-1 text-muted">{formatDateTime(entry.createdAt)}</p>
            {entry.reason ? (
              <p className="mt-1.5 break-words text-muted">
                归档原因：{entry.reason}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

export default async function WishManagePage({
  params,
  searchParams,
}: {
  params: Promise<{ wishId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { wishId } = await params;
  const queryParams = await searchParams;
  const actor = await getActor();
  if (!actor) {
    const target = `/wishes/edit/${encodeURIComponent(wishId)}`;
    redirect(`/sign-in?callbackUrl=${encodeURIComponent(target)}`);
  }

  let wish: WishPrivateDetail;
  try {
    wish = await getPrivateWishForActor(actor, wishId);
  } catch (error) {
    if (
      error instanceof AppError &&
      (error.code === "WISH_NOT_FOUND" || error.code === "WORKSPACE_NOT_FOUND")
    ) {
      notFound();
    }
    throw error;
  }

  const [categories, history] = await Promise.all([
    listActiveWishCategories(),
    listWishStatusHistoryForActor(actor, wish.id),
  ]);

  const isArchived = wish.status === "archived" || wish.archivedAt !== null;
  const isPublicLive = wish.visibility === "public" && !isArchived;
  const justCreated = queryParams.created === "1";
  const backToListHref = wish.workspaceSlug
    ? `/wishes?workspaceSlug=${encodeURIComponent(wish.workspaceSlug)}`
    : "/wishes";

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-10"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <Link
            href={backToListHref}
            className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-green hover:underline"
          >
            <ArrowLeft aria-hidden="true" size={15} />
            {wish.workspaceSlug ? "返回工作区需求列表" : "返回我的需求"}
          </Link>
          {isPublicLive ? (
            <Link
              href={`/wishes/${wish.slug}`}
              className="inline-flex min-h-10 items-center gap-1 font-semibold text-green hover:underline"
            >
              查看公开页面
              <ArrowUpRight aria-hidden="true" size={15} />
            </Link>
          ) : null}
        </div>

        <header className="mt-4 rounded-[22px] border border-line bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-bold text-green">
              {wish.publicRef}
            </span>
            <StatusPill status={wish.status} />
            <Badge variant={wish.visibility === "public" ? "green" : "neutral"}>
              {wish.visibility === "private" ? (
                <Lock aria-hidden="true" size={12} className="mr-1" />
              ) : null}
              {WISH_VISIBILITY_LABELS[wish.visibility]}
            </Badge>
            {wish.categoryLabel ? (
              <Badge variant="neutral">{wish.categoryLabel}</Badge>
            ) : null}
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-[-0.025em] break-words sm:text-3xl">
            {wish.title}
          </h1>

          <p className="mt-3 text-xs leading-5 text-muted">
            归属：
            {wish.workspaceSlug
              ? `工作区「${wish.workspaceName ?? wish.workspaceSlug}」`
              : "个人需求"}
            {wish.workspaceSlug && wish.workspaceName ? (
              <>
                {" · "}
                <Link
                  href={`/wishes?workspaceSlug=${encodeURIComponent(wish.workspaceSlug)}`}
                  className="text-green hover:underline"
                >
                  工作区标识 {wish.workspaceSlug}
                </Link>
              </>
            ) : null}
            {" · 创建于 "}
            {formatUtcDate(wish.createdAt)}
            {" · 更新于 "}
            {formatUtcDate(wish.updatedAt)}
          </p>

          {wish.tags.length > 0 ? (
            <div className="mt-4">
              <WishTagList tags={wish.tags} />
            </div>
          ) : null}

          {justCreated ? (
            <Notice tone="success" className="mt-5">
              <p className="font-bold">
                需求已提交成功，需求编号：{wish.publicRef}
              </p>
              <p className="mt-1">
                初始状态为「已提交」（submitted）。当前可见性为「
                {WISH_VISIBILITY_LABELS[wish.visibility]}」。
                {isPublicLive
                  ? "你的需求已出现在公开列表中，可随时转为私有。"
                  : "当前为私有或不可公开状态，只有你有权限的人员可查看。"}
                后续证据收集与人工分诊将在 M3 开放。
              </p>
            </Notice>
          ) : null}

          {isArchived ? (
            <Notice tone="warning" className="mt-5">
              此需求已归档（
              {wish.archivedAt ? formatUtcDate(wish.archivedAt) : ""}
              ），公开页面与列表已隐藏，不能编辑内容、修改可见性或重复归档。
            </Notice>
          ) : null}
        </header>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.12fr_0.88fr]">
          <div className="space-y-6">
            {wish.permissions.canEdit ? (
              <WishForm
                mode="edit"
                initialWish={wish}
                categories={categories}
              />
            ) : (
              <>
                {!isArchived && wish.workspaceSlug ? (
                  <Notice tone="info" className="mb-6">
                    你是该工作区的当前成员，可查看此需求内容（只读）；只有需求创建者本人（仍为成员）或工作区
                    Owner / Admin 可以编辑、修改可见性或归档。
                  </Notice>
                ) : null}
                <ReadOnlyWishFields wish={wish} />
              </>
            )}
            <StatusHistoryList history={history} />
          </div>

          <div className="space-y-6 lg:sticky lg:top-24">
            {wish.permissions.canChangeVisibility ? (
              <>
                <VisibilityActions
                  wishId={wish.id}
                  visibility={wish.visibility}
                />
                <PrivacyNotice
                  visibility={wish.visibility}
                  workspaceName={wish.workspaceName}
                />
              </>
            ) : null}

            {wish.permissions.canArchive ? (
              <ArchiveWishButton wishId={wish.id} />
            ) : null}

            <section
              aria-label="角色与权限说明"
              className="rounded-[22px] border border-line bg-white p-5 text-xs leading-6 text-muted sm:p-6"
            >
              <h2 className="text-sm font-bold text-ink">权限说明</h2>
              <p className="mt-2">
                {wish.workspaceSlug
                  ? "工作区需求：当前有效成员可查看；创建者本人（仍为成员）、Owner、Admin 可管理。已退出工作区的创建者会失去访问权限（404）。"
                  : "个人需求：仅你本人可查看和管理。平台审核员不会因角色自动获得你的私有需求读取权。"}
              </p>
              {wish.workspaceSlug ? (
                <p className="mt-2 text-muted">
                  工作区成员角色：可在「工作区概览 →
                  成员」中查看。管理操作会写入审计日志。
                </p>
              ) : null}
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
