import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { GET as getOverviewRoute } from "@/app/api/v1/workspaces/[slug]/overview/route";
import { POST as createInvitationRoute } from "@/app/api/v1/workspaces/[slug]/invitations/route";
import { PATCH as patchMemberRoute } from "@/app/api/v1/workspaces/[slug]/members/[userId]/route";
import {
  GET as listWorkspacesRoute,
  POST as createWorkspaceRoute,
} from "@/app/api/v1/workspaces/route";
import { POST as acceptInvitationRoute } from "@/app/api/v1/workspace-invitations/[token]/accept/route";
import { getServerEnv } from "@/lib/config/env";
import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
} from "@/modules/workspace/application/invitation-service";
import {
  createWorkspace,
  getWorkspaceOverview,
} from "@/modules/workspace/application/workspace-service";
import {
  extractInvitationToken,
  IntegrationFixture,
  MemoryEmailProvider,
  uniqueSlug,
  type TestIdentity,
} from "../support/integration-fixtures";

const authState = vi.hoisted(() => ({
  actor: null as Actor | null,
}));

vi.mock("@/modules/auth/actor", async () => {
  const { AppError } = await import("@/lib/http/errors");
  return {
    getActor: async () => authState.actor,
    requireActor: async () => {
      if (!authState.actor) {
        throw new AppError({
          code: "AUTHENTICATION_REQUIRED",
          status: 401,
          message: "请先登录后再继续。",
        });
      }
      return authState.actor;
    },
  };
});

const fixture = new IntegrationFixture();
const BASE = "http://localhost:3000";

afterEach(async () => {
  authState.actor = null;
  await fixture.cleanup();
});

afterAll(async () => {
  await disconnectPrisma();
});

function apiRequest(
  pathname: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    headers?: Record<string, string>;
    rawBody?: string;
  } = {},
): Request {
  const method = options.method ?? "GET";
  return new Request(new URL(pathname, BASE), {
    method,
    headers: {
      origin: BASE,
      accept: "application/json",
      ...(method === "GET" ? {} : { "content-type": "application/json" }),
      ...options.headers,
    },
    ...(method === "GET"
      ? {}
      : { body: options.rawBody ?? JSON.stringify(options.body ?? {}) }),
  });
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function makeWorkspace(owner: TestIdentity) {
  const slug = uniqueSlug("api");
  const workspace = await createWorkspace(owner.actor, {
    name: "API 测试工作区",
    slug,
    description: undefined,
  });
  fixture.trackWorkspace(workspace.id);
  return workspace;
}

async function addMember(
  owner: TestIdentity,
  workspaceSlug: string,
  target: TestIdentity,
  role: "admin" | "member",
) {
  const mailer = new MemoryEmailProvider();
  const invitation = await createWorkspaceInvitation(
    owner.actor,
    workspaceSlug,
    { email: target.email, role },
    { emailProvider: mailer, appUrl: BASE },
  );
  const token = extractInvitationToken(mailer.messages.at(-1)?.text ?? "");
  await acceptWorkspaceInvitation(target.actor, token);
  return invitation;
}

describe("M1 workspace HTTP API", () => {
  it("returns unified request-id errors and enforces CSRF and validation", async () => {
    const alice = await fixture.identity("alice-api");
    const prisma = getPrismaClient();

    authState.actor = null;
    const unauthenticated = await createWorkspaceRoute(
      apiRequest("/api/v1/workspaces", {
        method: "POST",
        body: { name: "Alice 团队", slug: uniqueSlug("alice") },
        headers: { "x-request-id": "api-auth-12345" },
      }),
    );
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("x-request-id")).toBe("api-auth-12345");
    expect(unauthenticated.headers.get("cache-control")).toBe("no-store");
    await expect(json(unauthenticated)).resolves.toEqual({
      error: {
        code: "AUTHENTICATION_REQUIRED",
        message: "请先登录后再继续。",
        requestId: "api-auth-12345",
      },
    });

    authState.actor = alice.actor;
    const invalid = await createWorkspaceRoute(
      apiRequest("/api/v1/workspaces", {
        method: "POST",
        body: { name: "A", slug: "Bad Slug" },
        headers: { "x-request-id": "api-validation-1" },
      }),
    );
    expect(invalid.status).toBe(400);
    const invalidBody = await json<{
      error: {
        code: string;
        requestId: string;
        details: { fields: Record<string, string[]> };
      };
    }>(invalid);
    expect(invalidBody.error.code).toBe("VALIDATION_ERROR");
    expect(invalidBody.error.requestId).toBe("api-validation-1");
    expect(invalidBody.error.details.fields.name).toBeTruthy();
    expect(invalidBody.error.details.fields.slug).toBeTruthy();

    const validBody = {
      name: "合法工作区",
      slug: uniqueSlug("api"),
      description: "仅用于 API 检查",
    };
    const noOrigin = await createWorkspaceRoute(
      new Request(`${BASE}/api/v1/workspaces`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(validBody),
      }),
    );
    expect(noOrigin.status).toBe(403);
    expect((await json<{ error: { code: string } }>(noOrigin)).error.code).toBe(
      "CSRF_ORIGIN_REJECTED",
    );

    const wrongOrigin = await createWorkspaceRoute(
      apiRequest("/api/v1/workspaces", {
        method: "POST",
        body: validBody,
        headers: { origin: "https://evil.example" },
      }),
    );
    expect(wrongOrigin.status).toBe(403);

    const plainText = await createWorkspaceRoute(
      new Request(`${BASE}/api/v1/workspaces`, {
        method: "POST",
        headers: { origin: BASE, "content-type": "text/plain" },
        body: JSON.stringify(validBody),
      }),
    );
    expect(plainText.status).toBe(415);
    expect(
      (await json<{ error: { code: string } }>(plainText)).error.code,
    ).toBe("UNSUPPORTED_MEDIA_TYPE");

    const created = await createWorkspaceRoute(
      apiRequest("/api/v1/workspaces", {
        method: "POST",
        body: validBody,
        headers: { "x-request-id": "api-create-12345" },
      }),
    );
    expect(created.status).toBe(201);
    expect(created.headers.get("x-request-id")).toBe("api-create-12345");
    const createdBody = await json<{
      workspace: {
        id: string;
        slug: string;
        role: string;
        memberCount: number;
      };
    }>(created);
    fixture.trackWorkspace(createdBody.workspace.id);
    expect(createdBody.workspace).toMatchObject({
      slug: validBody.slug,
      role: "owner",
      memberCount: 1,
    });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        workspaceId: createdBody.workspace.id,
        action: "workspace.created",
      },
    });
    expect(audit.requestId).toBe("api-create-12345");

    const listed = await listWorkspacesRoute(apiRequest("/api/v1/workspaces"));
    expect(listed.status).toBe(200);
    const listedBody = await json<{ items: Array<{ id: string }> }>(listed);
    expect(listedBody.items.map((workspace) => workspace.id)).toContain(
      createdBody.workspace.id,
    );
    expect(
      await prisma.workspace.count({
        where: { ownerUserId: alice.actor.id },
      }),
    ).toBe(1);
  });

  it("maps cross-tenant reads and role failures to safe HTTP errors", async () => {
    const prisma = getPrismaClient();
    const owner = await fixture.identity("owner-api");
    const outsider = await fixture.identity("outsider-api");
    const admin = await fixture.identity("admin-api");
    const member = await fixture.identity("member-api");
    const workspace = await makeWorkspace(owner);
    await addMember(owner, workspace.slug, admin, "admin");
    await addMember(owner, workspace.slug, member, "member");

    authState.actor = owner.actor;
    const overview = await getOverviewRoute(
      apiRequest(`/api/v1/workspaces/${workspace.slug}/overview`),
      { params: Promise.resolve({ slug: workspace.slug }) },
    );
    expect(overview.status).toBe(200);
    expect(
      await json<{ role: string; memberCount: number }>(overview),
    ).toMatchObject({ role: "owner", memberCount: 3 });

    authState.actor = outsider.actor;
    const missingSlug = uniqueSlug("absent");
    const cross = await getOverviewRoute(
      apiRequest(`/api/v1/workspaces/${workspace.slug}/overview`),
      { params: Promise.resolve({ slug: workspace.slug }) },
    );
    const missing = await getOverviewRoute(
      apiRequest(`/api/v1/workspaces/${missingSlug}/overview`),
      { params: Promise.resolve({ slug: missingSlug }) },
    );
    const crossBody = await json<{
      error: { code: string; message: string };
    }>(cross);
    const missingBody = await json<{
      error: { code: string; message: string };
    }>(missing);
    expect(cross.status).toBe(404);
    expect(missing.status).toBe(404);
    expect({
      code: crossBody.error.code,
      message: crossBody.error.message,
    }).toEqual({
      code: missingBody.error.code,
      message: missingBody.error.message,
    });
    expect(JSON.stringify(crossBody)).not.toContain(workspace.name);

    authState.actor = member.actor;
    const memberPatch = await patchMemberRoute(
      apiRequest(
        `/api/v1/workspaces/${workspace.slug}/members/${admin.actor.id}`,
        { method: "PATCH", body: { role: "member" } },
      ),
      {
        params: Promise.resolve({
          slug: workspace.slug,
          userId: admin.actor.id,
        }),
      },
    );
    expect(memberPatch.status).toBe(403);
    expect(
      (await json<{ error: { code: string } }>(memberPatch)).error.code,
    ).toBe("WORKSPACE_ACTION_FORBIDDEN");

    authState.actor = owner.actor;
    const lastOwner = await patchMemberRoute(
      apiRequest(
        `/api/v1/workspaces/${workspace.slug}/members/${owner.actor.id}`,
        { method: "PATCH", body: { role: "admin" } },
      ),
      {
        params: Promise.resolve({
          slug: workspace.slug,
          userId: owner.actor.id,
        }),
      },
    );
    expect(lastOwner.status).toBe(409);
    expect(
      (await json<{ error: { code: string } }>(lastOwner)).error.code,
    ).toBe("LAST_OWNER_PROTECTED");
    expect(
      (
        await prisma.workspaceMembership.findUniqueOrThrow({
          where: {
            workspaceId_userId: {
              workspaceId: workspace.id,
              userId: owner.actor.id,
            },
          },
          select: { role: true },
        })
      ).role,
    ).toBe("owner");
  });

  it("accepts a real captured email invitation over HTTP and redacts tokens from error logs", async () => {
    const prisma = getPrismaClient();
    const owner = await fixture.identity("owner-mail");
    const invitee = await fixture.identity("invitee-mail");
    const workspace = await makeWorkspace(owner);

    authState.actor = owner.actor;
    const created = await createInvitationRoute(
      apiRequest(`/api/v1/workspaces/${workspace.slug}/invitations`, {
        method: "POST",
        body: { email: invitee.email.toUpperCase(), role: "member" },
        headers: { "x-request-id": "api-invite-12345" },
      }),
      { params: Promise.resolve({ slug: workspace.slug }) },
    );
    expect(created.status).toBe(201);
    const createdBody = await json<{
      invitation: { id: string; invitedEmail: string; delivery: string };
    }>(created);
    expect(createdBody.invitation.invitedEmail).toBe(invitee.email);
    expect(createdBody.invitation.delivery).toBe("sent");
    expect(createdBody).not.toHaveProperty("token");

    const captureDirectory = path.resolve(
      getServerEnv().EMAIL_CAPTURE_DIR ??
        path.join(process.cwd(), ".tmp", "mail"),
    );
    const files = (await readdir(captureDirectory)).filter((file) =>
      file.endsWith(".json"),
    );
    let rawToken: string | null = null;
    for (const file of files) {
      const record = JSON.parse(
        await readFile(path.join(captureDirectory, file), "utf8"),
      ) as {
        kind?: string;
        to?: string;
        text?: string;
        metadata?: { invitationId?: string };
      };
      if (
        record.kind === "workspace_invitation" &&
        record.metadata?.invitationId === createdBody.invitation.id
      ) {
        rawToken = extractInvitationToken(record.text ?? "");
        expect(record.to).toBe(invitee.email);
        break;
      }
    }
    expect(rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    if (!rawToken) {
      throw new Error("Captured invitation token was not found.");
    }

    const inviteAudit = await prisma.auditLog.findFirstOrThrow({
      where: {
        workspaceId: workspace.id,
        action: "invitation.created",
      },
    });
    expect(inviteAudit.requestId).toBe("api-invite-12345");

    authState.actor = invitee.actor;
    const acceptUrl = `/api/v1/workspace-invitations/${rawToken}/accept`;
    const accepted = await acceptInvitationRoute(
      apiRequest(acceptUrl, { method: "POST", body: {} }),
      { params: Promise.resolve({ token: rawToken }) },
    );
    expect(accepted.status).toBe(200);
    expect(
      (await json<{ accepted: { role: string } }>(accepted)).accepted,
    ).toMatchObject({
      workspaceSlug: workspace.slug,
      role: "member",
    });

    const stderr = vi
      .spyOn(process.stderr, "write")
      .mockImplementation(() => true);
    try {
      const reused = await acceptInvitationRoute(
        apiRequest(acceptUrl, { method: "POST", body: {} }),
        { params: Promise.resolve({ token: rawToken }) },
      );
      expect(reused.status).toBe(409);
      expect((await json<{ error: { code: string } }>(reused)).error.code).toBe(
        "INVITATION_NOT_PENDING",
      );
      const logs = stderr.mock.calls.map((call) => String(call[0])).join("");
      expect(logs).toContain("/api/v1/workspace-invitations/[REDACTED]/accept");
      expect(logs).not.toContain(rawToken);
      expect(logs).not.toContain(invitee.email);
    } finally {
      stderr.mockRestore();
    }

    expect(
      await getWorkspaceOverview(invitee.actor, workspace.slug),
    ).toMatchObject({ role: "member", memberCount: 2 });
  });
});
