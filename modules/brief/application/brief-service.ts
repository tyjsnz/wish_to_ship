import { Prisma } from "@/lib/generated/prisma/client";
import type { Brief, BriefVersion } from "@/lib/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { parseInput, validationError } from "@/lib/http/validation";
import { writeAudit } from "@/modules/audit/audit";
import type { WorkspaceRole } from "@/modules/access/policy";
import type { Actor } from "@/modules/auth/types";
import { getPublicEvidenceSummary } from "@/modules/evidence/application/evidence-summary";
import {
  canManageWish,
  canViewPrivateWish,
} from "@/modules/wish/application/policy";
import {
  getActiveWorkspaceRole,
  isUuid,
  lockWishRow,
  wishRelationsInclude,
  type WishDbClient,
  type WishWithRelations,
} from "@/modules/wish/application/access";
import { wishActionForbidden, wishNotFound } from "@/modules/wish/errors";
import { BRIEF_LIMITS, BRIEF_STATUS_LABELS } from "../constants";
import {
  asAcceptanceCriteria,
  asEvidenceSummary,
  asReferenceLinks,
  asStringArray,
  type BriefContentDto,
  type BriefDto,
} from "../dto";
import { briefNotFound, briefStateConflict } from "../errors";
import { renderBriefMarkdown } from "../markdown";
import {
  briefContentSchema,
  findBriefCompletenessIssues,
  type BriefContentInput,
} from "../validation";

// 2026-12-31 M4 (ADR-0006 §1): Brief lifecycle — draft versions, confirmation, publish/unpublish,
// Markdown export. Every action is server-authorized and audited inside a transaction.

const BRIEF_LOCKED_WISH_STATUSES = new Set([
  "build_ready",
  "building",
  "shipped",
  "adopted",
]);

function contentFromVersion(version: BriefVersion): BriefContentDto {
  return {
    problemContext: version.problemContext,
    targetUsers: version.targetUsers,
    goals: version.goals,
    mvpScope: asStringArray(version.mvpScope),
    nonGoals: asStringArray(version.nonGoals),
    userScenarios: asStringArray(version.userScenarios),
    functionalRequirements: asStringArray(version.functionalRequirements),
    acceptanceCriteria: asAcceptanceCriteria(version.acceptanceCriteria),
    risks: asStringArray(version.risks),
    referenceLinks: asReferenceLinks(version.referenceLinks),
    openQuestions: asStringArray(version.openQuestions),
  };
}

export function toBriefDto(brief: Brief, versions: BriefVersion[]): BriefDto {
  const sorted = [...versions].sort((a, b) => a.version - b.version);
  const current =
    sorted.find((item) => item.version === brief.currentVersion) ??
    sorted[sorted.length - 1];
  const content: BriefContentDto = current
    ? contentFromVersion(current)
    : {
        problemContext: "",
        targetUsers: "",
        goals: "",
        mvpScope: [],
        nonGoals: [],
        userScenarios: [],
        functionalRequirements: [],
        acceptanceCriteria: [],
        risks: [],
        referenceLinks: [],
        openQuestions: [],
      };
  return {
    id: brief.id,
    wishId: brief.wishId,
    title: brief.title,
    status: brief.status,
    visibility: brief.visibility,
    currentVersion: brief.currentVersion,
    confirmedVersion: brief.confirmedVersion,
    confirmedAt: brief.confirmedAt ? brief.confirmedAt.toISOString() : null,
    createdAt: brief.createdAt.toISOString(),
    updatedAt: brief.updatedAt.toISOString(),
    content,
    versions: sorted.map((item) => ({
      version: item.version,
      createdAt: item.createdAt.toISOString(),
      isCurrent: item.version === brief.currentVersion,
      confirmed: brief.confirmedVersion === item.version,
    })),
  };
}

function inputFromContent(
  content: BriefContentDto,
  title: string,
): BriefContentInput {
  return {
    title,
    problemContext: content.problemContext,
    targetUsers: content.targetUsers,
    goals: content.goals,
    mvpScope: content.mvpScope,
    nonGoals: content.nonGoals,
    userScenarios: content.userScenarios,
    functionalRequirements: content.functionalRequirements,
    acceptanceCriteria: content.acceptanceCriteria.map((item) => ({
      given: item.given,
      when: item.when,
      then: item.then,
    })),
    risks: content.risks,
    referenceLinks: content.referenceLinks.map((item) => ({
      label: item.label,
      ...(item.url ? { url: item.url } : {}),
    })),
    openQuestions: content.openQuestions,
  };
}

function normalizeContent(content: BriefContentDto): string {
  const input = inputFromContent(content, "");
  return JSON.stringify({
    ...input,
    acceptanceCriteria: input.acceptanceCriteria.map((item) => ({
      given: item.given.trim(),
      when: item.when.trim(),
      then: item.then.trim(),
    })),
  });
}

function versionContentData(input: BriefContentInput) {
  return {
    problemContext: input.problemContext,
    targetUsers: input.targetUsers,
    goals: input.goals,
    mvpScope: input.mvpScope,
    nonGoals: input.nonGoals,
    userScenarios: input.userScenarios,
    functionalRequirements: input.functionalRequirements,
    acceptanceCriteria: input.acceptanceCriteria.map((item) => ({
      given: item.given,
      when: item.when,
      then: item.then,
    })),
    risks: input.risks,
    referenceLinks: input.referenceLinks.map((item) => ({
      label: item.label,
      ...(item.url ? { url: item.url } : {}),
    })),
    openQuestions: input.openQuestions,
  } satisfies Omit<
    Prisma.BriefVersionUncheckedCreateInput,
    "briefId" | "version" | "createdBy" | "evidenceSummary"
  >;
}

function assertCompleteness(content: BriefContentDto, title: string): void {
  const issues = findBriefCompletenessIssues(inputFromContent(content, title));
  if (issues.length > 0) {
    throw validationError({
      issues: issues.map((issue) => ({
        path: [issue.path],
        message: issue.message,
      })),
    });
  }
}

async function lockAndAssertManager(
  tx: Prisma.TransactionClient,
  actor: Actor,
  wishId: string,
): Promise<{ wish: WishWithRelations; workspaceRole: WorkspaceRole | null }> {
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }
  await lockWishRow(tx, wishId);
  const wish = await tx.wish.findUnique({
    where: { id: wishId },
    include: wishRelationsInclude,
  });
  if (!wish) {
    throw wishNotFound();
  }
  const workspaceRole = wish.workspaceId
    ? await getActiveWorkspaceRole(tx, actor.id, wish.workspaceId)
    : null;
  if (!canViewPrivateWish(wish, actor.id, workspaceRole)) {
    // Platform moderators govern public content but never manage Briefs:
    // 403 on a live public wish, identical 404 for private/invisible wishes.
    if (
      actor.isPlatformModerator &&
      wish.visibility === "public" &&
      wish.archivedAt === null
    ) {
      throw wishActionForbidden();
    }
    throw wishNotFound();
  }
  if (!canManageWish(wish, actor.id, workspaceRole)) {
    throw wishActionForbidden();
  }
  return { wish, workspaceRole };
}
async function loadBriefWithVersions(
  db: WishDbClient,
  wishId: string,
): Promise<{ brief: Brief; versions: BriefVersion[] } | null> {
  const brief = await db.brief.findUnique({
    where: { wishId },
    include: { versions: { orderBy: { version: "asc" } } },
  });
  if (!brief) return null;
  const { versions, ...rest } = brief;
  return { brief: rest, versions };
}

export async function getBriefForActor(
  actor: Actor,
  wishId: string,
  db: WishDbClient = getPrismaClient(),
): Promise<BriefDto | null> {
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }
  const wish = await db.wish.findUnique({
    where: { id: wishId },
    select: {
      id: true,
      ownerUserId: true,
      workspaceId: true,
      visibility: true,
      archivedAt: true,
    },
  });
  if (!wish) {
    throw wishNotFound();
  }
  const workspaceRole = wish.workspaceId
    ? await getActiveWorkspaceRole(db, actor.id, wish.workspaceId)
    : null;
  if (!canViewPrivateWish(wish, actor.id, workspaceRole)) {
    if (
      actor.isPlatformModerator &&
      wish.visibility === "public" &&
      wish.archivedAt === null
    ) {
      throw wishActionForbidden();
    }
    throw wishNotFound();
  }
  if (!canManageWish(wish, actor.id, workspaceRole)) {
    throw wishActionForbidden();
  }
  const loaded = await loadBriefWithVersions(db, wishId);
  return loaded ? toBriefDto(loaded.brief, loaded.versions) : null;
}

export async function upsertBriefForActor(
  actor: Actor,
  wishId: string,
  input: unknown,
  meta: { requestId?: string } = {},
): Promise<BriefDto> {
  const parsed = parseInput(briefContentSchema, input);
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }

  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    const { wish } = await lockAndAssertManager(tx, actor, wishId);
    if (wish.archivedAt !== null || wish.status === "archived") {
      throw briefStateConflict("已归档需求不能编辑 Brief。");
    }
    if (wish.status !== "validated" && wish.status !== "brief_draft") {
      throw briefStateConflict(
        "只有「已验证」或「Brief 起草中」的需求可以编辑 Brief。",
      );
    }

    const existing = await loadBriefWithVersions(tx, wishId);
    const evidenceSummary = await getPublicEvidenceSummary(tx, wishId);
    const nextContent: BriefContentDto = {
      problemContext: parsed.problemContext,
      targetUsers: parsed.targetUsers,
      goals: parsed.goals,
      mvpScope: parsed.mvpScope,
      nonGoals: parsed.nonGoals,
      userScenarios: parsed.userScenarios,
      functionalRequirements: parsed.functionalRequirements,
      acceptanceCriteria: parsed.acceptanceCriteria,
      risks: parsed.risks,
      referenceLinks: parsed.referenceLinks.map((item) => ({
        label: item.label,
        url: item.url ?? null,
      })),
      openQuestions: parsed.openQuestions,
    };

    if (!existing) {
      const createdBrief = await tx.brief.create({
        data: {
          wishId,
          title: parsed.title,
          status: "draft",
          visibility: "private",
          currentVersion: 1,
          createdBy: actor.id,
        },
      });
      const createdVersion = await tx.briefVersion.create({
        data: {
          briefId: createdBrief.id,
          version: 1,
          createdBy: actor.id,
          evidenceSummary: evidenceSummary as unknown as Prisma.InputJsonValue,
          ...versionContentData(parsed),
        },
      });

      if (wish.status === "validated") {
        await tx.wish.update({
          where: { id: wish.id },
          data: { status: "brief_draft" },
        });
        await tx.wishStatusHistory.create({
          data: {
            wishId: wish.id,
            fromStatus: "validated",
            toStatus: "brief_draft",
            actorUserId: actor.id,
            reason: "创建 Brief，进入需求包起草阶段",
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
            fromStatus: "validated",
            toStatus: "brief_draft",
            hasReason: true,
            categoryChanged: false,
            governanceScope: "private_manager",
            trigger: "brief_created",
          },
          requestId: meta.requestId,
        });
      }

      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: wish.workspaceId,
        action: "brief.created",
        entityType: "brief",
        entityId: createdBrief.id,
        changeSummary: { wishId, version: 1 },
        requestId: meta.requestId,
      });

      return toBriefDto(createdBrief, [createdVersion]);
    }

    const current =
      existing.versions.find(
        (item) => item.version === existing.brief.currentVersion,
      ) ?? existing.versions[existing.versions.length - 1];

    if (
      current &&
      existing.brief.title === parsed.title &&
      normalizeContent(contentFromVersion(current)) ===
        normalizeContent(nextContent)
    ) {
      return toBriefDto(existing.brief, existing.versions);
    }

    const mustCreateVersion =
      existing.brief.status !== "draft" ||
      existing.brief.confirmedVersion === existing.brief.currentVersion;

    if (mustCreateVersion) {
      const nextVersion = existing.brief.currentVersion + 1;
      const createdVersion = await tx.briefVersion.create({
        data: {
          briefId: existing.brief.id,
          version: nextVersion,
          createdBy: actor.id,
          evidenceSummary: evidenceSummary as unknown as Prisma.InputJsonValue,
          ...versionContentData(parsed),
        },
      });
      const updatedBrief = await tx.brief.update({
        where: { id: existing.brief.id },
        data: {
          title: parsed.title,
          currentVersion: nextVersion,
          status: "draft",
          visibility: "private",
          confirmedVersion: null,
          confirmedBy: null,
          confirmedAt: null,
        },
      });
      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: wish.workspaceId,
        action: "brief.updated",
        entityType: "brief",
        entityId: existing.brief.id,
        changeSummary: {
          wishId,
          newVersion: nextVersion,
          reason: "content_changed_after_confirm",
        },
        requestId: meta.requestId,
      });
      return toBriefDto(updatedBrief, [...existing.versions, createdVersion]);
    }

    // Unconfirmed draft: edit the current draft version in place.
    if (!current) {
      throw briefStateConflict("Brief 草稿版本缺失，请重新保存。");
    }
    const updatedVersion = await tx.briefVersion.update({
      where: { id: current.id },
      data: {
        evidenceSummary: evidenceSummary as unknown as Prisma.InputJsonValue,
        ...versionContentData(parsed),
      },
    });
    const updatedBrief = await tx.brief.update({
      where: { id: existing.brief.id },
      data: { title: parsed.title },
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "brief.updated",
      entityType: "brief",
      entityId: existing.brief.id,
      changeSummary: {
        wishId,
        newVersion: null,
        updatedInPlace: true,
        version: existing.brief.currentVersion,
      },
      requestId: meta.requestId,
    });
    return toBriefDto(
      updatedBrief,
      existing.versions.map((item) =>
        item.id === updatedVersion.id ? updatedVersion : item,
      ),
    );
  });
}

export async function confirmBriefForActor(
  actor: Actor,
  wishId: string,
  meta: { requestId?: string } = {},
): Promise<BriefDto> {
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    const { wish } = await lockAndAssertManager(tx, actor, wishId);
    const loaded = await loadBriefWithVersions(tx, wishId);
    if (!loaded) {
      throw briefNotFound();
    }
    const { brief, versions } = loaded;
    if (brief.status === "published") {
      throw briefStateConflict("已发布的 Brief 已确认，无需重复确认。");
    }
    if (
      brief.confirmedVersion === brief.currentVersion &&
      brief.confirmedAt !== null
    ) {
      return toBriefDto(brief, versions);
    }
    const current = versions.find(
      (item) => item.version === brief.currentVersion,
    );
    if (!current) {
      throw briefStateConflict("Brief 当前版本不存在，请先保存草稿。");
    }
    assertCompleteness(contentFromVersion(current), brief.title);

    const updated = await tx.brief.update({
      where: { id: brief.id },
      data: {
        confirmedVersion: brief.currentVersion,
        confirmedBy: actor.id,
        confirmedAt: new Date(),
      },
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "brief.confirmed",
      entityType: "brief",
      entityId: brief.id,
      changeSummary: { wishId, version: brief.currentVersion },
      requestId: meta.requestId,
    });
    return toBriefDto(updated, versions);
  });
}

export async function publishBriefForActor(
  actor: Actor,
  wishId: string,
  meta: { requestId?: string } = {},
): Promise<BriefDto> {
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    const { wish } = await lockAndAssertManager(tx, actor, wishId);
    const loaded = await loadBriefWithVersions(tx, wishId);
    if (!loaded) {
      throw briefNotFound();
    }
    const { brief, versions } = loaded;
    if (
      brief.status === "published" &&
      brief.visibility === "public" &&
      brief.confirmedVersion === brief.currentVersion
    ) {
      return toBriefDto(brief, versions);
    }
    const current = versions.find(
      (item) => item.version === brief.currentVersion,
    );
    if (!current) {
      throw briefStateConflict("Brief 当前版本不存在，请先保存草稿。");
    }
    if (
      brief.confirmedVersion !== brief.currentVersion ||
      brief.confirmedAt === null
    ) {
      throw briefStateConflict("请先确认当前 Brief 版本后再发布。");
    }
    assertCompleteness(contentFromVersion(current), brief.title);
    if (wish.status !== "brief_draft") {
      throw briefStateConflict(
        "只有「Brief 起草中」状态的需求可以发布 Brief。",
      );
    }
    if (
      wish.visibility !== "public" ||
      wish.publicConsentAt === null ||
      wish.archivedAt !== null
    ) {
      throw briefStateConflict(
        "发布公开 Brief 前，需求必须处于公开状态并有有效的公开授权。",
      );
    }

    const updated = await tx.brief.update({
      where: { id: brief.id },
      data: { status: "published", visibility: "public" },
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "brief.published",
      entityType: "brief",
      entityId: brief.id,
      changeSummary: { wishId, version: brief.currentVersion },
      requestId: meta.requestId,
    });
    return toBriefDto(updated, versions);
  });
}

export async function unpublishBriefForActor(
  actor: Actor,
  wishId: string,
  meta: { requestId?: string } = {},
): Promise<BriefDto> {
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }
  const db = getPrismaClient();
  return db.$transaction(async (tx) => {
    const { wish } = await lockAndAssertManager(tx, actor, wishId);
    const loaded = await loadBriefWithVersions(tx, wishId);
    if (!loaded) {
      throw briefNotFound();
    }
    const { brief, versions } = loaded;
    if (brief.status === "draft" && brief.visibility === "private") {
      return toBriefDto(brief, versions);
    }
    if (BRIEF_LOCKED_WISH_STATUSES.has(wish.status)) {
      throw briefStateConflict(
        "需求进入「待建造」或之后不能再撤回公开 Brief。",
      );
    }
    const updated = await tx.brief.update({
      where: { id: brief.id },
      data: { status: "draft", visibility: "private" },
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      workspaceId: wish.workspaceId,
      action: "brief.unpublished",
      entityType: "brief",
      entityId: brief.id,
      changeSummary: { wishId, version: brief.currentVersion },
      requestId: meta.requestId,
    });
    return toBriefDto(updated, versions);
  });
}

export async function exportBriefMarkdownForActor(
  actor: Actor,
  wishId: string,
): Promise<{ markdown: string; filename: string }> {
  if (!isUuid(wishId)) {
    throw wishNotFound();
  }
  const db = getPrismaClient();
  const wish = await db.wish.findUnique({
    where: { id: wishId },
    select: {
      id: true,
      publicRef: true,
      ownerUserId: true,
      workspaceId: true,
      visibility: true,
      archivedAt: true,
    },
  });
  if (!wish) {
    throw wishNotFound();
  }
  const workspaceRole = wish.workspaceId
    ? await getActiveWorkspaceRole(db, actor.id, wish.workspaceId)
    : null;
  if (!canViewPrivateWish(wish, actor.id, workspaceRole)) {
    if (
      actor.isPlatformModerator &&
      wish.visibility === "public" &&
      wish.archivedAt === null
    ) {
      throw wishActionForbidden();
    }
    throw wishNotFound();
  }
  if (!canManageWish(wish, actor.id, workspaceRole)) {
    throw wishActionForbidden();
  }
  const loaded = await loadBriefWithVersions(db, wish.id);
  if (!loaded) {
    throw briefNotFound();
  }
  const current =
    loaded.versions.find(
      (item) => item.version === loaded.brief.currentVersion,
    ) ?? loaded.versions[loaded.versions.length - 1];
  if (!current) {
    throw briefNotFound();
  }
  const isConfirmed =
    loaded.brief.confirmedVersion === current.version &&
    loaded.brief.confirmedAt !== null;
  const statusLabel =
    BRIEF_STATUS_LABELS[
      loaded.brief.status as keyof typeof BRIEF_STATUS_LABELS
    ] ?? loaded.brief.status;
  const markdown = renderBriefMarkdown({
    publicRef: wish.publicRef,
    briefTitle: loaded.brief.title,
    version: current.version,
    statusLabel: `${statusLabel}${isConfirmed ? "（当前版本已确认）" : "（当前版本未确认）"}`,
    confirmedAt: isConfirmed
      ? (loaded.brief.confirmedAt?.toISOString() ?? null)
      : null,
    generatedAt: new Date().toISOString(),
    content: contentFromVersion(current),
    evidenceSummary: asEvidenceSummary(current.evidenceSummary),
  });
  return {
    markdown,
    filename: `brief-${wish.publicRef}-v${current.version}.md`,
  };
}

export function briefMaxVersions(): number {
  return BRIEF_LIMITS.maxVersions;
}
