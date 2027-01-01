import { Prisma } from "@/lib/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { hasPrismaErrorCode } from "@/lib/db/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/http/rate-limit";
import { parseInput } from "@/lib/http/validation";
import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import type { WorkspaceRole } from "@/modules/access/policy";
import {
  getActiveWorkspaceRole,
  isUuid,
  lockWishRow,
  wishRelationsInclude,
  type WishDbClient,
  type WishWithRelations,
} from "@/modules/wish/application/access";
import {
  canManageWish,
  canViewPrivateWish,
} from "@/modules/wish/application/policy";
import {
  idempotencyConflict,
  wishActionForbidden,
} from "@/modules/wish/errors";
import {
  canonicalizeJson,
  lockActorRowForCreate,
  parseIdempotencyKeyHeader,
  sha256Hex,
} from "@/modules/wish/application/wish-service";
import {
  briefNotFound,
  briefStateConflict,
  opportunityNotFound,
  opportunityNotOpen,
} from "@/modules/brief/errors";
import { OPPORTUNITY_OPEN_WISH_STATUSES } from "../constants";
import {
  applicationDuplicate,
  applicationNotFound,
  applicationNotPending,
  buildActionForbidden,
  projectNotFound,
} from "../errors";
import {
  asPortfolioUrls,
  type BuildApplicationDto,
  type BuildProjectDto,
  type MyApplicationView,
} from "../dto";
import {
  applicationDecisionSchema,
  buildApplicationCreateSchema,
} from "../validation";

const APPLICATION_IDEMPOTENCY_SCOPE = "application.create";

// 2026-12-31 M4 (ADR-0006 §4): applications never claim a Brief by themselves.
// Only the Wish manager's accept decision creates a BuildProject and (when build_ready) moves the Wish to building.

const applicationInclude = {
  applicant: { select: { displayName: true } },
  project: { select: { id: true } },
} satisfies Prisma.BuildApplicationInclude;

const projectInclude = {
  builder: { select: { displayName: true } },
  brief: {
    select: {
      title: true,
      wish: {
        select: {
          publicRef: true,
          slug: true,
          ownerUserId: true,
          workspaceId: true,
        },
      },
    },
  },
} satisfies Prisma.BuildProjectInclude;

type ApplicationWithRelations = Prisma.BuildApplicationGetPayload<{
  include: typeof applicationInclude;
}>;

type ProjectWithRelations = Prisma.BuildProjectGetPayload<{
  include: typeof projectInclude;
}>;

function toApplicationDto(
  application: ApplicationWithRelations,
  projectIdOverride?: string | null,
): BuildApplicationDto {
  return {
    id: application.id,
    briefId: application.briefId,
    proposal: application.proposal,
    estimatedDuration: application.estimatedDuration,
    portfolioUrls: asPortfolioUrls(application.portfolioUrls),
    status: application.status,
    decisionReason: application.decisionReason,
    decidedAt: application.decidedAt
      ? application.decidedAt.toISOString()
      : null,
    createdAt: application.createdAt.toISOString(),
    updatedAt: application.updatedAt.toISOString(),
    applicantDisplayName: application.applicant.displayName,
    projectId:
      projectIdOverride !== undefined
        ? projectIdOverride
        : (application.project?.id ?? null),
  };
}

export function toProjectDto(project: ProjectWithRelations): BuildProjectDto {
  return {
    id: project.id,
    briefId: project.briefId,
    applicationId: project.applicationId,
    title: project.title,
    status: project.status,
    builderUserId: project.builderUserId,
    builderDisplayName: project.builder.displayName,
    wishPublicRef: project.brief.wish.publicRef,
    wishSlug: project.brief.wish.slug,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

async function lockBriefRow(
  tx: Prisma.TransactionClient,
  briefId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "briefs" WHERE "id" = ${briefId}::uuid FOR UPDATE
  `;
}

function isBriefPubliclyPublished(brief: {
  status: string;
  visibility: string;
  confirmedVersion: number | null;
  confirmedAt: Date | null;
  currentVersion: number;
}): boolean {
  return (
    brief.status === "published" &&
    brief.visibility === "public" &&
    brief.confirmedVersion === brief.currentVersion &&
    brief.confirmedAt !== null
  );
}

function isWishPublicForOpportunity(wish: {
  visibility: string;
  archivedAt: Date | null;
  publicConsentAt: Date | null;
}): boolean {
  return (
    wish.visibility === "public" &&
    wish.archivedAt === null &&
    wish.publicConsentAt !== null
  );
}

export async function applyToBrief(
  actor: Actor,
  briefId: string,
  input: unknown,
  meta: { requestId?: string; idempotencyKeyHeader?: string | null } = {},
): Promise<{ application: BuildApplicationDto }> {
  const parsed = parseInput(buildApplicationCreateSchema, input);
  if (!isUuid(briefId)) {
    throw opportunityNotFound();
  }
  const idempotencyKey = parseIdempotencyKeyHeader(meta.idempotencyKeyHeader);
  const keyHash = idempotencyKey ? sha256Hex(idempotencyKey) : null;
  const requestHash = keyHash
    ? sha256Hex(
        canonicalizeJson({
          briefId: briefId.toLowerCase(),
          proposal: parsed.proposal,
          estimatedDuration: parsed.estimatedDuration ?? null,
          portfolioUrls: parsed.portfolioUrls,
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
            scope: APPLICATION_IDEMPOTENCY_SCOPE,
            keyHash,
          },
        },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw idempotencyConflict();
        }
        const original = existing.resourceId
          ? await tx.buildApplication.findUnique({
              where: { id: existing.resourceId },
              include: applicationInclude,
            })
          : null;
        if (
          !original ||
          original.briefId !== briefId ||
          original.applicantUserId !== actor.id
        ) {
          throw applicationNotFound();
        }
        return { application: toApplicationDto(original) };
      }
    }
    await enforceRateLimit(tx, actor.id, RATE_LIMITS.applicationCreate);
    await lockBriefRow(tx, briefId);
    const brief = await tx.brief.findUnique({
      where: { id: briefId },
      include: {
        wish: {
          select: {
            id: true,
            ownerUserId: true,
            workspaceId: true,
            visibility: true,
            status: true,
            archivedAt: true,
            publicConsentAt: true,
          },
        },
      },
    });
    if (!brief) {
      throw opportunityNotFound();
    }
    if (
      !isBriefPubliclyPublished(brief) ||
      !isWishPublicForOpportunity(brief.wish)
    ) {
      throw opportunityNotFound();
    }
    if (
      !(OPPORTUNITY_OPEN_WISH_STATUSES as readonly string[]).includes(
        brief.wish.status,
      )
    ) {
      throw opportunityNotOpen();
    }
    if (brief.wish.ownerUserId === actor.id) {
      throw buildActionForbidden();
    }

    const duplicate = await tx.buildApplication.findUnique({
      where: {
        briefId_applicantUserId: {
          briefId,
          applicantUserId: actor.id,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw applicationDuplicate();
    }

    let created: ApplicationWithRelations;
    try {
      created = await tx.buildApplication.create({
        data: {
          briefId,
          applicantUserId: actor.id,
          proposal: parsed.proposal,
          estimatedDuration: parsed.estimatedDuration ?? null,
          portfolioUrls:
            parsed.portfolioUrls as unknown as Prisma.InputJsonValue,
          status: "pending",
        },
        include: applicationInclude,
      });
    } catch (error) {
      if (hasPrismaErrorCode(error, "P2002")) {
        throw applicationDuplicate();
      }
      throw error;
    }

    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: brief.wish.workspaceId,
      action: "build_application.submitted",
      entityType: "build_application",
      entityId: created.id,
      changeSummary: {
        briefId,
        status: "pending",
        hasEstimatedDuration: parsed.estimatedDuration !== undefined,
        portfolioCount: parsed.portfolioUrls.length,
      },
      requestId: meta.requestId,
    });

    if (keyHash && requestHash) {
      await tx.idempotencyKey.create({
        data: {
          actorUserId: actor.id,
          scope: APPLICATION_IDEMPOTENCY_SCOPE,
          keyHash,
          requestHash,
          wishId: brief.wish.id,
          resourceId: created.id,
        },
      });
    }

    return { application: toApplicationDto(created) };
  });
}

async function assertBriefManager(
  tx: Prisma.TransactionClient | WishDbClient,
  actor: Actor,
  briefId: string,
): Promise<{
  wish: WishWithRelations;
  brief: { id: string; title: string };
  workspaceRole: WorkspaceRole | null;
}> {
  if (!isUuid(briefId)) {
    throw briefNotFound();
  }
  const ref = await tx.brief.findUnique({
    where: { id: briefId },
    select: { wishId: true },
  });
  if (!ref) {
    throw briefNotFound();
  }
  const wish = await tx.wish.findUnique({
    where: { id: ref.wishId },
    include: wishRelationsInclude,
  });
  if (!wish) {
    throw briefNotFound();
  }
  const workspaceRole = wish.workspaceId
    ? await getActiveWorkspaceRole(tx, actor.id, wish.workspaceId)
    : null;
  if (!canViewPrivateWish(wish, actor.id, workspaceRole)) {
    // Platform moderators govern public wishes but never manage Briefs: 403 on a live public
    // wish, identical 404 otherwise (never leak private Brief existence).
    if (
      actor.isPlatformModerator &&
      wish.visibility === "public" &&
      wish.archivedAt === null
    ) {
      throw wishActionForbidden();
    }
    throw briefNotFound();
  }
  if (!canManageWish(wish, actor.id, workspaceRole)) {
    throw wishActionForbidden();
  }
  const brief = await tx.brief.findUnique({
    where: { id: briefId },
    select: { id: true, title: true },
  });
  if (!brief) {
    throw briefNotFound();
  }
  return { wish, brief, workspaceRole };
}

export async function decideApplication(
  actor: Actor,
  briefId: string,
  applicationId: string,
  input: unknown,
  meta: { requestId?: string } = {},
): Promise<{
  application: BuildApplicationDto;
  project?: BuildProjectDto;
}> {
  const parsed = parseInput(applicationDecisionSchema, input);
  if (!isUuid(briefId)) {
    throw briefNotFound();
  }
  if (!isUuid(applicationId)) {
    throw applicationNotFound();
  }
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    const ref = await tx.brief.findUnique({
      where: { id: briefId },
      select: { wishId: true },
    });
    if (!ref) {
      throw briefNotFound();
    }
    // Lock order: Wish first (same as brief-service), then re-read the Brief.
    await lockWishRow(tx, ref.wishId);
    const { wish, brief } = await assertBriefManager(tx, actor, briefId);

    const application = await tx.buildApplication.findFirst({
      where: { id: applicationId, briefId },
      include: applicationInclude,
    });
    if (!application) {
      throw applicationNotFound();
    }
    if (application.status !== "pending") {
      throw applicationNotPending();
    }

    const now = new Date();
    if (parsed.decision === "reject") {
      const updated = await tx.buildApplication.update({
        where: { id: application.id },
        data: {
          status: "rejected",
          decisionBy: actor.id,
          decisionReason: parsed.reason ?? null,
          decidedAt: now,
        },
        include: applicationInclude,
      });
      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: wish.workspaceId,
        action: "build_application.decided",
        entityType: "build_application",
        entityId: updated.id,
        changeSummary: {
          briefId,
          decision: "reject",
          hasReason: Boolean(parsed.reason),
        },
        requestId: meta.requestId,
      });
      return { application: toApplicationDto(updated) };
    }

    if (wish.status !== "build_ready" && wish.status !== "building") {
      throw briefStateConflict("需求当前状态不允许接受承接申请。");
    }

    const updated = await tx.buildApplication.update({
      where: { id: application.id },
      data: {
        status: "accepted",
        decisionBy: actor.id,
        decisionReason: parsed.reason ?? null,
        decidedAt: now,
      },
      include: applicationInclude,
    });

    const project = await tx.buildProject.create({
      data: {
        briefId,
        applicationId: application.id,
        title: brief.title,
        builderUserId: application.applicantUserId,
        status: "in_progress",
      },
      include: projectInclude,
    });
    await tx.buildProjectStatusHistory.create({
      data: {
        buildProjectId: project.id,
        fromStatus: null,
        toStatus: "in_progress",
        actorUserId: actor.id,
        reason: "接受承接申请并创建建造项目",
      },
    });

    let wishTransitioned = false;
    if (wish.status === "build_ready") {
      await tx.wish.update({
        where: { id: wish.id },
        data: { status: "building" },
      });
      await tx.wishStatusHistory.create({
        data: {
          wishId: wish.id,
          fromStatus: "build_ready",
          toStatus: "building",
          actorUserId: actor.id,
          reason: "接受承接申请，进入建造",
          exceptionApproved: false,
        },
      });
      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: wish.workspaceId,
        action: "wish.transitioned",
        entityType: "wish",
        entityId: wish.id,
        changeSummary: {
          fromStatus: "build_ready",
          toStatus: "building",
          hasReason: true,
          categoryChanged: false,
          governanceScope: "private_manager",
          trigger: "application_accepted",
        },
        requestId: meta.requestId,
      });
      wishTransitioned = true;
    }

    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "build_project.created",
      entityType: "build_project",
      entityId: project.id,
      changeSummary: {
        briefId,
        applicationId: application.id,
        status: "in_progress",
        wishTransitioned,
      },
      requestId: meta.requestId,
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "build_application.decided",
      entityType: "build_application",
      entityId: updated.id,
      changeSummary: {
        briefId,
        decision: "accept",
        projectId: project.id,
        wishTransitioned,
      },
      requestId: meta.requestId,
    });

    return {
      application: toApplicationDto(updated, project.id),
      project: toProjectDto(project),
    };
  });
}

export async function listApplicationsForBriefActor(
  actor: Actor,
  briefId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<{ items: BuildApplicationDto[] }> {
  await assertBriefManager(db, actor, briefId);
  const rows = await db.buildApplication.findMany({
    where: { briefId },
    include: applicationInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return { items: rows.map((row) => toApplicationDto(row)) };
}

export async function listMyApplicationsForActor(
  actor: Actor,
  db: WishDbClient = getPrismaClient(),
): Promise<MyApplicationView[]> {
  const rows = await db.buildApplication.findMany({
    where: { applicantUserId: actor.id },
    include: {
      ...applicationInclude,
      brief: {
        select: {
          title: true,
          wish: { select: { publicRef: true, slug: true } },
        },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
  });
  return rows.map((row) => ({
    ...toApplicationDto(row),
    briefTitle: row.brief.title,
    wishPublicRef: row.brief.wish.publicRef,
    wishSlug: row.brief.wish.slug,
  }));
}

export async function listMyProjectsForActor(
  actor: Actor,
  db: WishDbClient = getPrismaClient(),
): Promise<{ items: BuildProjectDto[] }> {
  const rows = await db.buildProject.findMany({
    where: { builderUserId: actor.id },
    include: projectInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
  });
  return { items: rows.map((row) => toProjectDto(row)) };
}

export async function getBuildProjectForActor(
  actor: Actor,
  projectId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<BuildProjectDto> {
  if (!isUuid(projectId)) {
    throw projectNotFound();
  }
  const project = await db.buildProject.findUnique({
    where: { id: projectId },
    include: projectInclude,
  });
  if (!project) {
    throw projectNotFound();
  }
  if (project.builderUserId === actor.id) {
    return toProjectDto(project);
  }
  const wish = project.brief.wish;
  const workspaceRole = wish.workspaceId
    ? await getActiveWorkspaceRole(db, actor.id, wish.workspaceId)
    : null;
  if (!canManageWish(wish, actor.id, workspaceRole)) {
    throw projectNotFound();
  }
  return toProjectDto(project);
}

export function statusHistoryRowToDto(row: {
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  createdAt: Date;
}): {
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  createdAt: string;
} {
  return {
    fromStatus: row.fromStatus,
    toStatus: row.toStatus,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getMyApplicationForBrief(
  actor: Actor,
  briefId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<BuildApplicationDto | null> {
  if (!isUuid(briefId)) return null;
  const row = await db.buildApplication.findUnique({
    where: {
      briefId_applicantUserId: { briefId, applicantUserId: actor.id },
    },
    include: applicationInclude,
  });
  return row ? toApplicationDto(row) : null;
}
