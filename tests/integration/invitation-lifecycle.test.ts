import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";
import { AppError } from "@/lib/http/errors";
import { generateOpaqueToken, hashOpaqueToken } from "@/modules/auth/token";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  getInvitationPreview,
  revokeWorkspaceInvitation,
} from "@/modules/workspace/application/invitation-service";
import { createWorkspace } from "@/modules/workspace/application/workspace-service";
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

async function makeWorkspace(owner: TestIdentity) {
  const slug = uniqueSlug("invite");
  const workspace = await createWorkspace(owner.actor, {
    name: "邀请测试工作区",
    slug,
    description: "验证邀请生命周期",
  });
  fixture.trackWorkspace(workspace.id);
  return workspace;
}

async function issueInvitation(
  owner: TestIdentity,
  slug: string,
  invitee: TestIdentity,
  role: "admin" | "member",
  mailer = new MemoryEmailProvider(),
  requestId?: string,
) {
  const created = await createWorkspaceInvitation(
    owner.actor,
    slug,
    { email: invitee.email, role },
    {
      emailProvider: mailer,
      appUrl: "http://localhost:3000",
      requestId,
    },
  );
  const message = mailer.messages.at(-1);
  if (!message) {
    throw new Error("Expected a captured invitation message.");
  }
  return { created, token: extractInvitationToken(message.text), message };
}

describe("workspace invitation lifecycle", () => {
  it("stores only a token hash, accepts once for the matching email, and audits without token/email", async () => {
    const prisma = getPrismaClient();
    const chen = await fixture.identity("chen");
    const dana = await fixture.identity("dana");
    const mallory = await fixture.identity("mallory");
    const workspace = await makeWorkspace(chen);
    const mailer = new MemoryEmailProvider();

    const { token, message, created } = await issueInvitation(
      chen,
      workspace.slug,
      dana,
      "member",
      mailer,
      "invite-dana-request",
    );
    expect(message).toMatchObject({
      kind: "workspace_invitation",
      to: dana.email,
    });
    expect(message.text).toContain(workspace.name);
    expect(created).toMatchObject({
      invitedEmail: dana.email,
      role: "member",
      status: "pending",
      delivery: "sent",
    });

    const stored = await prisma.workspaceInvitation.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(stored.tokenHash).toBe(hashOpaqueToken(token));
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.invitedEmail).toBe(dana.email);
    expect(stored.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(JSON.stringify(stored)).not.toContain(token);

    const createdAudit = await prisma.auditLog.findFirstOrThrow({
      where: { workspaceId: workspace.id, action: "invitation.created" },
    });
    expect(createdAudit).toMatchObject({
      actorUserId: chen.actor.id,
      workspaceId: workspace.id,
      entityType: "workspace_invitation",
      entityId: created.id,
      requestId: "invite-dana-request",
      changeSummary: { role: "member" },
    });
    const createdSummary = JSON.stringify(createdAudit.changeSummary);
    expect(createdSummary).not.toContain(token);
    expect(createdSummary).not.toContain(dana.email);

    const mismatch = await captureAppError(() =>
      acceptWorkspaceInvitation(mallory.actor, token),
    );
    expect(mismatch.status).toBe(403);
    expect(mismatch.code).toBe("INVITATION_EMAIL_MISMATCH");
    expect(
      await prisma.workspaceMembership.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: workspace.id,
            userId: mallory.actor.id,
          },
        },
      }),
    ).toBeNull();
    expect(
      await prisma.workspaceInvitation.count({
        where: { id: created.id, status: "pending" },
      }),
    ).toBe(1);

    const preview = await getInvitationPreview(dana.actor, token);
    expect(preview).toMatchObject({
      workspaceName: workspace.name,
      role: "member",
    });
    await expect(
      getInvitationPreview(mallory.actor, token),
    ).rejects.toMatchObject({
      code: "INVITATION_EMAIL_MISMATCH",
    });

    const accepted = await acceptWorkspaceInvitation(dana.actor, token, {
      requestId: "accept-dana-request",
    });
    expect(accepted).toEqual({
      workspaceSlug: workspace.slug,
      workspaceName: workspace.name,
      role: "member",
    });
    const acceptedRow = await prisma.workspaceInvitation.findUniqueOrThrow({
      where: { id: created.id },
      select: { status: true, acceptedBy: true },
    });
    expect(acceptedRow).toEqual({
      status: "accepted",
      acceptedBy: dana.actor.id,
    });
    const membership = await prisma.workspaceMembership.findUniqueOrThrow({
      where: {
        workspaceId_userId: {
          workspaceId: workspace.id,
          userId: dana.actor.id,
        },
      },
      select: { id: true, role: true },
    });
    expect(membership.role).toBe("member");

    const acceptedAudits = await prisma.auditLog.findMany({
      where: {
        workspaceId: workspace.id,
        action: "invitation.accepted",
      },
    });
    expect(acceptedAudits).toHaveLength(1);
    expect(acceptedAudits[0]).toMatchObject({
      actorUserId: dana.actor.id,
      entityType: "workspace_invitation",
      entityId: created.id,
      requestId: "accept-dana-request",
      changeSummary: {
        role: "member",
        membershipId: membership.id,
        acceptedByUserId: dana.actor.id,
      },
    });
    expect(JSON.stringify(acceptedAudits[0]?.changeSummary)).not.toContain(
      token,
    );

    const reused = await captureAppError(() =>
      acceptWorkspaceInvitation(dana.actor, token),
    );
    expect(reused.status).toBe(409);
    expect(reused.code).toBe("INVITATION_NOT_PENDING");
    expect(
      await prisma.auditLog.count({
        where: {
          workspaceId: workspace.id,
          action: "invitation.accepted",
        },
      }),
    ).toBe(1);

    const unknownToken = generateOpaqueToken();
    const unknown = await captureAppError(() =>
      acceptWorkspaceInvitation(dana.actor, unknownToken),
    );
    expect(unknown.status).toBe(404);
    expect(unknown.code).toBe("INVITATION_NOT_FOUND");
  });

  it("rejects expired tokens and allows a fresh invitation after marking the old one expired", async () => {
    const prisma = getPrismaClient();
    const chen = await fixture.identity("chen");
    const dana = await fixture.identity("dana");
    const workspace = await makeWorkspace(chen);
    const first = await issueInvitation(chen, workspace.slug, dana, "member");

    const oldCreatedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await prisma.workspaceInvitation.update({
      where: { id: first.created.id },
      data: {
        createdAt: oldCreatedAt,
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    const expired = await captureAppError(() =>
      acceptWorkspaceInvitation(dana.actor, first.token),
    );
    expect(expired.status).toBe(410);
    expect(expired.code).toBe("INVITATION_EXPIRED");
    expect(
      await prisma.workspaceMembership.count({
        where: { workspaceId: workspace.id, userId: dana.actor.id },
      }),
    ).toBe(0);

    const second = await issueInvitation(chen, workspace.slug, dana, "member");
    expect(second.token).not.toBe(first.token);
    const statuses = await prisma.workspaceInvitation.findMany({
      where: { workspaceId: workspace.id, invitedEmail: dana.email },
      orderBy: { createdAt: "asc" },
      select: { id: true, status: true },
    });
    expect(statuses).toEqual([
      { id: first.created.id, status: "expired" },
      { id: second.created.id, status: "pending" },
    ]);

    const accepted = await acceptWorkspaceInvitation(dana.actor, second.token);
    expect(accepted.role).toBe("member");
    await expect(
      acceptWorkspaceInvitation(dana.actor, first.token),
    ).rejects.toMatchObject({ code: "INVITATION_EXPIRED", status: 410 });
  });

  it("enforces duplicate, role-boundary, revocation, and delivery-failure behavior", async () => {
    const prisma = getPrismaClient();
    const chen = await fixture.identity("chen");
    const bob = await fixture.identity("bob");
    const dana = await fixture.identity("dana");
    const charlie = await fixture.identity("charlie");
    const erin = await fixture.identity("erin");
    const workspace = await makeWorkspace(chen);
    const bobMailer = new MemoryEmailProvider();
    const bobInvite = await issueInvitation(
      chen,
      workspace.slug,
      bob,
      "admin",
      bobMailer,
    );
    const duplicateInviteMailer = new MemoryEmailProvider();
    const secondAttempt = await captureAppError(() =>
      createWorkspaceInvitation(
        chen.actor,
        workspace.slug,
        { email: bob.email, role: "admin" },
        {
          emailProvider: duplicateInviteMailer,
          appUrl: "http://localhost:3000",
        },
      ),
    );
    expect(secondAttempt.code).toBe("INVITATION_ALREADY_PENDING");
    expect(duplicateInviteMailer.messages).toHaveLength(0);
    await acceptWorkspaceInvitation(bob.actor, bobInvite.token);

    const danaMailer = new MemoryEmailProvider();
    const danaInvite = await issueInvitation(
      chen,
      workspace.slug,
      dana,
      "member",
      danaMailer,
    );
    await acceptWorkspaceInvitation(dana.actor, danaInvite.token);
    const alreadyMemberMailer = new MemoryEmailProvider();
    await expect(
      createWorkspaceInvitation(
        chen.actor,
        workspace.slug,
        { email: dana.email, role: "member" },
        { emailProvider: alreadyMemberMailer, appUrl: "http://localhost:3000" },
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: "ALREADY_WORKSPACE_MEMBER",
    });
    expect(alreadyMemberMailer.messages).toHaveLength(0);

    const adminInviteMailer = new MemoryEmailProvider();
    const adminInvite = await issueInvitation(
      chen,
      workspace.slug,
      charlie,
      "admin",
      adminInviteMailer,
    );
    await expect(
      revokeWorkspaceInvitation(
        bob.actor,
        workspace.slug,
        adminInvite.created.id,
      ),
    ).rejects.toMatchObject({
      status: 403,
      code: "WORKSPACE_ACTION_FORBIDDEN",
    });
    expect(
      (
        await prisma.workspaceInvitation.findUniqueOrThrow({
          where: { id: adminInvite.created.id },
          select: { status: true },
        })
      ).status,
    ).toBe("pending");

    const memberInviteMailer = new MemoryEmailProvider();
    const memberInvite = await issueInvitation(
      bob,
      workspace.slug,
      erin,
      "member",
      memberInviteMailer,
      "admin-invite-erin",
    );
    await revokeWorkspaceInvitation(
      bob.actor,
      workspace.slug,
      memberInvite.created.id,
      {
        requestId: "revoke-erin-request",
      },
    );
    expect(
      (
        await prisma.workspaceInvitation.findUniqueOrThrow({
          where: { id: memberInvite.created.id },
          select: { status: true },
        })
      ).status,
    ).toBe("revoked");
    await expect(
      acceptWorkspaceInvitation(erin.actor, memberInvite.token),
    ).rejects.toMatchObject({ status: 409, code: "INVITATION_NOT_PENDING" });
    expect(
      await prisma.workspaceMembership.count({
        where: { workspaceId: workspace.id, userId: erin.actor.id },
      }),
    ).toBe(0);
    const revokeAudit = await prisma.auditLog.findFirstOrThrow({
      where: {
        workspaceId: workspace.id,
        action: "invitation.revoked",
        actorUserId: bob.actor.id,
      },
    });
    expect(revokeAudit).toMatchObject({
      entityType: "workspace_invitation",
      entityId: memberInvite.created.id,
      requestId: "revoke-erin-request",
      changeSummary: { role: "member" },
    });
    expect(JSON.stringify(revokeAudit.changeSummary)).not.toContain(erin.email);

    await revokeWorkspaceInvitation(
      chen.actor,
      workspace.slug,
      adminInvite.created.id,
    );
    await expect(
      acceptWorkspaceInvitation(charlie.actor, adminInvite.token),
    ).rejects.toMatchObject({ status: 409, code: "INVITATION_NOT_PENDING" });

    const frank = await fixture.identity("frank");
    const failingMailer = new MemoryEmailProvider();
    failingMailer.failNext = true;
    const stderr = vi
      .spyOn(process.stderr, "write")
      .mockImplementation(() => true);
    try {
      const deliveryError = await captureAppError(() =>
        createWorkspaceInvitation(
          chen.actor,
          workspace.slug,
          { email: frank.email, role: "member" },
          {
            emailProvider: failingMailer,
            appUrl: "http://localhost:3000",
            requestId: "invite-delivery-failure",
          },
        ),
      );
      expect(deliveryError.status).toBe(502);
      expect(deliveryError.code).toBe("INVITATION_EMAIL_DELIVERY_FAILED");
      const logs = stderr.mock.calls.map((call) => String(call[0])).join("");
      expect(logs).toContain("invitation_email_failed");
      expect(logs).toContain("invite-delivery-failure");
      expect(logs).not.toContain(frank.email);
      expect(logs).not.toContain("Simulated provider failure");
    } finally {
      stderr.mockRestore();
    }
    expect(
      await prisma.workspaceInvitation.count({
        where: {
          workspaceId: workspace.id,
          invitedEmail: frank.email,
          status: "pending",
        },
      }),
    ).toBe(1);
  });
});
