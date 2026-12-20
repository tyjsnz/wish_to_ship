import { afterAll, afterEach, describe, expect, it } from "vitest";

import { getPrismaClient } from "@/lib/db/prisma";
import { AppError } from "@/lib/http/errors";
import type { InvitableRole } from "@/modules/access/policy";
import type { Actor } from "@/modules/auth/types";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
} from "@/modules/workspace/application/invitation-service";
import {
  changeWorkspaceMemberRole,
  createWorkspace,
  getWorkspaceMembersView,
  getWorkspaceOverview,
  listWorkspacesForActor,
  removeWorkspaceMember,
  transferWorkspaceOwnership,
} from "@/modules/workspace/application/workspace-service";
import { disconnectPrisma } from "@/lib/db/prisma";
import {
  extractInvitationToken,
  IntegrationFixture,
  MemoryEmailProvider,
  uniqueSlug,
  type TestIdentity,
} from "../support/integration-fixtures";

const fixture = new IntegrationFixture();

afterEach(async () => {
  await fixture.cleanup();
});

afterAll(async () => {
  await disconnectPrisma();
});

async function captureAppError(
  action: () => Promise<unknown>,
): Promise<AppError> {
  try {
    await action();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error("Expected the operation to be rejected.");
}

async function makeWorkspace(owner: Actor, label: string) {
  const slug = uniqueSlug(label);
  const workspace = await createWorkspace(
    owner,
    { name: `${label} 工作区`, slug, description: undefined },
    { requestId: `create-${slug}` },
  );
  fixture.trackWorkspace(workspace.id);
  return workspace;
}

async function addMember(
  owner: Actor,
  workspaceSlug: string,
  identity: TestIdentity,
  role: InvitableRole,
) {
  const mailer = new MemoryEmailProvider();
  const invitation = await createWorkspaceInvitation(
    owner,
    workspaceSlug,
    { email: identity.email, role },
    { emailProvider: mailer, appUrl: "http://localhost:3000" },
  );
  const message = mailer.messages.at(-1);
  if (!message) {
    throw new Error("Invitation email was not captured.");
  }
  const token = extractInvitationToken(message.text);
  const accepted = await acceptWorkspaceInvitation(identity.actor, token);
  return { invitation, token, accepted };
}

describe("workspace creation and tenant isolation", () => {
  it("creates exactly one Owner membership and writes audit in the same transaction", async () => {
    const prisma = getPrismaClient();
    const chen = await fixture.identity("chen");
    const workspace = await makeWorkspace(chen.actor, "team-a");

    expect(workspace).toMatchObject({
      role: "owner",
      memberCount: 1,
      visibility: "private",
    });

    const memberships = await prisma.workspaceMembership.findMany({
      where: { workspaceId: workspace.id },
      select: { userId: true, role: true },
    });
    expect(memberships).toEqual([{ userId: chen.actor.id, role: "owner" }]);

    const row = await prisma.workspace.findUniqueOrThrow({
      where: { id: workspace.id },
      select: { ownerUserId: true, slug: true },
    });
    expect(row.ownerUserId).toBe(chen.actor.id);

    const audits = await prisma.auditLog.findMany({
      where: { workspaceId: workspace.id },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorUserId: chen.actor.id,
      workspaceId: workspace.id,
      action: "workspace.created",
      entityType: "workspace",
      entityId: workspace.id,
      requestId: `create-${workspace.slug}`,
      changeSummary: {
        slug: workspace.slug,
        initialRole: "owner",
      },
    });

    const dana = await fixture.identity("dana");
    const conflict = await captureAppError(() =>
      createWorkspace(dana.actor, {
        name: "抢占同名工作区",
        slug: workspace.slug,
        description: undefined,
      }),
    );
    expect(conflict.status).toBe(409);
    expect(conflict.code).toBe("WORKSPACE_SLUG_TAKEN");
    expect(
      await prisma.auditLog.count({ where: { workspaceId: workspace.id } }),
    ).toBe(1);
    expect(
      await prisma.workspaceMembership.count({
        where: { workspaceId: workspace.id },
      }),
    ).toBe(1);

    expect(
      (await listWorkspacesForActor(chen.actor)).map((item) => item.id),
    ).toEqual([workspace.id]);
    expect(await listWorkspacesForActor(dana.actor)).toEqual([]);
  });

  it("returns indistinguishable not-found failures across tenants", async () => {
    const prisma = getPrismaClient();
    const chen = await fixture.identity("chen");
    const evan = await fixture.identity("evan");
    const dana = await fixture.identity("dana");
    const charlie = await fixture.identity("charlie");
    const teamA = await makeWorkspace(chen.actor, "team-a");
    const teamB = await makeWorkspace(evan.actor, "team-b");
    await addMember(chen.actor, teamA.slug, dana, "member");
    await addMember(chen.actor, teamA.slug, charlie, "admin");

    const overviewA = await getWorkspaceOverview(dana.actor, teamA.slug);
    expect(overviewA.role).toBe("member");
    expect(overviewA.memberCount).toBe(3);
    expect(overviewA.pendingInvitationCount).toBeNull();

    const danaView = await getWorkspaceMembersView(dana.actor, teamA.slug);
    expect(danaView.currentRole).toBe("member");
    expect(danaView.invitations).toEqual([]);
    expect(danaView.members.map((member) => member.role).sort()).toEqual([
      "admin",
      "member",
      "owner",
    ]);

    const crossOverview = await captureAppError(() =>
      getWorkspaceOverview(dana.actor, teamB.slug),
    );
    const missingOverview = await captureAppError(() =>
      getWorkspaceOverview(dana.actor, uniqueSlug("missing")),
    );
    for (const failure of [crossOverview, missingOverview]) {
      expect(failure.status).toBe(404);
      expect(failure.code).toBe("WORKSPACE_NOT_FOUND");
      expect(failure.message).toBe("工作区不存在或你无权访问。");
    }

    const crossMembers = await captureAppError(() =>
      getWorkspaceMembersView(dana.actor, teamB.slug),
    );
    expect(crossMembers.status).toBe(404);
    expect(crossMembers.code).toBe("WORKSPACE_NOT_FOUND");

    expect(
      (await listWorkspacesForActor(dana.actor)).map((item) => item.id),
    ).toEqual([teamA.id]);

    const beforeAuditCount = await prisma.auditLog.count({
      where: { workspaceId: teamB.id },
    });
    await captureAppError(() =>
      changeWorkspaceMemberRole(dana.actor, teamB.slug, evan.actor.id, {
        role: "member",
        reason: undefined,
      }),
    );
    expect(
      await prisma.auditLog.count({ where: { workspaceId: teamB.id } }),
    ).toBe(beforeAuditCount);
    expect(
      await prisma.workspaceMembership.count({
        where: { workspaceId: teamB.id },
      }),
    ).toBe(1);
  });
});

describe("workspace role boundaries and last-owner protection", () => {
  it("enforces Member, Admin, and Owner management permissions", async () => {
    const prisma = getPrismaClient();
    const chen = await fixture.identity("chen");
    const bob = await fixture.identity("bob");
    const dana = await fixture.identity("dana");
    const charlie = await fixture.identity("charlie");
    const workspace = await makeWorkspace(chen.actor, "roles");
    await addMember(chen.actor, workspace.slug, bob, "admin");
    await addMember(chen.actor, workspace.slug, dana, "member");

    const auditBeforeMemberAttempts = await prisma.auditLog.count({
      where: { workspaceId: workspace.id },
    });
    const unusedMailer = new MemoryEmailProvider();
    const memberInvite = await captureAppError(() =>
      createWorkspaceInvitation(
        dana.actor,
        workspace.slug,
        { email: charlie.email, role: "member" },
        { emailProvider: unusedMailer, appUrl: "http://localhost:3000" },
      ),
    );
    expect(memberInvite.status).toBe(403);
    expect(memberInvite.code).toBe("WORKSPACE_ACTION_FORBIDDEN");
    expect(unusedMailer.messages).toHaveLength(0);

    const memberRoleChange = await captureAppError(() =>
      changeWorkspaceMemberRole(dana.actor, workspace.slug, bob.actor.id, {
        role: "member",
        reason: undefined,
      }),
    );
    expect(memberRoleChange.status).toBe(403);
    await expect(
      removeWorkspaceMember(dana.actor, workspace.slug, bob.actor.id, {
        reason: undefined,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: "WORKSPACE_ACTION_FORBIDDEN",
    });
    await expect(
      transferWorkspaceOwnership(dana.actor, workspace.slug, {
        userId: bob.actor.id,
        reason: undefined,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: "WORKSPACE_ACTION_FORBIDDEN",
    });
    expect(
      await prisma.auditLog.count({ where: { workspaceId: workspace.id } }),
    ).toBe(auditBeforeMemberAttempts);

    await expect(
      changeWorkspaceMemberRole(bob.actor, workspace.slug, dana.actor.id, {
        role: "admin",
        reason: undefined,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: "WORKSPACE_ACTION_FORBIDDEN",
    });
    await expect(
      createWorkspaceInvitation(
        bob.actor,
        workspace.slug,
        { email: charlie.email, role: "admin" },
        { emailProvider: unusedMailer, appUrl: "http://localhost:3000" },
      ),
    ).rejects.toMatchObject({
      status: 403,
      code: "WORKSPACE_ACTION_FORBIDDEN",
    });
    await expect(
      removeWorkspaceMember(bob.actor, workspace.slug, chen.actor.id, {
        reason: undefined,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: "WORKSPACE_ACTION_FORBIDDEN",
    });

    await removeWorkspaceMember(
      bob.actor,
      workspace.slug,
      dana.actor.id,
      { reason: "项目结束" },
      { requestId: "remove-dana-member" },
    );
    expect(
      await prisma.workspaceMembership.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: workspace.id,
            userId: dana.actor.id,
          },
        },
      }),
    ).toBeNull();
    const removalAudit = await prisma.auditLog.findFirstOrThrow({
      where: {
        workspaceId: workspace.id,
        action: "membership.removed",
        actorUserId: bob.actor.id,
      },
    });
    expect(removalAudit).toMatchObject({
      entityType: "workspace_membership",
      requestId: "remove-dana-member",
      changeSummary: {
        targetUserId: dana.actor.id,
        previousRole: "member",
        reason: "项目结束",
      },
    });

    await addMember(chen.actor, workspace.slug, dana, "member");
    const ownerAuditBefore = await prisma.auditLog.count({
      where: { workspaceId: workspace.id },
    });
    const demoteLastOwner = await captureAppError(() =>
      changeWorkspaceMemberRole(chen.actor, workspace.slug, chen.actor.id, {
        role: "admin",
        reason: undefined,
      }),
    );
    expect(demoteLastOwner.status).toBe(409);
    expect(demoteLastOwner.code).toBe("LAST_OWNER_PROTECTED");
    const removeLastOwner = await captureAppError(() =>
      removeWorkspaceMember(chen.actor, workspace.slug, chen.actor.id, {
        reason: undefined,
      }),
    );
    expect(removeLastOwner.status).toBe(409);
    expect(removeLastOwner.code).toBe("LAST_OWNER_PROTECTED");
    expect(
      await prisma.auditLog.count({ where: { workspaceId: workspace.id } }),
    ).toBe(ownerAuditBefore);

    const promoted = await changeWorkspaceMemberRole(
      chen.actor,
      workspace.slug,
      dana.actor.id,
      { role: "admin", reason: "分担成员管理" },
      { requestId: "promote-dana" },
    );
    expect(promoted.role).toBe("admin");
    const promotionAudit = await prisma.auditLog.findFirstOrThrow({
      where: {
        workspaceId: workspace.id,
        action: "membership.role_changed",
        actorUserId: chen.actor.id,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(promotionAudit).toMatchObject({
      requestId: "promote-dana",
      entityType: "workspace_membership",
      changeSummary: {
        targetUserId: dana.actor.id,
        fromRole: "member",
        toRole: "admin",
        reason: "分担成员管理",
      },
    });

    // An Admin still cannot manage another Admin or the Owner.
    await expect(
      removeWorkspaceMember(bob.actor, workspace.slug, dana.actor.id, {
        reason: undefined,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: "WORKSPACE_ACTION_FORBIDDEN",
    });

    await changeWorkspaceMemberRole(chen.actor, workspace.slug, dana.actor.id, {
      role: "member",
      reason: undefined,
    });
    expect(
      (
        await prisma.workspaceMembership.findUniqueOrThrow({
          where: {
            workspaceId_userId: {
              workspaceId: workspace.id,
              userId: dana.actor.id,
            },
          },
          select: { role: true },
        })
      ).role,
    ).toBe("member");
  });

  it("transfers ownership atomically and leaves exactly one owner", async () => {
    const prisma = getPrismaClient();
    const chen = await fixture.identity("chen");
    const bob = await fixture.identity("bob");
    const dana = await fixture.identity("dana");
    const workspace = await makeWorkspace(chen.actor, "transfer");
    await addMember(chen.actor, workspace.slug, bob, "admin");
    await addMember(chen.actor, workspace.slug, dana, "member");

    await transferWorkspaceOwnership(
      chen.actor,
      workspace.slug,
      { userId: bob.actor.id, reason: "计划交接" },
      { requestId: "transfer-to-bob" },
    );
    const workspaceRow = await prisma.workspace.findUniqueOrThrow({
      where: { id: workspace.id },
      select: { ownerUserId: true },
    });
    expect(workspaceRow.ownerUserId).toBe(bob.actor.id);
    const memberships = await prisma.workspaceMembership.findMany({
      where: { workspaceId: workspace.id },
      select: { userId: true, role: true },
    });
    expect(memberships).toEqual(
      expect.arrayContaining([
        { userId: chen.actor.id, role: "admin" },
        { userId: bob.actor.id, role: "owner" },
        { userId: dana.actor.id, role: "member" },
      ]),
    );
    expect(
      memberships.filter((member) => member.role === "owner"),
    ).toHaveLength(1);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        workspaceId: workspace.id,
        action: "workspace.ownership_transferred",
      },
    });
    expect(audit).toMatchObject({
      actorUserId: chen.actor.id,
      entityType: "workspace",
      entityId: workspace.id,
      requestId: "transfer-to-bob",
      changeSummary: {
        fromUserId: chen.actor.id,
        toUserId: bob.actor.id,
        reason: "计划交接",
      },
    });

    await expect(
      transferWorkspaceOwnership(chen.actor, workspace.slug, {
        userId: dana.actor.id,
        reason: undefined,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: "WORKSPACE_ACTION_FORBIDDEN",
    });
    await expect(
      changeWorkspaceMemberRole(bob.actor, workspace.slug, bob.actor.id, {
        role: "member",
        reason: undefined,
      }),
    ).rejects.toMatchObject({ status: 409, code: "LAST_OWNER_PROTECTED" });
    await expect(
      removeWorkspaceMember(bob.actor, workspace.slug, bob.actor.id, {
        reason: undefined,
      }),
    ).rejects.toMatchObject({ status: 409, code: "LAST_OWNER_PROTECTED" });
  });

  it("serializes concurrent ownership transfers so only one owner remains", async () => {
    const prisma = getPrismaClient();
    const chen = await fixture.identity("chen-race");
    const bob = await fixture.identity("bob-race");
    const dana = await fixture.identity("dana-race");
    const workspace = await makeWorkspace(chen.actor, "race");
    await addMember(chen.actor, workspace.slug, bob, "member");
    await addMember(chen.actor, workspace.slug, dana, "member");

    const outcomes = await Promise.allSettled([
      transferWorkspaceOwnership(chen.actor, workspace.slug, {
        userId: bob.actor.id,
        reason: undefined,
      }),
      transferWorkspaceOwnership(chen.actor, workspace.slug, {
        userId: dana.actor.id,
        reason: undefined,
      }),
    ]);
    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    const rejected = outcomes.find(
      (outcome): outcome is PromiseRejectedResult =>
        outcome.status === "rejected",
    );
    expect(rejected?.reason).toMatchObject({
      status: 403,
      code: "WORKSPACE_ACTION_FORBIDDEN",
    });

    const [workspaceRow, owners, ownerMembership] = await Promise.all([
      prisma.workspace.findUniqueOrThrow({
        where: { id: workspace.id },
        select: { ownerUserId: true },
      }),
      prisma.workspaceMembership.findMany({
        where: { workspaceId: workspace.id, role: "owner" },
        select: { userId: true },
      }),
      prisma.workspaceMembership.findFirstOrThrow({
        where: {
          workspaceId: workspace.id,
          user: { id: { in: [bob.actor.id, dana.actor.id] } },
          role: "owner",
        },
        select: { userId: true },
      }),
    ]);
    expect(owners).toHaveLength(1);
    expect(owners[0]?.userId).toBe(workspaceRow.ownerUserId);
    expect(ownerMembership.userId).toBe(workspaceRow.ownerUserId);
    expect(
      (
        await prisma.workspaceMembership.findUniqueOrThrow({
          where: {
            workspaceId_userId: {
              workspaceId: workspace.id,
              userId: chen.actor.id,
            },
          },
          select: { role: true },
        })
      ).role,
    ).toBe("admin");
  });
});
