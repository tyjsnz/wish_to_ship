import { writeAudit } from "@/modules/audit/audit";
import type { Actor } from "@/modules/auth/types";
import { getPrismaClient } from "@/lib/db/prisma";
import { AppError } from "@/lib/http/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/http/rate-limit";

// 2027-01-01 C-14 (ADR-0009 §1.3): self-service JSON export of the signed-in
// user's own personal data. Only content authored by or addressed to the actor
// is included; other users' personal data, credentials and internal security
// material (rate-limit counters, idempotency hashes, auth tokens) are excluded.

export const ACCOUNT_EXPORT_FORMAT_VERSION = "1.0";

export interface AccountExportMeta {
  requestId?: string;
}

export async function exportAccountData(
  actor: Actor,
  meta: AccountExportMeta = {},
) {
  const prisma = getPrismaClient();

  return prisma.$transaction(
    async (tx) => {
      const user = await tx.appUser.findUnique({
        where: { id: actor.id },
        select: {
          email: true,
          displayName: true,
          bio: true,
          avatarUrl: true,
          isPlatformModerator: true,
          createdAt: true,
          updatedAt: true,
          deletedAt: true,
        },
      });
      if (!user || user.deletedAt) {
        throw new AppError({
          code: "AUTHENTICATION_REQUIRED",
          status: 401,
          message: "请先登录后再继续。",
        });
      }

      await enforceRateLimit(tx, actor.id, RATE_LIMITS.accountExport);

      const [
        memberships,
        ownedWorkspaces,
        wishes,
        evidence,
        assessments,
        briefs,
        briefVersions,
        applications,
        projects,
        projectUpdates,
        deliveries,
        deliveryReviews,
        feedback,
        testerAuthorizations,
        notifications,
        emailOutbox,
        auditEvents,
      ] = await Promise.all([
        tx.workspaceMembership.findMany({
          where: { userId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            role: true,
            createdAt: true,
            workspace: {
              select: {
                slug: true,
                name: true,
                visibility: true,
                archivedAt: true,
              },
            },
          },
        }),
        tx.workspace.findMany({
          where: { ownerUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            slug: true,
            name: true,
            description: true,
            visibility: true,
            createdAt: true,
            archivedAt: true,
          },
        }),
        tx.wish.findMany({
          where: { ownerUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            publicRef: true,
            slug: true,
            title: true,
            problemStatement: true,
            targetUser: true,
            usageScenario: true,
            occurrenceFrequency: true,
            currentSolution: true,
            expectedOutcome: true,
            impactDescription: true,
            categoryKey: true,
            tags: true,
            visibility: true,
            status: true,
            sourceType: true,
            publicConsentAt: true,
            createdAt: true,
            updatedAt: true,
            archivedAt: true,
          },
        }),
        tx.evidence.findMany({
          where: { actorUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            evidenceType: true,
            summary: true,
            payload: true,
            consentScope: true,
            verificationStatus: true,
            verifiedAt: true,
            sourceLabel: true,
            createdAt: true,
            updatedAt: true,
            wish: { select: { publicRef: true, title: true } },
          },
        }),
        tx.opportunityAssessment.findMany({
          where: { assessedBy: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            version: true,
            problemStrength: true,
            evidenceQuality: true,
            solutionGap: true,
            mvpFeasibility: true,
            sustainability: true,
            paymentIntentNote: true,
            recommendation: true,
            overallRationale: true,
            createdAt: true,
            wish: { select: { publicRef: true, title: true } },
          },
        }),
        tx.brief.findMany({
          where: { createdBy: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            title: true,
            status: true,
            visibility: true,
            currentVersion: true,
            confirmedVersion: true,
            confirmedAt: true,
            createdAt: true,
            updatedAt: true,
            wish: { select: { publicRef: true, title: true } },
          },
        }),
        tx.briefVersion.findMany({
          where: { createdBy: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            version: true,
            problemContext: true,
            targetUsers: true,
            goals: true,
            mvpScope: true,
            nonGoals: true,
            userScenarios: true,
            functionalRequirements: true,
            acceptanceCriteria: true,
            risks: true,
            referenceLinks: true,
            openQuestions: true,
            evidenceSummary: true,
            createdAt: true,
            brief: {
              select: { wish: { select: { publicRef: true, title: true } } },
            },
          },
        }),
        tx.buildApplication.findMany({
          where: { applicantUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            proposal: true,
            estimatedDuration: true,
            portfolioUrls: true,
            status: true,
            decisionReason: true,
            decidedAt: true,
            createdAt: true,
            updatedAt: true,
            brief: {
              select: {
                title: true,
                wish: { select: { publicRef: true, title: true } },
              },
            },
          },
        }),
        tx.buildProject.findMany({
          where: { builderUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            title: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            brief: {
              select: {
                title: true,
                wish: { select: { publicRef: true, title: true } },
              },
            },
          },
        }),
        tx.buildUpdate.findMany({
          where: { authorUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            statusLabel: true,
            body: true,
            createdAt: true,
            project: { select: { title: true } },
          },
        }),
        tx.delivery.findMany({
          where: { submittedBy: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            briefVersion: true,
            demoUrl: true,
            releaseUrl: true,
            sourceUrl: true,
            documentationUrl: true,
            summary: true,
            knownLimitations: true,
            runInstructions: true,
            acceptanceResults: true,
            status: true,
            reviewNote: true,
            reviewedAt: true,
            createdAt: true,
            project: { select: { title: true } },
          },
        }),
        tx.delivery.findMany({
          where: { reviewedBy: actor.id },
          orderBy: { reviewedAt: "asc" },
          select: {
            status: true,
            reviewNote: true,
            reviewedAt: true,
            createdAt: true,
            project: { select: { title: true } },
          },
        }),
        tx.adoptionFeedback.findMany({
          where: { submittedBy: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            triedProduct: true,
            solvedCoreProblem: true,
            continuedUseIntent: true,
            feedback: true,
            testerBasis: true,
            createdAt: true,
            withdrawnAt: true,
            withdrawalReason: true,
            wish: { select: { publicRef: true, title: true } },
            delivery: { select: { briefVersion: true } },
          },
        }),
        tx.testerAuthorization.findMany({
          where: { testerUserId: actor.id },
          orderBy: { grantedAt: "asc" },
          select: {
            grantedAt: true,
            note: true,
            revokedAt: true,
            revokeReason: true,
            wish: { select: { publicRef: true, title: true } },
          },
        }),
        tx.notification.findMany({
          where: { recipientUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            eventType: true,
            title: true,
            body: true,
            targetType: true,
            readAt: true,
            createdAt: true,
          },
        }),
        tx.emailOutbox.findMany({
          where: { recipientUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            eventType: true,
            subject: true,
            bodyText: true,
            status: true,
            attempts: true,
            sentAt: true,
            createdAt: true,
          },
        }),
        tx.auditLog.findMany({
          where: { actorUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: {
            action: true,
            entityType: true,
            entityId: true,
            createdAt: true,
          },
        }),
      ]);

      const exportedAt = new Date().toISOString();

      await writeAudit(tx, {
        actorUserId: actor.id,
        workspaceId: null,
        action: "account.data_exported",
        entityType: "account",
        entityId: actor.id,
        changeSummary: { formatVersion: ACCOUNT_EXPORT_FORMAT_VERSION },
        requestId: meta.requestId,
      });

      return {
        formatVersion: ACCOUNT_EXPORT_FORMAT_VERSION,
        exportedAt,
        account: {
          email: user.email,
          displayName: user.displayName,
          bio: user.bio,
          avatarUrl: user.avatarUrl,
          isPlatformModerator: user.isPlatformModerator,
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString(),
        },
        workspaces: {
          memberships: memberships.map((row) => ({
            workspaceSlug: row.workspace.slug,
            workspaceName: row.workspace.name,
            role: row.role,
            joinedAt: row.createdAt.toISOString(),
            workspaceArchivedAt:
              row.workspace.archivedAt?.toISOString() ?? null,
          })),
          owned: ownedWorkspaces.map((row) => ({
            slug: row.slug,
            name: row.name,
            description: row.description,
            visibility: row.visibility,
            createdAt: row.createdAt.toISOString(),
            archivedAt: row.archivedAt?.toISOString() ?? null,
          })),
        },
        wishes: wishes.map((row) => ({
          ...row,
          publicConsentAt: row.publicConsentAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          archivedAt: row.archivedAt?.toISOString() ?? null,
        })),
        evidence: evidence.map((row) => ({
          ...row,
          verifiedAt: row.verifiedAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          wishPublicRef: row.wish.publicRef,
          wishTitle: row.wish.title,
          wish: undefined,
        })),
        assessments: assessments.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          wishPublicRef: row.wish.publicRef,
          wishTitle: row.wish.title,
          wish: undefined,
        })),
        briefs: briefs.map((row) => ({
          ...row,
          confirmedAt: row.confirmedAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          wishPublicRef: row.wish.publicRef,
          wishTitle: row.wish.title,
          wish: undefined,
        })),
        briefVersions: briefVersions.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          wishPublicRef: row.brief.wish.publicRef,
          wishTitle: row.brief.wish.title,
          brief: undefined,
        })),
        applications: applications.map((row) => ({
          ...row,
          decidedAt: row.decidedAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          briefTitle: row.brief.title,
          wishPublicRef: row.brief.wish.publicRef,
          wishTitle: row.brief.wish.title,
          brief: undefined,
        })),
        projects: projects.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          briefTitle: row.brief.title,
          wishPublicRef: row.brief.wish.publicRef,
          wishTitle: row.brief.wish.title,
          brief: undefined,
        })),
        projectUpdates: projectUpdates.map((row) => ({
          statusLabel: row.statusLabel,
          body: row.body,
          createdAt: row.createdAt.toISOString(),
          projectTitle: row.project.title,
        })),
        deliveries: deliveries.map((row) => ({
          ...row,
          reviewedAt: row.reviewedAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          projectTitle: row.project.title,
          project: undefined,
        })),
        deliveryReviews: deliveryReviews.map((row) => ({
          ...row,
          reviewedAt: row.reviewedAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          projectTitle: row.project.title,
          project: undefined,
        })),
        feedback: feedback.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
          wishPublicRef: row.wish.publicRef,
          wishTitle: row.wish.title,
          deliveryBriefVersion: row.delivery.briefVersion,
          wish: undefined,
          delivery: undefined,
        })),
        testerAuthorizations: testerAuthorizations.map((row) => ({
          ...row,
          grantedAt: row.grantedAt.toISOString(),
          revokedAt: row.revokedAt?.toISOString() ?? null,
          wishPublicRef: row.wish.publicRef,
          wishTitle: row.wish.title,
          wish: undefined,
        })),
        notifications: notifications.map((row) => ({
          ...row,
          readAt: row.readAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
        })),
        emailOutbox: emailOutbox.map((row) => ({
          ...row,
          sentAt: row.sentAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
        })),
        auditEvents: auditEvents.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
        })),
      };
    },
    { timeout: 30_000 },
  );
}
