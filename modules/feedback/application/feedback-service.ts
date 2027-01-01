import type { Prisma } from "@/lib/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { hasPrismaErrorCode } from "@/lib/db/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/http/rate-limit";
import { parseInput } from "@/lib/http/validation";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import { toDeliveryDto } from "@/modules/build/application/delivery-service";
import {
  buildActionForbidden,
  deliveryNotFound,
  deliveryStateConflict,
} from "@/modules/build/errors";
import {
  collectWishManagerUserIds,
  createNotifications,
} from "@/modules/notification/service";
import {
  getActiveWorkspaceRole,
  isUuid,
  lockWishRow,
  type WishDbClient,
} from "@/modules/wish/application/access";
import {
  canonicalizeJson,
  lockActorRowForCreate,
  parseIdempotencyKeyHeader,
  sha256Hex,
} from "@/modules/wish/application/wish-service";
import {
  canManageWish,
  canViewPrivateWish,
} from "@/modules/wish/application/policy";
import { idempotencyConflict } from "@/modules/wish/errors";
import type { TesterBasis } from "../constants";
import { feedbackDuplicate, feedbackNotFound } from "../errors";
import {
  toFeedbackDto,
  type AdoptionFeedbackDto,
  type DeliveryFeedbackView,
} from "../dto";
import {
  feedbackCreateSchema,
  feedbackWithdrawSchema,
  type FeedbackCreateInput,
  type FeedbackWithdrawInput,
} from "../validation";
import { evaluateAdoptionForWish } from "./adoption-policy";
import { findActiveTesterAuthorization } from "./tester-service";

const FEEDBACK_IDEMPOTENCY_SCOPE = "feedback.create";

// 2026-12-31 M5 (ADR-0007 §2.4/§2.6): tester feedback submission, withdrawal (with immediate
// adoption re-evaluation) and scoped reads. Feedback is append-only; withdrawal is a soft flag.

const FEEDBACK_INCLUDE = {
  submitter: { select: { displayName: true } },
} satisfies Prisma.AdoptionFeedbackInclude;

type FeedbackWithSubmitter = Prisma.AdoptionFeedbackGetPayload<{
  include: typeof FEEDBACK_INCLUDE;
}>;

type DeliveryRow = Prisma.DeliveryGetPayload<Record<string, never>>;

interface DeliveryContext {
  delivery: DeliveryRow;
  project: {
    id: string;
    title: string;
    status: string;
    builderUserId: string;
    builder: { displayName: string };
  };
  wish: {
    id: string;
    title: string;
    slug: string;
    publicRef: string;
    status: string;
    visibility: string;
    archivedAt: Date | null;
    ownerUserId: string;
    workspaceId: string | null;
  };
}

async function loadDeliveryContext(
  db: WishDbClient,
  deliveryId: string,
): Promise<DeliveryContext | null> {
  const delivery = await db.delivery.findUnique({
    where: { id: deliveryId },
    include: {
      project: {
        include: {
          builder: { select: { displayName: true } },
          brief: {
            include: {
              wish: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                  publicRef: true,
                  status: true,
                  visibility: true,
                  archivedAt: true,
                  ownerUserId: true,
                  workspaceId: true,
                },
              },
            },
          },
        },
      },
    },
  });
  if (!delivery) return null;
  const project = delivery.project;
  return {
    delivery,
    project: {
      id: project.id,
      title: project.title,
      status: project.status,
      builderUserId: project.builderUserId,
      builder: project.builder,
    },
    wish: project.brief.wish,
  };
}

async function isLatestDelivery(
  db: WishDbClient,
  projectId: string,
  deliveryId: string,
): Promise<boolean> {
  const latest = await db.delivery.findFirst({
    where: { buildProjectId: projectId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  return latest?.id === deliveryId;
}

/**
 * Submit trial feedback for the current delivery. Only the Wish owner (implicit tester basis) or a
 * tester with an active authorization may submit; the basis and authorization reference are frozen
 * server-side at submission time.
 */
export async function submitFeedback(
  actor: Actor,
  deliveryId: string,
  input: unknown,
  meta: { requestId?: string; idempotencyKeyHeader?: string | null } = {},
): Promise<{ feedback: AdoptionFeedbackDto }> {
  const parsed: FeedbackCreateInput = parseInput(feedbackCreateSchema, input);
  if (!isUuid(deliveryId)) {
    throw deliveryNotFound();
  }
  const idempotencyKey = parseIdempotencyKeyHeader(meta.idempotencyKeyHeader);
  const keyHash = idempotencyKey ? sha256Hex(idempotencyKey) : null;
  const requestHash = keyHash
    ? sha256Hex(
        canonicalizeJson({
          deliveryId: deliveryId.toLowerCase(),
          triedProduct: parsed.triedProduct,
          solvedCoreProblem: parsed.solvedCoreProblem,
          continuedUseIntent: parsed.continuedUseIntent,
          feedback: parsed.feedback,
        }),
      )
    : null;
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    await lockActorRowForCreate(tx, actor.id);
    if (keyHash && requestHash) {
      const existing = await tx.idempotencyKey.findUnique({
        where: {
          actorUserId_scope_keyHash: {
            actorUserId: actor.id,
            scope: FEEDBACK_IDEMPOTENCY_SCOPE,
            keyHash,
          },
        },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw idempotencyConflict();
        }
        const original = existing.resourceId
          ? await tx.adoptionFeedback.findUnique({
              where: { id: existing.resourceId },
              include: FEEDBACK_INCLUDE,
            })
          : null;
        if (
          !original ||
          original.deliveryId !== deliveryId ||
          original.submittedBy !== actor.id
        ) {
          throw feedbackNotFound();
        }
        return { feedback: toFeedbackDto(original) };
      }
    }
    await enforceRateLimit(tx, actor.id, RATE_LIMITS.feedbackCreate);
    const ctx = await loadDeliveryContext(tx, deliveryId);
    if (!ctx) {
      throw deliveryNotFound();
    }
    const { delivery, project, wish } = ctx;
    const workspaceRole = wish.workspaceId
      ? await getActiveWorkspaceRole(tx, actor.id, wish.workspaceId)
      : null;
    const isOwner = wish.ownerUserId === actor.id;
    const isBuilder = project.builderUserId === actor.id;
    const canViewWish = canViewPrivateWish(wish, actor.id, workspaceRole);
    const publicModerator =
      actor.isPlatformModerator &&
      wish.visibility === "public" &&
      wish.archivedAt === null;
    const authorization = isOwner
      ? null
      : await findActiveTesterAuthorization(tx, wish.id, actor.id);

    // Invisible delivery → identical 404; visible but unauthorized → 403.
    if (
      !canViewWish &&
      !publicModerator &&
      !isOwner &&
      !authorization &&
      !isBuilder
    ) {
      throw deliveryNotFound();
    }
    if (isBuilder || (!isOwner && !authorization)) {
      throw buildActionForbidden();
    }

    await lockWishRow(tx, wish.id);

    if (wish.archivedAt !== null) {
      throw deliveryStateConflict("需求已归档，不能提交试用反馈。");
    }
    if (!(await isLatestDelivery(tx, project.id, delivery.id))) {
      throw deliveryStateConflict("只能对项目最新一次交付提交试用反馈。");
    }
    if (delivery.status !== "submitted" && delivery.status !== "accepted") {
      throw deliveryStateConflict("该交付当前状态不允许提交试用反馈。");
    }
    const existing = await tx.adoptionFeedback.findFirst({
      where: {
        deliveryId: delivery.id,
        submittedBy: actor.id,
        withdrawnAt: null,
      },
      select: { id: true },
    });
    if (existing) {
      throw feedbackDuplicate();
    }

    const testerBasis: TesterBasis = isOwner
      ? "wish_owner"
      : "authorized_tester";
    const testerAuthorizationId = isOwner ? null : (authorization?.id ?? null);

    let created: FeedbackWithSubmitter;
    try {
      created = await tx.adoptionFeedback.create({
        data: {
          deliveryId: delivery.id,
          wishId: wish.id,
          submittedBy: actor.id,
          testerBasis,
          testerAuthorizationId,
          triedProduct: parsed.triedProduct,
          solvedCoreProblem: parsed.solvedCoreProblem,
          continuedUseIntent: parsed.continuedUseIntent,
          feedback: parsed.feedback,
        },
        include: FEEDBACK_INCLUDE,
      });
    } catch (error) {
      if (hasPrismaErrorCode(error, "P2002")) {
        throw feedbackDuplicate();
      }
      throw error;
    }

    const positive = parsed.triedProduct && parsed.solvedCoreProblem;

    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "adoption_feedback.submitted",
      entityType: "adoption_feedback",
      entityId: created.id,
      changeSummary: {
        deliveryId: delivery.id,
        projectId: project.id,
        wishId: wish.id,
        testerBasis,
        triedProduct: parsed.triedProduct,
        solvedCoreProblem: parsed.solvedCoreProblem,
        continuedUseIntent: parsed.continuedUseIntent,
        positive,
      },
      requestId: meta.requestId,
    });

    const managerIds = await collectWishManagerUserIds(tx, {
      ownerUserId: wish.ownerUserId,
      workspaceId: wish.workspaceId,
    });
    const recipients = managerIds.filter((id) => id !== actor.id);
    await createNotifications(
      tx,
      recipients.map((recipientUserId) => ({
        recipientUserId,
        eventType: "feedback_submitted",
        title: positive ? "收到一条正向试用反馈" : "收到一条新的试用反馈",
        body: `需求「${wish.title}」的交付收到新的试用反馈${
          positive ? "（已完成试用并解决了核心问题）" : ""
        }；满足采纳条件后可将需求转为已采用。`,
        targetType: "delivery" as const,
        targetId: delivery.id,
      })),
    );

    if (keyHash && requestHash) {
      await tx.idempotencyKey.create({
        data: {
          actorUserId: actor.id,
          scope: FEEDBACK_IDEMPOTENCY_SCOPE,
          keyHash,
          requestHash,
          wishId: wish.id,
          resourceId: created.id,
        },
      });
    }

    return { feedback: toFeedbackDto(created) };
  });
}

export interface WithdrawFeedbackResult {
  feedback: AdoptionFeedbackDto;
  wish: { id: string; status: string };
}

/**
 * Withdraw one's own feedback. If the Wish is adopted and no valid positive feedback remains, the
 * system reverts adopted → shipped in the same transaction (history actor NULL + audit).
 */
export async function withdrawFeedback(
  actor: Actor,
  feedbackId: string,
  input: unknown,
  meta: { requestId?: string } = {},
): Promise<WithdrawFeedbackResult> {
  const parsed: FeedbackWithdrawInput = parseInput(
    feedbackWithdrawSchema,
    input,
  );
  if (!isUuid(feedbackId)) {
    throw feedbackNotFound();
  }
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    const ref = await tx.adoptionFeedback.findUnique({
      where: { id: feedbackId },
      select: { id: true, wishId: true, submittedBy: true },
    });
    if (!ref) {
      throw feedbackNotFound();
    }
    if (ref.submittedBy !== actor.id) {
      const wish = await tx.wish.findUnique({
        where: { id: ref.wishId },
        select: {
          ownerUserId: true,
          workspaceId: true,
          visibility: true,
          archivedAt: true,
        },
      });
      if (!wish) {
        throw feedbackNotFound();
      }
      const workspaceRole = wish.workspaceId
        ? await getActiveWorkspaceRole(tx, actor.id, wish.workspaceId)
        : null;
      const canSee =
        canManageWish(wish, actor.id, workspaceRole) ||
        (actor.isPlatformModerator &&
          wish.visibility === "public" &&
          wish.archivedAt === null);
      if (canSee) {
        throw buildActionForbidden();
      }
      throw feedbackNotFound();
    }

    await lockWishRow(tx, ref.wishId);

    const feedback = await tx.adoptionFeedback.findUnique({
      where: { id: feedbackId },
      include: FEEDBACK_INCLUDE,
    });
    if (!feedback) {
      throw feedbackNotFound();
    }
    const wish = await tx.wish.findUnique({
      where: { id: ref.wishId },
      select: {
        id: true,
        status: true,
        workspaceId: true,
        ownerUserId: true,
      },
    });
    if (!wish) {
      throw feedbackNotFound();
    }
    if (feedback.withdrawnAt) {
      return {
        feedback: toFeedbackDto(feedback),
        wish: { id: wish.id, status: wish.status },
      };
    }

    const updated = await tx.adoptionFeedback.update({
      where: { id: feedback.id },
      data: {
        withdrawnAt: new Date(),
        withdrawalReason: parsed.reason ?? null,
      },
      include: FEEDBACK_INCLUDE,
    });

    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "adoption_feedback.withdrawn",
      entityType: "adoption_feedback",
      entityId: updated.id,
      changeSummary: {
        deliveryId: updated.deliveryId,
        wishId: wish.id,
        hadReason: Boolean(parsed.reason),
      },
      requestId: meta.requestId,
    });

    let wishStatus = wish.status;
    if (wish.status === "adopted") {
      const evaluation = await evaluateAdoptionForWish(tx, wish.id);
      if (!evaluation.ready) {
        const metadata: Prisma.InputJsonValue = {
          trigger: "feedback_withdrawn",
          withdrawnFeedbackId: updated.id,
          policyVersion: evaluation.policyVersion,
        };
        await tx.wish.update({
          where: { id: wish.id },
          data: { status: "shipped" },
        });
        await tx.wishStatusHistory.create({
          data: {
            wishId: wish.id,
            fromStatus: "adopted",
            toStatus: "shipped",
            actorUserId: null,
            reason:
              "支持采用的最后一条有效正向反馈被撤回，系统自动回退至已交付。",
            exceptionApproved: false,
            metadata,
          },
        });
        await writeAudit(tx, {
          actorUserId: null,
          workspaceId: wish.workspaceId,
          action: "wish.transitioned",
          entityType: "wish",
          entityId: wish.id,
          changeSummary: {
            fromStatus: "adopted",
            toStatus: "shipped",
            hasReason: true,
            categoryChanged: false,
            governanceScope: "system",
            trigger: "feedback_withdrawn",
            withdrawnFeedbackId: updated.id,
            policyVersion: evaluation.policyVersion,
          },
          requestId: meta.requestId,
        });
        wishStatus = "shipped";
      }
    }

    return {
      feedback: toFeedbackDto(updated),
      wish: { id: wish.id, status: wishStatus },
    };
  });
}

/**
 * Feedback list for one delivery. Managers read every record (including withdrawn); a submitter
 * reads only their own records; builders and other visible-but-unauthorized users get 403.
 */
export async function listFeedbackForDeliveryActor(
  actor: Actor,
  deliveryId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<{ items: AdoptionFeedbackDto[] }> {
  if (!isUuid(deliveryId)) {
    throw deliveryNotFound();
  }
  const ctx = await loadDeliveryContext(db, deliveryId);
  if (!ctx) {
    throw deliveryNotFound();
  }
  const { delivery, project, wish } = ctx;
  const workspaceRole = wish.workspaceId
    ? await getActiveWorkspaceRole(db, actor.id, wish.workspaceId)
    : null;
  const isManager = canManageWish(wish, actor.id, workspaceRole);
  const isOwner = wish.ownerUserId === actor.id;
  const isBuilder = project.builderUserId === actor.id;
  const canViewWish = canViewPrivateWish(wish, actor.id, workspaceRole);
  const publicModerator =
    actor.isPlatformModerator &&
    wish.visibility === "public" &&
    wish.archivedAt === null;
  const authorization = isOwner
    ? null
    : await findActiveTesterAuthorization(db, wish.id, actor.id);

  const hasOwn = await db.adoptionFeedback.findFirst({
    where: { deliveryId: delivery.id, submittedBy: actor.id },
    select: { id: true },
  });

  if (
    !isManager &&
    !hasOwn &&
    !isBuilder &&
    !canViewWish &&
    !publicModerator &&
    !authorization
  ) {
    throw deliveryNotFound();
  }
  if (!isManager && !hasOwn) {
    throw buildActionForbidden();
  }
  const rows = await db.adoptionFeedback.findMany({
    where: isManager
      ? { deliveryId: delivery.id }
      : { deliveryId: delivery.id, submittedBy: actor.id },
    include: FEEDBACK_INCLUDE,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return { items: rows.map(toFeedbackDto) };
}

/** Page view for /feedback/[deliveryId]; never exposes emails or unrelated feedback. */
export async function getDeliveryFeedbackViewForActor(
  actor: Actor,
  deliveryId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<DeliveryFeedbackView> {
  if (!isUuid(deliveryId)) {
    throw deliveryNotFound();
  }
  const ctx = await loadDeliveryContext(db, deliveryId);
  if (!ctx) {
    throw deliveryNotFound();
  }
  const { delivery, project, wish } = ctx;
  const workspaceRole = wish.workspaceId
    ? await getActiveWorkspaceRole(db, actor.id, wish.workspaceId)
    : null;
  const isManager = canManageWish(wish, actor.id, workspaceRole);
  const isOwner = wish.ownerUserId === actor.id;
  const isBuilder = project.builderUserId === actor.id;
  const canViewWish = canViewPrivateWish(wish, actor.id, workspaceRole);
  const publicModerator =
    actor.isPlatformModerator &&
    wish.visibility === "public" &&
    wish.archivedAt === null;
  const authorization = isOwner
    ? null
    : await findActiveTesterAuthorization(db, wish.id, actor.id);
  const isAuthorizedTester = authorization !== null;

  if (
    !isManager &&
    !isOwner &&
    !isBuilder &&
    !isAuthorizedTester &&
    !canViewWish &&
    !publicModerator
  ) {
    throw deliveryNotFound();
  }

  const [rows, latest] = await Promise.all([
    db.adoptionFeedback.findMany({
      where: isManager
        ? { deliveryId: delivery.id }
        : { deliveryId: delivery.id, submittedBy: actor.id },
      include: FEEDBACK_INCLUDE,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    db.delivery.findFirst({
      where: { buildProjectId: project.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true },
    }),
  ]);
  const feedback = rows.map(toFeedbackDto);
  const myActiveRow =
    rows.find(
      (row) => row.submittedBy === actor.id && row.withdrawnAt === null,
    ) ?? null;
  const myActiveFeedback = myActiveRow ? toFeedbackDto(myActiveRow) : null;
  const canSubmitFeedback =
    !isBuilder &&
    wish.archivedAt === null &&
    (isOwner || isAuthorizedTester) &&
    latest?.id === delivery.id &&
    (delivery.status === "submitted" || delivery.status === "accepted") &&
    myActiveFeedback === null;

  return {
    delivery: toDeliveryDto(delivery),
    project: {
      id: project.id,
      title: project.title,
      status: project.status,
      builderDisplayName: project.builder.displayName,
      wishSlug: wish.slug,
    },
    wish: {
      id: wish.id,
      title: wish.title,
      slug: wish.slug,
      publicRef: wish.publicRef,
      status: wish.status,
    },
    viewer: {
      isManager,
      isOwner,
      isAuthorizedTester,
      isBuilder,
      canSubmitFeedback,
      myActiveFeedback,
    },
    feedback,
  };
}
