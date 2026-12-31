import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Notice } from "@/components/ui/notice";
import { PublicWishContentView } from "@/components/wish/public-wish-content-view";
import { StatusHistoryList } from "@/components/wish/status-history-list";
import { WishEvidencePanel } from "@/components/wish/wish-evidence-panel";
import {
  WishGovernancePanel,
  type GovernanceReadinessView,
} from "@/components/wish/wish-governance-panel";
import { getPrismaClient } from "@/lib/db/prisma";
import { AppError } from "@/lib/http/errors";
import { getActor } from "@/modules/auth/actor";
import { listAssessmentsForActor } from "@/modules/assessment/application/assessment-queries";
import { getPublicEvidenceSummary } from "@/modules/evidence/application/evidence-summary";
import { listEvidenceForActor } from "@/modules/evidence/application/evidence-queries";
import { EVIDENCE_TYPE_LABELS } from "@/modules/evidence/constants";
import { toPublicWishDetail } from "@/modules/wish/dto";
import { loadGovernanceWish } from "@/modules/wish/application/governance-access";
import {
  READINESS_CONDITION_LABELS,
  getWishReadinessForActor,
} from "@/modules/wish/application/readiness-policy";
import {
  isM5TransitionAllowed,
  isTransitionReasonRequired,
  isWishStatusValue,
} from "@/modules/wish/application/transition-policy";
import { toPrivateWishSource } from "@/modules/wish/application/access";
import { WISH_STATUSES, type WishStatus } from "@/modules/wish/constants";
import { listWishStatusHistoryForActor } from "@/modules/wish/application/wish-queries";

export const metadata: Metadata = {
  title: "审核与推进",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function buildTransitions(status: WishStatus) {
  return WISH_STATUSES.filter((to) => isM5TransitionAllowed(status, to)).map(
    (to) => ({
      toStatus: to,
      reasonRequired: isTransitionReasonRequired({
        fromStatus: status,
        toStatus: to,
        governanceScope: "public_moderator",
        exceptionApproved: false,
      }),
    }),
  );
}

export default async function ModerationWishPage({
  params,
}: {
  params: Promise<{ wishId: string }>;
}) {
  const { wishId } = await params;
  const actor = await getActor();
  if (!actor) {
    redirect(
      `/sign-in?callbackUrl=${encodeURIComponent(`/moderation/wishes/${wishId}`)}`,
    );
  }
  if (!actor.isPlatformModerator) {
    redirect("/moderation");
  }

  const db = getPrismaClient();
  let context: Awaited<ReturnType<typeof loadGovernanceWish>>;
  try {
    context = await loadGovernanceWish(db, wishId, actor);
  } catch (error) {
    if (error instanceof AppError && error.code === "WISH_NOT_FOUND") {
      notFound();
    }
    throw error;
  }
  if (context.accessKind === "private") {
    // Managers edit through the private page; this route stays public-only moderation.
    redirect(`/wishes/edit/${context.wish.id}`);
  }

  const { wish } = context;
  const [summary, evidence, assessments, history, readinessRaw] =
    await Promise.all([
      getPublicEvidenceSummary(db, wish.id),
      listEvidenceForActor(actor, wish.id),
      listAssessmentsForActor(actor, wish.id),
      listWishStatusHistoryForActor(actor, wish.id),
      getWishReadinessForActor(actor, wish.id),
    ]);

  const publicDetail = toPublicWishDetail(toPrivateWishSource(wish), summary);
  const readiness: GovernanceReadinessView = {
    policyVersion: readinessRaw.policyVersion,
    ready: readinessRaw.ready,
    missingConditions: [...readinessRaw.missingConditions],
    checks: readinessRaw.checks.map((check) => ({
      code: check.code,
      label: READINESS_CONDITION_LABELS[check.code],
      satisfied: check.satisfied,
      waivable: check.waivable,
    })),
  };
  const currentStatus: WishStatus = isWishStatusValue(wish.status)
    ? wish.status
    : "submitted";
  const isArchived = currentStatus === "archived" || wish.archivedAt !== null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[980px] flex-1 px-4 py-8 sm:px-7 sm:py-10"
      >
        <Link
          href="/moderation"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-green hover:underline"
        >
          <ArrowLeft aria-hidden="true" size={15} />
          返回审核队列
        </Link>

        <Notice tone="info" className="mt-4">
          你正在以平台审核员身份处理公开需求。你只能看到公开范围的证据与内容；不会看到创建者身份、私有证据或私有工作区数据。建议每次操作都填写清晰原因。
        </Notice>

        <div className="mt-6 space-y-6">
          <PublicWishContentView wish={publicDetail} headingLevel="h1" />

          <WishGovernancePanel
            wishId={wish.id}
            status={currentStatus}
            transitions={buildTransitions(currentStatus)}
            readiness={readiness}
            assessments={assessments}
            evidenceOptions={evidence.map((item) => ({
              id: item.id,
              label: `${EVIDENCE_TYPE_LABELS[item.evidenceType]} · ${item.summary.slice(0, 26)}`,
            }))}
          />

          <WishEvidencePanel
            wishId={wish.id}
            wishVisibility="public"
            isWorkspaceWishBoolean={false}
            isArchived={isArchived}
            initialEvidence={evidence}
          />

          <StatusHistoryList history={history} />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
