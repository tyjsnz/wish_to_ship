import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Lock } from "lucide-react";

import { TesterAuthorizationPanel } from "@/components/feedback/tester-authorization-panel";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { ArchiveWishButton } from "@/components/wish/archive-wish-button";
import { PrivacyNotice } from "@/components/wish/privacy-notice";
import { StatusPill } from "@/components/wish/status-pill";
import { VisibilityActions } from "@/components/wish/visibility-actions";
import { WishForm } from "@/components/wish/wish-form";
import { WishBriefPanel } from "@/components/wish/wish-brief-panel";
import {
  WishGovernancePanel,
  type GovernanceReadinessView,
} from "@/components/wish/wish-governance-panel";
import { StatusHistoryList } from "@/components/wish/status-history-list";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { AppError } from "@/lib/http/errors";
import { formatUtcDate } from "@/lib/ui/format";
import { getActor } from "@/modules/auth/actor";
import { listAssessmentsForActor } from "@/modules/assessment/application/assessment-queries";
import { getBriefForActor } from "@/modules/brief/application/brief-service";
import type { BriefDto } from "@/modules/brief/dto";
import { listApplicationsForBriefActor } from "@/modules/build/application/application-service";
import type { BuildApplicationDto } from "@/modules/build/dto";
import { EVIDENCE_TYPE_LABELS } from "@/modules/evidence/constants";
import { getTesterPanelForActor } from "@/modules/feedback/application/tester-service";
import { TESTER_AUTHORIZABLE_WISH_STATUSES } from "@/modules/feedback/constants";
import type { TesterPanelView } from "@/modules/feedback/dto";
import { WishEvidencePanel } from "@/components/wish/wish-evidence-panel";
import { listEvidenceForActor } from "@/modules/evidence/application/evidence-queries";
import {
  OCCURRENCE_FREQUENCY_LABELS,
  WISH_STATUSES,
  WISH_VISIBILITY_LABELS,
} from "@/modules/wish/constants";
import type { WishPrivateDetail } from "@/modules/wish/dto";
import { WishTagList } from "@/components/wish/wish-card";
import {
  READINESS_CONDITION_LABELS,
  getWishReadinessForActor,
} from "@/modules/wish/application/readiness-policy";
import {
  isM5TransitionAllowed,
  isTransitionReasonRequired,
} from "@/modules/wish/application/transition-policy";
import {
  getPrivateWishForActor,
  listActiveWishCategories,
  listWishStatusHistoryForActor,
} from "@/modules/wish/application/wish-queries";
import { listWorkspacesForActor } from "@/modules/workspace/application/workspace-service";

export const metadata: Metadata = {
  title: "需求详情与管理",
  robots: { index: false, follow: false },
};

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

  const [categories, history, evidence] = await Promise.all([
    listActiveWishCategories(),
    listWishStatusHistoryForActor(actor, wish.id),
    listEvidenceForActor(actor, wish.id),
  ]);

  const isArchived = wish.status === "archived" || wish.archivedAt !== null;
  const isPublicLive = wish.visibility === "public" && !isArchived;
  const justCreated = queryParams.created === "1";
  const backToListHref = wish.workspaceSlug
    ? `/wishes?workspaceSlug=${encodeURIComponent(wish.workspaceSlug)}`
    : "/wishes";

  // 2026-12-31: governance actions are available to the same managers who may edit,
  // plus archived wishes where the personal creator or workspace Owner/Admin may restore.
  let isManager = wish.permissions.canEdit;
  if (!isManager && isArchived) {
    if (wish.workspaceId === null) {
      isManager = wish.ownerUserId === actor.id;
    } else if (wish.workspaceSlug) {
      const workspaces = await listWorkspacesForActor(actor);
      const role = workspaces.find(
        (item) => item.slug === wish.workspaceSlug,
      )?.role;
      isManager = role === "owner" || role === "admin";
    }
  }

  let governance: {
    transitions: Array<{
      toStatus: (typeof WISH_STATUSES)[number];
      reasonRequired: boolean;
    }>;
    readiness: GovernanceReadinessView;
    assessments: Awaited<ReturnType<typeof listAssessmentsForActor>>;
    evidenceOptions: Array<{ id: string; label: string }>;
  } | null = null;

  if (isManager) {
    const [readinessRaw, assessments] = await Promise.all([
      getWishReadinessForActor(actor, wish.id),
      listAssessmentsForActor(actor, wish.id),
    ]);
    governance = {
      transitions: WISH_STATUSES.filter((to) =>
        isM5TransitionAllowed(wish.status, to),
      ).map((to) => ({
        toStatus: to,
        reasonRequired: isTransitionReasonRequired({
          fromStatus: wish.status,
          toStatus: to,
          governanceScope: "private_manager",
          exceptionApproved: false,
        }),
      })),
      readiness: {
        policyVersion: readinessRaw.policyVersion,
        ready: readinessRaw.ready,
        missingConditions: [...readinessRaw.missingConditions],
        checks: readinessRaw.checks.map((check) => ({
          code: check.code,
          label: READINESS_CONDITION_LABELS[check.code],
          satisfied: check.satisfied,
          waivable: check.waivable,
        })),
      },
      assessments,
      evidenceOptions: evidence.map((item) => ({
        id: item.id,
        label: `${EVIDENCE_TYPE_LABELS[item.evidenceType]} · ${item.summary.slice(0, 26)}`,
      })),
    };
  }

  let brief: BriefDto | null = null;
  let briefApplications: BuildApplicationDto[] = [];
  if (isManager) {
    brief = await getBriefForActor(actor, wish.id);
    if (brief) {
      const result = await listApplicationsForBriefActor(actor, brief.id);
      briefApplications = result.items;
    }
  }

  let testerPanel: TesterPanelView | null = null;
  let canAuthorizeTesters = false;
  if (isManager) {
    canAuthorizeTesters =
      !isArchived &&
      (TESTER_AUTHORIZABLE_WISH_STATUSES as readonly string[]).includes(
        wish.status,
      );
    try {
      testerPanel = await getTesterPanelForActor(actor, wish.id);
    } catch {
      testerPanel = null;
    }
  }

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
                你可以在本页继续添加证据、推进分诊与验证，并填写五维机会评估。
              </p>
            </Notice>
          ) : null}

          {isArchived ? (
            <Notice tone="warning" className="mt-5">
              此需求已归档（
              {wish.archivedAt ? formatUtcDate(wish.archivedAt) : ""}
              ），公开页面与列表已隐藏，不能编辑内容或修改可见性。
              {isManager
                ? "个人需求创建者或工作区 Owner / Admin 可在下方「推进状态与机会评估」中填写原因并恢复至「分诊中」。"
                : "如确需恢复，请联系需求创建者或工作区 Owner / Admin。"}
            </Notice>
          ) : null}
        </header>

        {governance ? (
          <div className="mt-6">
            <WishGovernancePanel
              wishId={wish.id}
              status={wish.status}
              transitions={governance.transitions}
              readiness={governance.readiness}
              assessments={governance.assessments}
              evidenceOptions={governance.evidenceOptions}
            />
          </div>
        ) : null}

        {isManager ? (
          <div className="mt-6">
            <WishBriefPanel
              wishId={wish.id}
              wishStatus={wish.status}
              wishVisibility={wish.visibility}
              canEditWish={wish.permissions.canEdit}
              initialBrief={brief}
              initialApplications={briefApplications}
            />
          </div>
        ) : null}

        {isManager && testerPanel ? (
          <div className="mt-6">
            <TesterAuthorizationPanel
              wishId={wish.id}
              panel={testerPanel}
              canAuthorize={canAuthorizeTesters}
            />
          </div>
        ) : null}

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

            <WishEvidencePanel
              wishId={wish.id}
              wishVisibility={wish.visibility}
              isWorkspaceWishBoolean={!!wish.workspaceSlug}
              isArchived={
                wish.status === "archived" || wish.archivedAt !== null
              }
              initialEvidence={evidence}
            />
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
