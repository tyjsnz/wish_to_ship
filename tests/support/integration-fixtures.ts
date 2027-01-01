import { randomUUID } from "node:crypto";

import { getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";
import { ensureAppUserForAuthUser } from "@/modules/auth/identity";
import type { EmailMessage, EmailProvider } from "@/lib/providers/email/types";

export interface TestIdentity {
  actor: Actor;
  authUserId: string;
  email: string;
}

export class MemoryEmailProvider implements EmailProvider {
  readonly messages: EmailMessage[] = [];
  failNext = false;

  async send(message: EmailMessage): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error(
        "Simulated provider failure with private recipient data.",
      );
    }
    this.messages.push(message);
  }
}

export function uniqueSlug(prefix = "team"): string {
  return `${prefix}-${randomUUID().slice(0, 8)}`;
}

export function extractInvitationToken(text: string): string {
  const match = text.match(/\/invitations\/([A-Za-z0-9_-]{43})/);
  if (!match?.[1]) {
    throw new Error("Invitation link was not found in the captured email.");
  }
  return match[1];
}

export class IntegrationFixture {
  private readonly authUserIds = new Set<string>();
  private readonly workspaceIds = new Set<string>();

  trackWorkspace(id: string): void {
    this.workspaceIds.add(id);
  }

  async identity(label: string): Promise<TestIdentity> {
    const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
    const safeLabel = label.toLowerCase().replace(/[^a-z0-9]/g, "");
    const email = `${safeLabel}-${suffix}@example.test`;
    const authUserId = `test-${safeLabel}-${suffix}`;
    const prisma = getPrismaClient();
    await prisma.user.create({
      data: {
        id: authUserId,
        email,
        emailVerified: new Date(),
      },
    });
    this.authUserIds.add(authUserId);
    const actor = await ensureAppUserForAuthUser({ id: authUserId, email });
    return { actor, authUserId, email };
  }

  async cleanup(): Promise<void> {
    const prisma = getPrismaClient();
    const authUserIds = [...this.authUserIds];
    const appUsers =
      authUserIds.length === 0
        ? []
        : await prisma.appUser.findMany({
            where: { authSubject: { in: authUserIds } },
            select: { id: true },
          });
    const appUserIds = appUsers.map((user) => user.id);

    const ownedWorkspaceIds =
      appUserIds.length === 0
        ? []
        : (
            await prisma.workspace.findMany({
              where: {
                OR: [
                  { ownerUserId: { in: appUserIds } },
                  { memberships: { some: { userId: { in: appUserIds } } } },
                ],
              },
              select: { id: true },
            })
          ).map((workspace) => workspace.id);

    const workspaceIds = [
      ...new Set([...this.workspaceIds, ...ownedWorkspaceIds]),
    ];
    // 2026-12-30 M2: wishes.owner_user_id and audit_logs.actor_user_id are RESTRICT,
    // so delete wishes/audit rows for test actors (including cross-workspace wishes)
    // before deleting workspaces and users. Cascades clean history/idempotency rows.
    if (appUserIds.length > 0 || workspaceIds.length > 0) {
      const wishScope = {
        OR: [
          ...(appUserIds.length > 0
            ? [
                { ownerUserId: { in: appUserIds } },
                {
                  idempotencyKeys: {
                    some: { actorUserId: { in: appUserIds } },
                  },
                },
              ]
            : []),
          ...(workspaceIds.length > 0
            ? [{ workspaceId: { in: workspaceIds } }]
            : []),
        ],
      };
      // 2026-12-31 M3: evidence.actor_user_id / verified_by and assessments.assessed_by are
      // RESTRICT — remove evidence/assessments created or verified by test actors even on
      // wishes outside wishScope BEFORE deleting wishes and app_users.
      await prisma.evidence.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [
                  { actorUserId: { in: appUserIds } },
                  { verifiedBy: { in: appUserIds } },
                ]
              : []),
            { wish: wishScope },
          ],
        },
      });
      await prisma.opportunityAssessment.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [{ assessedBy: { in: appUserIds } }]
              : []),
            { wish: wishScope },
          ],
        },
      });
      // 2026-12-31 M5: notifications, feedback, deliveries, updates and tester authorizations have
      // RESTRICT FKs to app_users; adoption_feedback/deliveries RESTRICT each other. Delete in
      // dependency order before projects, wishes and users.
      const testerAuthScope = {
        OR: [
          ...(appUserIds.length > 0
            ? [
                { testerUserId: { in: appUserIds } },
                { grantedBy: { in: appUserIds } },
                { revokedBy: { in: appUserIds } },
              ]
            : []),
          { wish: wishScope },
        ],
      };
      await prisma.emailOutbox.deleteMany({
        where: {
          ...(appUserIds.length > 0
            ? { recipientUserId: { in: appUserIds } }
            : { id: { in: [] as string[] } }),
        },
      });
      for (const appUserId of appUserIds) {
        await prisma.$executeRaw`
          DELETE FROM "rate_limit_counters"
          WHERE "bucket_key" LIKE ${`%${appUserId}%`}
        `;
      }
      await prisma.notification.deleteMany({
        where: {
          ...(appUserIds.length > 0
            ? { recipientUserId: { in: appUserIds } }
            : { id: { in: [] as string[] } }),
        },
      });
      await prisma.adoptionFeedback.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [{ submittedBy: { in: appUserIds } }]
              : []),
            { authorization: testerAuthScope },
            { wish: wishScope },
          ],
        },
      });
      await prisma.buildUpdate.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [{ authorUserId: { in: appUserIds } }]
              : []),
            { project: { brief: { wish: wishScope } } },
          ],
        },
      });
      await prisma.delivery.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [
                  { submittedBy: { in: appUserIds } },
                  { reviewedBy: { in: appUserIds } },
                ]
              : []),
            { project: { brief: { wish: wishScope } } },
          ],
        },
      });
      await prisma.testerAuthorization.deleteMany({
        where: testerAuthScope,
      });

      // 2026-12-31 M4: brief/build rows have RESTRICT FKs to app_users and cascade from wishes;
      // remove rows owned by test actors or attached to test wishes before deleting wishes/users.
      await prisma.buildProjectStatusHistory.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [{ actorUserId: { in: appUserIds } }]
              : []),
            { project: { brief: { wish: wishScope } } },
          ],
        },
      });
      await prisma.buildProject.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [{ builderUserId: { in: appUserIds } }]
              : []),
            { brief: { wish: wishScope } },
          ],
        },
      });
      await prisma.buildApplication.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [
                  { applicantUserId: { in: appUserIds } },
                  { decisionBy: { in: appUserIds } },
                ]
              : []),
            { brief: { wish: wishScope } },
          ],
        },
      });
      await prisma.briefVersion.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [{ createdBy: { in: appUserIds } }]
              : []),
            { brief: { wish: wishScope } },
          ],
        },
      });
      await prisma.brief.deleteMany({
        where: {
          OR: [
            ...(appUserIds.length > 0
              ? [
                  { createdBy: { in: appUserIds } },
                  { confirmedBy: { in: appUserIds } },
                ]
              : []),
            { wish: wishScope },
          ],
        },
      });
      if (appUserIds.length > 0) {
        await prisma.idempotencyKey.deleteMany({
          where: { actorUserId: { in: appUserIds } },
        });
      }
      const wishIdsInScope = (
        await prisma.wish.findMany({
          where: wishScope,
          select: { id: true },
        })
      ).map((row) => row.id);
      if (wishIdsInScope.length > 0) {
        // 2027-01-01 C-14 cleanup: system-actor audit rows (e.g. the automatic
        // adopted -> shipped revert when feedback is withdrawn) have no actor FK, so
        // remove them together with the test wishes to keep the shared DB orphan-free.
        await prisma.auditLog.deleteMany({
          where: {
            entityType: "wish",
            entityId: { in: wishIdsInScope },
            actorUserId: null,
          },
        });
      }
      await prisma.wish.deleteMany({ where: wishScope });
    }
    if (workspaceIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { workspaceId: { in: workspaceIds } },
      });
      await prisma.workspace.deleteMany({
        where: { id: { in: workspaceIds } },
      });
    }
    if (appUserIds.length > 0) {
      await prisma.wishStatusHistory.deleteMany({
        where: { actorUserId: { in: appUserIds } },
      });
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: appUserIds } },
      });
      await prisma.appUser.deleteMany({ where: { id: { in: appUserIds } } });
    }
    if (authUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: authUserIds } } });
    }

    this.workspaceIds.clear();
    this.authUserIds.clear();
  }
}
