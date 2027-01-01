import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { disconnectPrisma, getPrismaClient } from "../../lib/db/prisma";
import {
  capturedEmailIds,
  extractInvitationLink,
  extractMagicLink,
  waitForCapturedEmail,
} from "../support/e2e-mail";

test.describe.configure({ mode: "serial" });

const runId = randomUUID().replaceAll("-", "").slice(0, 8);

test.afterAll(async () => {
  const prisma = getPrismaClient();
  const suffix = `-${runId}@example.test`;
  const appUsers = await prisma.appUser.findMany({
    where: { email: { endsWith: suffix } },
    select: { id: true },
  });
  const appUserIds = appUsers.map((user) => user.id);
  for (const appUserId of appUserIds) {
    await prisma.$executeRaw`
      DELETE FROM "rate_limit_counters"
      WHERE "bucket_key" LIKE ${`%${appUserId}%`}
    `;
  }
  if (appUserIds.length > 0) {
    const workspaces = await prisma.workspace.findMany({
      where: {
        OR: [
          { ownerUserId: { in: appUserIds } },
          { memberships: { some: { userId: { in: appUserIds } } } },
        ],
      },
      select: { id: true },
    });
    const workspaceIds = workspaces.map((workspace) => workspace.id);
    if (workspaceIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { workspaceId: { in: workspaceIds } },
      });
      await prisma.workspace.deleteMany({
        where: { id: { in: workspaceIds } },
      });
    }
    await prisma.auditLog.deleteMany({
      where: { actorUserId: { in: appUserIds } },
    });
    await prisma.appUser.deleteMany({ where: { id: { in: appUserIds } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: suffix } } });
  }
  await disconnectPrisma();
});

async function requestMagicLink(page: Page, email: string): Promise<string> {
  const before = await capturedEmailIds();
  await page.getByLabel("邮箱地址").fill(email);
  await page.getByRole("button", { name: "发送登录链接" }).click();
  await expect(page).toHaveURL(/\/sign-in\/check-email(?:\?.*)?$/);
  const message = await waitForCapturedEmail({
    kind: "auth_magic_link",
    to: email,
    exclude: before,
  });
  return extractMagicLink(message);
}

async function createWorkspaceThroughUi(
  page: Page,
  name: string,
  slug: string,
): Promise<void> {
  await page.getByLabel("工作区名称").fill(name);
  await page.getByLabel("工作区标识").fill(slug);
  await page.getByLabel("简介").fill("用于 M1 端到端验证的真实工作区");
  await page.getByRole("button", { name: "创建工作区" }).click();
  await expect(page).toHaveURL((url) => url.pathname === `/workspaces/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("real magic-link auth, workspace isolation, invitation acceptance, and role boundaries", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const baseURL = test.info().project.use.baseURL ?? "http://127.0.0.1:3000";
  const ownerEmail = `owner-${runId}@example.test`;
  const memberEmail = `member-${runId}@example.test`;
  const otherOwnerEmail = `other-${runId}@example.test`;
  const memberName = memberEmail.split("@")[0] ?? memberEmail;
  const teamName = `验证小组 ${runId}`;
  const teamSlug = `team-a-${runId}`;
  const otherTeamName = `隔离小组 ${runId}`;
  const otherTeamSlug = `team-b-${runId}`;

  const ownerContext = await browser.newContext({ baseURL });
  const ownerPage = await ownerContext.newPage();

  // Anonymous private-page and API access fail closed.
  await ownerPage.goto("/workspaces");
  await expect(ownerPage).toHaveURL(
    (url) =>
      url.pathname === "/sign-in" &&
      url.searchParams.get("callbackUrl") === "/workspaces",
  );
  await expect(
    ownerPage.getByRole("heading", { name: /用邮箱登录/ }),
  ).toBeVisible();

  // Sign in with a real one-time email link captured by the local provider.
  const ownerMagicLink = await requestMagicLink(ownerPage, ownerEmail);
  await ownerPage.goto(ownerMagicLink);
  await expect(ownerPage).toHaveURL((url) => url.pathname === "/workspaces");
  await expect(
    ownerPage.getByRole("heading", { name: "我的工作区", exact: true }),
  ).toBeVisible();

  await createWorkspaceThroughUi(ownerPage, teamName, teamSlug);
  await expect(
    ownerPage.getByRole("navigation", { name: "工作区导航" }),
  ).toBeVisible();
  await expect(
    ownerPage.getByText("Owner", { exact: true }).first(),
  ).toBeVisible();

  const anonymousContext = await browser.newContext({ baseURL });
  const anonymousPage = await anonymousContext.newPage();
  await anonymousPage.goto(`/workspaces/${teamSlug}`);
  await expect(anonymousPage).toHaveURL(
    (url) =>
      url.pathname === "/sign-in" &&
      url.searchParams.get("callbackUrl") === `/workspaces/${teamSlug}`,
  );
  const anonymousApi = await anonymousPage.evaluate(async (url) => {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
    });
    return {
      status: response.status,
      headerRequestId: response.headers.get("x-request-id"),
      body: (await response.json()) as {
        error?: { code?: string; requestId?: string };
      },
    };
  }, `/api/v1/workspaces/${teamSlug}/overview`);
  expect(anonymousApi.status).toBe(401);
  expect(anonymousApi.body.error?.code).toBe("AUTHENTICATION_REQUIRED");
  expect(anonymousApi.body.error?.requestId).toBeTruthy();
  expect(anonymousApi.body.error?.requestId).toBe(anonymousApi.headerRequestId);
  expect(JSON.stringify(anonymousApi.body)).not.toContain(teamName);
  await anonymousContext.close();

  // Owner opens the workspace Members page and sends a real invitation.
  await ownerPage.getByRole("link", { name: "成员", exact: true }).click();
  await expect(ownerPage).toHaveURL(
    (url) => url.pathname === `/workspaces/${teamSlug}/members`,
  );
  await expect(
    ownerPage.getByRole("heading", { name: "成员与角色" }),
  ).toBeVisible();
  const beforeInvite = await capturedEmailIds();
  await ownerPage.getByLabel("邮箱地址").fill(memberEmail);
  await ownerPage.getByLabel("初始角色").selectOption("member");
  await ownerPage.getByRole("button", { name: "发送邀请" }).click();
  await expect(
    ownerPage.getByText(`已向 ${memberEmail} 发送 Member 邀请。`),
  ).toBeVisible();
  await expect(
    ownerPage.getByRole("heading", { name: "待处理邀请" }),
  ).toBeVisible();
  await expect(ownerPage.getByText(memberEmail, { exact: true })).toBeVisible();

  const invitationMessage = await waitForCapturedEmail({
    kind: "workspace_invitation",
    to: memberEmail,
    exclude: beforeInvite,
  });
  const invitationLink = extractInvitationLink(invitationMessage);
  const invitationPath = new URL(invitationLink).pathname;

  // The invitee first logs in with their matching email from the invitation link.
  const memberContext = await browser.newContext({ baseURL });
  const memberPage = await memberContext.newPage();
  await memberPage.goto(invitationLink);
  await expect(
    memberPage.getByRole("heading", { name: "先登录，再接受邀请" }),
  ).toBeVisible();
  await memberPage.getByRole("link", { name: "使用邀请邮箱登录" }).click();
  await expect(memberPage).toHaveURL(
    (url) =>
      url.pathname === "/sign-in" &&
      url.searchParams.get("callbackUrl") === invitationPath,
  );
  const memberMagicLink = await requestMagicLink(memberPage, memberEmail);
  await memberPage.goto(memberMagicLink);
  await expect(memberPage).toHaveURL((url) => url.pathname === invitationPath);
  await expect(
    memberPage.getByRole("heading", {
      name: `加入「${teamName}」`,
    }),
  ).toBeVisible();
  await memberPage
    .getByRole("button", { name: "接受邀请并进入工作区" })
    .click();
  await expect(memberPage).toHaveURL(
    (url) => url.pathname === `/workspaces/${teamSlug}`,
  );
  await expect(
    memberPage.getByRole("heading", { level: 1, name: teamName }),
  ).toBeVisible();

  // The one-time invitation token cannot be accepted again.
  await memberPage.goto(invitationLink);
  await expect(
    memberPage.getByRole("heading", { name: "这份邀请已经处理过" }),
  ).toBeVisible();

  await memberPage.goto(`/workspaces/${teamSlug}/members`);
  const readOnlyNotice = memberPage.getByText(/当前是 Member 只读视图/);
  await expect(readOnlyNotice).toBeVisible();
  await expect(readOnlyNotice).toContainText(
    "不能邀请、调整角色、移除成员或转移所有权",
  );
  await expect(
    memberPage.getByRole("button", { name: "发送邀请" }),
  ).toHaveCount(0);
  await expect(
    memberPage.getByRole("button", { name: /转移所有权/ }),
  ).toHaveCount(0);

  // A different Owner creates a separate workspace for cross-tenant checks.
  const otherContext = await browser.newContext({ baseURL });
  const otherPage = await otherContext.newPage();
  await otherPage.goto("/sign-in");
  const otherMagicLink = await requestMagicLink(otherPage, otherOwnerEmail);
  await otherPage.goto(otherMagicLink);
  await expect(otherPage).toHaveURL((url) => url.pathname === "/workspaces");
  await createWorkspaceThroughUi(otherPage, otherTeamName, otherTeamSlug);

  const crossWorkspaceResponse = await memberPage.goto(
    `/workspaces/${otherTeamSlug}`,
  );
  expect(crossWorkspaceResponse?.status()).toBe(404);
  await expect(
    memberPage.getByRole("heading", { name: "没有找到这个页面" }),
  ).toBeVisible();
  await expect(memberPage.locator("body")).not.toContainText(otherTeamName);
  await expect(memberPage.locator("body")).not.toContainText(otherOwnerEmail);

  // Owner promotes the Member to Admin through the real UI.
  await ownerPage.goto(`/workspaces/${teamSlug}/members`);
  const ownerPageMemberRow = ownerPage
    .locator("li")
    .filter({ hasText: memberEmail })
    .first();
  await expect(ownerPageMemberRow).toBeVisible();
  await ownerPageMemberRow.locator("select").selectOption("admin");
  await ownerPageMemberRow.getByRole("button", { name: "更新角色" }).click();
  await expect(
    ownerPage.getByText(`已将 ${memberName} 调整为 Admin。`),
  ).toBeVisible();
  await expect(
    ownerPageMemberRow.locator("span").filter({ hasText: /^Admin$/ }),
  ).toBeVisible();

  // The promoted Admin can invite only Members, cannot manage the Owner, and
  // never sees an ownership-transfer control.
  await memberPage.goto(`/workspaces/${teamSlug}/members`);
  await expect(
    memberPage.getByRole("heading", { name: "邀请成员" }),
  ).toBeVisible();
  await expect(memberPage.getByLabel("初始角色")).toBeDisabled();
  await expect(memberPage.getByLabel("初始角色").locator("option")).toHaveCount(
    1,
  );
  const ownerRowOnMemberPage = memberPage
    .locator("li")
    .filter({ hasText: ownerEmail })
    .first();
  await expect(ownerRowOnMemberPage).toBeVisible();
  await expect(
    ownerRowOnMemberPage.getByRole("button", { name: /移除/ }),
  ).toHaveCount(0);
  await expect(
    ownerRowOnMemberPage.getByText("所有权只能通过显式转移变更"),
  ).toBeVisible();
  await expect(
    memberPage.getByRole("button", { name: /转移所有权/ }),
  ).toHaveCount(0);

  // The last Owner cannot be demoted even by calling the real API from the
  // browser with valid session, origin, and JSON content type.
  const lastOwnerAttempt = await ownerPage.evaluate(async (membersUrl) => {
    const membersResponse = await fetch(membersUrl, {
      headers: { Accept: "application/json" },
    });
    const data = (await membersResponse.json()) as {
      members: Array<{ userId: string; role: string }>;
    };
    const owner = data.members.find((member) => member.role === "owner");
    if (!owner) {
      return { status: 0, body: null };
    }
    const response = await fetch(`${membersUrl}/${owner.userId}`, {
      method: "PATCH",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ role: "admin" }),
    });
    return {
      status: response.status,
      body: (await response.json()) as {
        error?: { code?: string; requestId?: string; message?: string };
      },
    };
  }, `/api/v1/workspaces/${teamSlug}/members`);
  expect(lastOwnerAttempt.status).toBe(409);
  expect(lastOwnerAttempt.body?.error?.code).toBe("LAST_OWNER_PROTECTED");
  expect(lastOwnerAttempt.body?.error?.requestId).toBeTruthy();
  await expect(ownerPage.locator("body")).toContainText(teamName);

  await otherContext.close();
  await memberContext.close();
  await ownerContext.close();
});
