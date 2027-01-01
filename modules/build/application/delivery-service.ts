import { Prisma } from "@/lib/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/http/rate-limit";
import { parseInput, validationError } from "@/lib/http/validation";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import {
  asAcceptanceCriteria,
  type AcceptanceCriterionDto,
} from "@/modules/brief/dto";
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
  canManageWish,
  canViewPrivateWish,
} from "@/modules/wish/application/policy";
import { syncWishStatusAfterProjectChange } from "@/modules/wish/application/state-mapping";
import {
  canonicalizeJson,
  lockActorRowForCreate,
  parseIdempotencyKeyHeader,
  sha256Hex,
} from "@/modules/wish/application/wish-service";
import { idempotencyConflict } from "@/modules/wish/errors";
import {
  BUILD_UPDATE_ALLOWED_PROJECT_STATUSES,
  CURRENT_DELIVERY_STATUSES,
} from "../constants";
import {
  buildActionForbidden,
  deliveryNotFound,
  deliveryStateConflict,
  projectNotFound,
} from "../errors";
import {
  asAcceptanceResults,
  type BuildProjectDto,
  type BuildProjectStatusHistoryItem,
  type BuildUpdateDto,
  type DeliveryDto,
} from "../dto";
import {
  buildUpdateCreateSchema,
  deliveryInputSchema,
  deliveryReviewSchema,
  type BuildUpdateCreateInput,
} from "../validation";
import { toProjectDto } from "./application-service";

const DELIVERY_IDEMPOTENCY_SCOPE = "delivery.create";

// 2026-12-31 M5 (ADR-0007 §3): delivery submission, manager review, workbench reads and
// progress updates. All state changes write project history + Wish aggregate history/audit.

export const projectWorkbenchInclude = {
  builder: { select: { displayName: true } },
  brief: {
    select: {
      id: true,
      title: true,
      currentVersion: true,
      confirmedVersion: true,
      wish: {
        select: {
          id: true,
          title: true,
          publicRef: true,
          slug: true,
          status: true,
          visibility: true,
          archivedAt: true,
          ownerUserId: true,
          workspaceId: true,
        },
      },
    },
  },
} satisfies Prisma.BuildProjectInclude;

export type WorkbenchProject = Prisma.BuildProjectGetPayload<{
  include: typeof projectWorkbenchInclude;
}>;

type DeliveryRow = Prisma.DeliveryGetPayload<Record<string, never>>;

export function toDeliveryDto(row: DeliveryRow): DeliveryDto {
  return {
    id: row.id,
    projectId: row.buildProjectId,
    briefVersion: row.briefVersion,
    demoUrl: row.demoUrl,
    releaseUrl: row.releaseUrl,
    sourceUrl: row.sourceUrl,
    documentationUrl: row.documentationUrl,
    summary: row.summary,
    knownLimitations: row.knownLimitations,
    runInstructions: row.runInstructions,
    acceptanceResults: asAcceptanceResults(row.acceptanceResults),
    status: row.status,
    reviewNote: row.reviewNote,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toBuildUpdateDto(row: {
  id: string;
  buildProjectId: string;
  statusLabel: string | null;
  body: string;
  createdAt: Date;
  author: { displayName: string };
}): BuildUpdateDto {
  return {
    id: row.id,
    projectId: row.buildProjectId,
    authorDisplayName: row.author.displayName,
    statusLabel: row.statusLabel,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toProjectHistoryDto(row: {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  createdAt: Date;
}): BuildProjectStatusHistoryItem {
  return {
    id: row.id,
    fromStatus: row.fromStatus,
    toStatus: row.toStatus,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

async function lockProjectRow(
  tx: Prisma.TransactionClient,
  projectId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "build_projects" WHERE "id" = ${projectId}::uuid FOR UPDATE
  `;
}

async function lockDeliveryRow(
  tx: Prisma.TransactionClient,
  deliveryId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "deliveries" WHERE "id" = ${deliveryId}::uuid FOR UPDATE
  `;
}

async function resolveProjectRole(
  db: WishDbClient,
  actor: Actor,
  project: WorkbenchProject,
): Promise<"builder" | "manager" | null> {
  if (project.builderUserId === actor.id) return "builder";
  const wish = project.brief.wish;
  const workspaceRole = wish.workspaceId
    ? await getActiveWorkspaceRole(db, actor.id, wish.workspaceId)
    : null;
  if (canManageWish(wish, actor.id, workspaceRole)) return "manager";
  return null;
}

export async function submitDelivery(
  actor: Actor,
  projectId: string,
  input: unknown,
  meta: { requestId?: string; idempotencyKeyHeader?: string | null } = {},
): Promise<{ delivery: DeliveryDto; project: BuildProjectDto }> {
  const parsed = parseInput(deliveryInputSchema, input);
  if (!isUuid(projectId)) {
    throw projectNotFound();
  }
  const idempotencyKey = parseIdempotencyKeyHeader(meta.idempotencyKeyHeader);
  const keyHash = idempotencyKey ? sha256Hex(idempotencyKey) : null;
  const normalizedAcceptance = [...parsed.acceptanceResults]
    .sort((a, b) => a.criterionIndex - b.criterionIndex)
    .map((item) => ({
      criterionIndex: item.criterionIndex,
      passed: item.passed,
      note: item.note ?? null,
    }));
  const requestHash = keyHash
    ? sha256Hex(
        canonicalizeJson({
          projectId: projectId.toLowerCase(),
          demoUrl: parsed.demoUrl ?? null,
          releaseUrl: parsed.releaseUrl ?? null,
          sourceUrl: parsed.sourceUrl ?? null,
          documentationUrl: parsed.documentationUrl ?? null,
          summary: parsed.summary,
          knownLimitations: parsed.knownLimitations,
          runInstructions: parsed.runInstructions,
          acceptanceResults: normalizedAcceptance,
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
            scope: DELIVERY_IDEMPOTENCY_SCOPE,
            keyHash,
          },
        },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw idempotencyConflict();
        }
        const original = existing.resourceId
          ? await tx.delivery.findUnique({
              where: { id: existing.resourceId },
            })
          : null;
        if (!original) {
          throw deliveryNotFound();
        }
        const originalProject = await tx.buildProject.findUnique({
          where: { id: original.buildProjectId },
          include: projectWorkbenchInclude,
        });
        if (!originalProject || originalProject.builderUserId !== actor.id) {
          throw deliveryNotFound();
        }
        return {
          delivery: toDeliveryDto(original),
          project: toProjectDto(originalProject),
        };
      }
    }
    await enforceRateLimit(tx, actor.id, RATE_LIMITS.deliveryCreate);
    await lockProjectRow(tx, projectId);
    const project = await tx.buildProject.findUnique({
      where: { id: projectId },
      include: projectWorkbenchInclude,
    });
    if (!project) {
      throw projectNotFound();
    }
    if (project.builderUserId !== actor.id) {
      const role = await resolveProjectRole(tx, actor, project);
      if (role === "manager") {
        throw buildActionForbidden();
      }
      throw projectNotFound();
    }
    const wish = project.brief.wish;
    if (wish.archivedAt !== null) {
      throw deliveryStateConflict("需求已归档，不能提交交付。");
    }
    if (project.status !== "in_progress") {
      throw deliveryStateConflict(
        "当前项目状态不允许提交交付（仅「进行中」可提交）。",
      );
    }
    if (wish.status !== "building") {
      throw deliveryStateConflict("需求当前不在「建造中」，不能提交交付。");
    }
    const brief = await tx.brief.findUnique({
      where: { id: project.briefId },
      select: { currentVersion: true, confirmedVersion: true },
    });
    if (
      !brief ||
      brief.currentVersion < 1 ||
      brief.confirmedVersion !== brief.currentVersion
    ) {
      throw deliveryStateConflict("当前 Brief 版本未确认，不能提交交付。");
    }
    const versionRow = await tx.briefVersion.findUnique({
      where: {
        briefId_version: {
          briefId: project.briefId,
          version: brief.currentVersion,
        },
      },
      select: { acceptanceCriteria: true },
    });
    if (!versionRow) {
      throw deliveryStateConflict("当前 Brief 版本内容缺失，不能提交交付。");
    }
    const criteria = asAcceptanceCriteria(versionRow.acceptanceCriteria);
    const sorted = [...parsed.acceptanceResults].sort(
      (a, b) => a.criterionIndex - b.criterionIndex,
    );
    const covered =
      sorted.length === criteria.length &&
      sorted.every((item, index) => item.criterionIndex === index);
    if (!covered) {
      throw validationError({
        issues: [
          {
            path: ["acceptanceResults"],
            message: `验收结果必须逐项覆盖当前 Brief 版本的全部 ${criteria.length} 项验收标准（序号 0 到 ${Math.max(0, criteria.length - 1)}，不可缺项、重复或越界）`,
          },
        ],
      });
    }
    const acceptanceSnapshot = sorted.map((item) => {
      const criterion = criteria[item.criterionIndex];
      return {
        criterionIndex: item.criterionIndex,
        given: criterion?.given ?? "",
        when: criterion?.when ?? "",
        then: criterion?.then ?? "",
        passed: item.passed,
        note: item.note ?? null,
      };
    });

    const created = await tx.delivery.create({
      data: {
        buildProjectId: project.id,
        submittedBy: actor.id,
        briefVersion: brief.currentVersion,
        demoUrl: parsed.demoUrl ?? null,
        releaseUrl: parsed.releaseUrl ?? null,
        sourceUrl: parsed.sourceUrl ?? null,
        documentationUrl: parsed.documentationUrl ?? null,
        summary: parsed.summary,
        knownLimitations: parsed.knownLimitations,
        runInstructions: parsed.runInstructions,
        acceptanceResults:
          acceptanceSnapshot as unknown as Prisma.InputJsonValue,
        status: "submitted",
      },
    });
    await tx.buildProject.update({
      where: { id: project.id },
      data: { status: "submitted" },
    });
    await tx.buildProjectStatusHistory.create({
      data: {
        buildProjectId: project.id,
        fromStatus: "in_progress",
        toStatus: "submitted",
        actorUserId: actor.id,
        reason: "提交交付物",
      },
    });
    const sync = await syncWishStatusAfterProjectChange(tx, {
      wish: {
        id: wish.id,
        status: wish.status,
        workspaceId: wish.workspaceId,
      },
      actorUserId: actor.id,
      trigger: "delivery_submitted",
      reason: "提交交付物",
      metadata: {
        trigger: "delivery_submitted",
        projectId: project.id,
        deliveryId: created.id,
      },
      requestId: meta.requestId,
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "delivery.submitted",
      entityType: "delivery",
      entityId: created.id,
      changeSummary: {
        projectId: project.id,
        wishId: wish.id,
        briefVersion: brief.currentVersion,
        status: "submitted",
        hasDemoUrl: Boolean(parsed.demoUrl),
        hasReleaseUrl: Boolean(parsed.releaseUrl),
        checklistCount: acceptanceSnapshot.length,
        failedCount: acceptanceSnapshot.filter((item) => !item.passed).length,
        wishTransitioned: sync.transitioned,
        fromWishStatus: sync.fromStatus,
        toWishStatus: sync.toStatus,
      },
      requestId: meta.requestId,
    });
    const managerIds = await collectWishManagerUserIds(tx, {
      ownerUserId: wish.ownerUserId,
      workspaceId: wish.workspaceId,
    });
    const recipients = [...new Set([wish.ownerUserId, ...managerIds])].filter(
      (id) => id !== actor.id,
    );
    await createNotifications(
      tx,
      recipients.map((recipientUserId) => ({
        recipientUserId,
        eventType: "delivery_submitted",
        title: "有新的交付物待查看",
        body: `需求「${wish.title}」已提交交付物，可试用并反馈，或由需求负责人审核交付。`,
        targetType: "delivery" as const,
        targetId: created.id,
      })),
    );
    const updatedProject = await tx.buildProject.findUniqueOrThrow({
      where: { id: project.id },
      include: projectWorkbenchInclude,
    });
    if (keyHash && requestHash) {
      await tx.idempotencyKey.create({
        data: {
          actorUserId: actor.id,
          scope: DELIVERY_IDEMPOTENCY_SCOPE,
          keyHash,
          requestHash,
          wishId: wish.id,
          resourceId: created.id,
        },
      });
    }
    return {
      delivery: toDeliveryDto(created),
      project: toProjectDto(updatedProject),
    };
  });
}

export async function reviewDelivery(
  actor: Actor,
  deliveryId: string,
  input: unknown,
  meta: { requestId?: string } = {},
): Promise<{ delivery: DeliveryDto; project: BuildProjectDto }> {
  const parsed = parseInput(deliveryReviewSchema, input);
  if (!isUuid(deliveryId)) {
    throw deliveryNotFound();
  }
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    await enforceRateLimit(tx, actor.id, RATE_LIMITS.deliveryReview);
    const ref = await tx.delivery.findUnique({
      where: { id: deliveryId },
      select: { buildProjectId: true },
    });
    if (!ref) {
      throw deliveryNotFound();
    }
    const projectRef = await tx.buildProject.findUnique({
      where: { id: ref.buildProjectId },
      select: { brief: { select: { wishId: true } } },
    });
    if (!projectRef) {
      throw deliveryNotFound();
    }
    // Lock order: Wish -> project -> delivery (consistent with other manager flows).
    await lockWishRow(tx, projectRef.brief.wishId);
    await lockProjectRow(tx, ref.buildProjectId);
    await lockDeliveryRow(tx, deliveryId);
    const project = await tx.buildProject.findUnique({
      where: { id: ref.buildProjectId },
      include: projectWorkbenchInclude,
    });
    if (!project) {
      throw deliveryNotFound();
    }
    const wish = project.brief.wish;
    if (project.builderUserId === actor.id) {
      throw buildActionForbidden();
    }
    const workspaceRole = wish.workspaceId
      ? await getActiveWorkspaceRole(tx, actor.id, wish.workspaceId)
      : null;
    if (!canViewPrivateWish(wish, actor.id, workspaceRole)) {
      if (
        actor.isPlatformModerator &&
        wish.visibility === "public" &&
        wish.archivedAt === null
      ) {
        throw buildActionForbidden();
      }
      throw deliveryNotFound();
    }
    if (!canManageWish(wish, actor.id, workspaceRole)) {
      throw buildActionForbidden();
    }
    if (wish.archivedAt !== null) {
      throw deliveryStateConflict("需求已归档，不能审核交付。");
    }
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
    });
    if (!delivery || delivery.buildProjectId !== project.id) {
      throw deliveryNotFound();
    }
    const latest = await tx.delivery.findFirst({
      where: { buildProjectId: project.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true },
    });
    if (latest?.id !== delivery.id) {
      throw deliveryStateConflict("只能审核该项目最新一次交付。");
    }
    if (delivery.status !== "submitted" || project.status !== "submitted") {
      throw deliveryStateConflict("该交付已审核，或项目当前状态不允许审核。");
    }
    const now = new Date();
    const reviewNote = parsed.reviewNote ?? null;

    if (parsed.decision === "accept") {
      const updated = await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          status: "accepted",
          reviewedBy: actor.id,
          reviewNote,
          reviewedAt: now,
        },
      });
      await tx.buildProject.update({
        where: { id: project.id },
        data: { status: "accepted" },
      });
      await tx.buildProjectStatusHistory.create({
        data: {
          buildProjectId: project.id,
          fromStatus: "submitted",
          toStatus: "accepted",
          actorUserId: actor.id,
          reason: reviewNote ?? "交付审核通过",
        },
      });
      const sync = await syncWishStatusAfterProjectChange(tx, {
        wish: {
          id: wish.id,
          status: wish.status,
          workspaceId: wish.workspaceId,
        },
        actorUserId: actor.id,
        trigger: "delivery_accepted",
        reason: "交付审核通过",
        metadata: {
          trigger: "delivery_accepted",
          projectId: project.id,
          deliveryId: delivery.id,
        },
        requestId: meta.requestId,
      });
      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: wish.workspaceId,
        action: "delivery.reviewed",
        entityType: "delivery",
        entityId: delivery.id,
        changeSummary: {
          projectId: project.id,
          wishId: wish.id,
          decision: "accept",
          status: "accepted",
          hasReviewNote: Boolean(reviewNote),
          wishTransitioned: sync.transitioned,
        },
        requestId: meta.requestId,
      });
      await createNotifications(tx, [
        {
          recipientUserId: project.builderUserId,
          eventType: "delivery_accepted",
          title: "交付已被接受",
          body: `项目「${project.title}」的交付已通过需求负责人审核。交付被接受不等于需求已采用，仍需授权测试者试用反馈。`,
          targetType: "build_project",
          targetId: project.id,
        },
      ]);
      const updatedProject = await tx.buildProject.findUniqueOrThrow({
        where: { id: project.id },
        include: projectWorkbenchInclude,
      });
      return {
        delivery: toDeliveryDto(updated),
        project: toProjectDto(updatedProject),
      };
    }

    const updated = await tx.delivery.update({
      where: { id: delivery.id },
      data: {
        status: "changes_requested",
        reviewedBy: actor.id,
        reviewNote,
        reviewedAt: now,
      },
    });
    await tx.buildProject.update({
      where: { id: project.id },
      data: { status: "in_progress" },
    });
    await tx.buildProjectStatusHistory.create({
      data: {
        buildProjectId: project.id,
        fromStatus: "submitted",
        toStatus: "in_progress",
        actorUserId: actor.id,
        reason: reviewNote ?? "要求修改交付",
      },
    });
    const sync = await syncWishStatusAfterProjectChange(tx, {
      wish: {
        id: wish.id,
        status: wish.status,
        workspaceId: wish.workspaceId,
      },
      actorUserId: actor.id,
      trigger: "delivery_changes_requested",
      reason: "交付被要求修改，项目回到进行中",
      metadata: {
        trigger: "delivery_changes_requested",
        deliveryId: delivery.id,
        projectId: project.id,
      },
      requestId: meta.requestId,
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "delivery.reviewed",
      entityType: "delivery",
      entityId: delivery.id,
      changeSummary: {
        projectId: project.id,
        wishId: wish.id,
        decision: "request_changes",
        status: "changes_requested",
        hasReviewNote: Boolean(reviewNote),
        wishTransitioned: sync.transitioned,
        fromWishStatus: sync.fromStatus,
        toWishStatus: sync.toStatus,
      },
      requestId: meta.requestId,
    });
    await createNotifications(tx, [
      {
        recipientUserId: project.builderUserId,
        eventType: "delivery_changes_requested",
        title: "交付被要求修改",
        body: `项目「${project.title}」的交付需要修改：${reviewNote ?? ""}`,
        targetType: "build_project",
        targetId: project.id,
      },
    ]);
    const updatedProject = await tx.buildProject.findUniqueOrThrow({
      where: { id: project.id },
      include: projectWorkbenchInclude,
    });
    return {
      delivery: toDeliveryDto(updated),
      project: toProjectDto(updatedProject),
    };
  });
}

export async function listDeliveriesForProjectActor(
  actor: Actor,
  projectId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<{ items: DeliveryDto[] }> {
  if (!isUuid(projectId)) {
    throw projectNotFound();
  }
  const project = await db.buildProject.findUnique({
    where: { id: projectId },
    include: projectWorkbenchInclude,
  });
  if (!project) {
    throw projectNotFound();
  }
  const role = await resolveProjectRole(db, actor, project);
  if (!role) {
    throw projectNotFound();
  }
  const rows = await db.delivery.findMany({
    where: { buildProjectId: project.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return { items: rows.map(toDeliveryDto) };
}

export interface ProjectWorkbenchView {
  project: BuildProjectDto;
  role: "builder" | "manager";
  wish: {
    id: string;
    title: string;
    publicRef: string;
    slug: string;
    status: string;
    visibility: string;
    archivedAt: string | null;
    ownerUserId: string;
  };
  brief: {
    id: string;
    currentVersion: number;
    confirmedVersion: number | null;
    acceptanceCriteria: AcceptanceCriterionDto[];
  };
  history: BuildProjectStatusHistoryItem[];
  updates: BuildUpdateDto[];
  deliveries: DeliveryDto[];
}

export async function getProjectWorkbenchForActor(
  actor: Actor,
  projectId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<ProjectWorkbenchView> {
  if (!isUuid(projectId)) {
    throw projectNotFound();
  }
  const project = await db.buildProject.findUnique({
    where: { id: projectId },
    include: projectWorkbenchInclude,
  });
  if (!project) {
    throw projectNotFound();
  }
  const role = await resolveProjectRole(db, actor, project);
  if (!role) {
    throw projectNotFound();
  }
  const [historyRows, updateRows, deliveryRows, briefVersionRow] =
    await Promise.all([
      db.buildProjectStatusHistory.findMany({
        where: { buildProjectId: project.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      db.buildUpdate.findMany({
        where: { buildProjectId: project.id },
        include: { author: { select: { displayName: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      db.delivery.findMany({
        where: { buildProjectId: project.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      project.brief.currentVersion >= 1
        ? db.briefVersion.findUnique({
            where: {
              briefId_version: {
                briefId: project.brief.id,
                version: project.brief.currentVersion,
              },
            },
            select: { acceptanceCriteria: true },
          })
        : Promise.resolve(null),
    ]);
  return {
    project: toProjectDto(project),
    role,
    wish: {
      id: project.brief.wish.id,
      title: project.brief.wish.title,
      publicRef: project.brief.wish.publicRef,
      slug: project.brief.wish.slug,
      status: project.brief.wish.status,
      visibility: project.brief.wish.visibility,
      archivedAt: project.brief.wish.archivedAt
        ? project.brief.wish.archivedAt.toISOString()
        : null,
      ownerUserId: project.brief.wish.ownerUserId,
    },
    brief: {
      id: project.brief.id,
      currentVersion: project.brief.currentVersion,
      confirmedVersion: project.brief.confirmedVersion,
      acceptanceCriteria: asAcceptanceCriteria(
        briefVersionRow?.acceptanceCriteria ?? [],
      ),
    },
    history: historyRows.map(toProjectHistoryDto),
    updates: updateRows.map(toBuildUpdateDto),
    deliveries: deliveryRows.map(toDeliveryDto),
  };
}

export async function addBuildUpdate(
  actor: Actor,
  projectId: string,
  input: unknown,
) {
  const parsed: BuildUpdateCreateInput = parseInput(
    buildUpdateCreateSchema,
    input,
  );
  if (!isUuid(projectId)) {
    throw projectNotFound();
  }
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    await enforceRateLimit(tx, actor.id, RATE_LIMITS.buildUpdateCreate);
    await lockProjectRow(tx, projectId);
    const project = await tx.buildProject.findUnique({
      where: { id: projectId },
      include: projectWorkbenchInclude,
    });
    if (!project) {
      throw projectNotFound();
    }
    if (project.builderUserId !== actor.id) {
      const role = await resolveProjectRole(tx, actor, project);
      if (role === "manager") {
        throw buildActionForbidden();
      }
      throw projectNotFound();
    }
    const wish = project.brief.wish;
    if (wish.archivedAt !== null) {
      throw deliveryStateConflict("需求已归档，不能提交进度更新。");
    }
    if (
      !(BUILD_UPDATE_ALLOWED_PROJECT_STATUSES as readonly string[]).includes(
        project.status,
      )
    ) {
      throw deliveryStateConflict(
        "仅「进行中」或「已交付待审核」的项目可以提交进度更新。",
      );
    }
    const created = await tx.buildUpdate.create({
      data: {
        buildProjectId: project.id,
        authorUserId: actor.id,
        statusLabel: parsed.statusLabel ?? null,
        body: parsed.body,
      },
      include: { author: { select: { displayName: true } } },
    });
    return { update: toBuildUpdateDto(created) };
  });
}

export async function listBuildUpdatesForProjectActor(
  actor: Actor,
  projectId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<{ items: BuildUpdateDto[] }> {
  if (!isUuid(projectId)) {
    throw projectNotFound();
  }
  const project = await db.buildProject.findUnique({
    where: { id: projectId },
    include: projectWorkbenchInclude,
  });
  if (!project) {
    throw projectNotFound();
  }
  const role = await resolveProjectRole(db, actor, project);
  if (!role) {
    throw projectNotFound();
  }
  const rows = await db.buildUpdate.findMany({
    where: { buildProjectId: project.id },
    include: { author: { select: { displayName: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return { items: rows.map(toBuildUpdateDto) };
}

// Keep CURRENT_DELIVERY_STATUSES referenced for consumers documenting current deliveries.
export const CURRENT_DELIVERY_STATUS_LIST: readonly string[] =
  CURRENT_DELIVERY_STATUSES;
