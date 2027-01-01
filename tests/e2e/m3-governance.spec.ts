import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type Page } from "@playwright/test";

import { disconnectPrisma, getPrismaClient } from "../../lib/db/prisma";
import {
  capturedEmailIds,
  extractMagicLink,
  waitForCapturedEmail,
} from "../support/e2e-mail";

// 2026-12-31 M3: end-to-end coverage for the governance panel
// (controlled transitions, restore, five-dimension assessment) and the
// platform moderator queue/detail (public-only scope).

test.describe.configure({ mode: "serial" });

const runId = randomUUID().replaceAll("-", "").slice(0, 8);
const emailSuffix = `-${runId}@example.test`;
const authorEmail = `author${emailSuffix}`;
const moderatorEmail = `moderator${emailSuffix}`;

test.afterAll(async () => {
  const prisma = getPrismaClient();
  const appUsers = await prisma.appUser.findMany({
    where: { email: { endsWith: emailSuffix } },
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
    const wishes = await prisma.wish.findMany({
      where: {
        OR: [
          { ownerUserId: { in: appUserIds } },
          ...(workspaceIds.length > 0
            ? [{ workspaceId: { in: workspaceIds } }]
            : []),
        ],
      },
      select: { id: true },
    });
    const wishIds = wishes.map((wish) => wish.id);

    await prisma.opportunityAssessment.deleteMany({
      where: {
        OR: [{ wishId: { in: wishIds } }, { assessedBy: { in: appUserIds } }],
      },
    });
    await prisma.evidence.deleteMany({
      where: {
        OR: [
          { wishId: { in: wishIds } },
          {
            OR: [
              { actorUserId: { in: appUserIds } },
              { verifiedBy: { in: appUserIds } },
            ],
          },
        ],
      },
    });
    await prisma.wishStatusHistory.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: appUserIds } },
          ...(wishIds.length > 0 ? [{ wishId: { in: wishIds } }] : []),
        ],
      },
    });
    await prisma.idempotencyKey.deleteMany({
      where: { actorUserId: { in: appUserIds } },
    });
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: appUserIds } },
          ...(workspaceIds.length > 0
            ? [{ workspaceId: { in: workspaceIds } }]
            : []),
        ],
      },
    });
    if (wishIds.length > 0) {
      await prisma.wish.deleteMany({ where: { id: { in: wishIds } } });
    }
    if (workspaceIds.length > 0) {
      await prisma.workspace.deleteMany({
        where: { id: { in: workspaceIds } },
      });
    }
    await prisma.appUser.deleteMany({ where: { id: { in: appUserIds } } });
    await prisma.user.deleteMany({
      where: { email: { endsWith: emailSuffix } },
    });
  }
  await disconnectPrisma();
});

function baseUrl(): string {
  return (
    test.info().project.use.baseURL ??
    `http://localhost:${process.env.E2E_PORT ?? "3000"}`
  );
}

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

async function signInUser(
  browser: Browser,
  email: string,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL: baseUrl() });
  const page = await context.newPage();
  await page.goto("/sign-in");
  const magicLink = await requestMagicLink(page, email);
  await page.goto(magicLink);
  await expect(page).toHaveURL((url) => url.pathname === "/workspaces");
  return {
    page,
    close: async () => {
      await context.close();
    },
  };
}

interface ApiResult {
  status: number;
  text: string;
  json: Record<string, unknown> | null;
}

async function apiCall(
  page: Page,
  path: string,
  options?: { method?: string; body?: unknown },
): Promise<ApiResult> {
  return page.evaluate(
    async ({ path: url, method, body }) => {
      const headers: Record<string, string> = { Accept: "application/json" };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const response = await fetch(url, {
        method: method ?? "GET",
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      let json: Record<string, unknown> | null = null;
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        json = null;
      }
      return { status: response.status, text, json };
    },
    { path, method: options?.method ?? "GET", body: options?.body },
  );
}

test("author advances a wish through the governance panel and records an assessment", async ({
  browser,
}) => {
  const author = await signInUser(browser, authorEmail);
  const page = author.page;

  const created = await apiCall(page, "/api/v1/wishes", {
    method: "POST",
    body: {
      title: `核对供应商发票差异流程 ${runId}`,
      problemStatement:
        "财务团队每周需要花四个小时逐张核对供应商 PDF 发票金额与税率，人工比对极易漏行出错。",
      targetUser: "中小型贸易公司的财务专员",
      usageScenario: "每周收到供应商邮件发票后，对照采购订单和入库单核对金额",
      occurrenceFrequency: "weekly",
      currentSolution: "目前靠人工复制到 Excel 表格后逐行肉眼比对",
      expectedOutcome: "自动比对并标出差异行，将核对时间缩短到半小时以内",
      categoryKey: "automation",
      visibility: "private",
    },
  });
  expect(created.status).toBe(201);
  const wish = created.json?.wish as { id: string; slug: string };

  await page.goto(`/wishes/edit/${wish.id}`);
  await expect(page.getByTestId("wish-governance-panel")).toBeVisible();
  await expect(page.getByTestId("transition-to-triage")).toBeVisible();

  // submitted -> triage -> validating -> validated
  await page.getByTestId("transition-to-triage").click();
  await expect(page.getByTestId("transition-to-validating")).toBeVisible();
  await expect(page.getByText("状态已更新为「分诊中」。")).toBeVisible();

  await page.getByTestId("transition-to-validating").click();
  await expect(page.getByTestId("transition-to-validated")).toBeVisible();

  await page.getByTestId("transition-to-validated").click();
  await expect(page.getByTestId("transition-to-archived")).toBeVisible();
  // M4 targets are never offered in M3.
  await expect(page.getByTestId("transition-to-build_ready")).toHaveCount(0);

  // Archiving requires a reason; restore requires one too.
  await page.getByTestId("transition-to-archived").click();
  await expect(
    page.getByText("转为「已归档」必须填写原因说明。"),
  ).toBeVisible();
  await page.locator("#governance-reason").fill("重复需求，先归档保留记录");
  await page.getByTestId("transition-to-archived").click();
  await expect(page.getByTestId("transition-to-triage")).toBeVisible();

  await page.locator("#governance-reason").fill("误归档，恢复继续验证");
  await page.getByTestId("transition-to-triage").click();
  await expect(page.getByTestId("transition-to-validating")).toBeVisible();

  // Five-dimension assessment: no evidence refs => rationale must say 证据不足.
  await page.getByTestId("assessment-toggle").click();
  await expect(page.getByTestId("assessment-form")).toBeVisible();
  const dimensions = [
    "problemStrength",
    "evidenceQuality",
    "solutionGap",
    "mvpFeasibility",
    "sustainability",
  ] as const;
  for (const dimension of dimensions) {
    await page
      .locator(`#assess-${dimension}-rationale`)
      .fill("证据不足：当前仅有需求提出者自述，待补充独立证据。");
  }
  await page.locator("#assess-problemStrength-rating").selectOption("high");
  await page
    .locator("#assess-overall")
    .fill("问题场景具体，但证据仍不足，建议继续收集独立证据后再推进。");
  await page.getByTestId("assessment-submit").click();
  await expect(page.getByTestId("assessment-item")).toHaveCount(1);
  await expect(page.getByTestId("assessment-item")).toContainText("v1");

  await author.close();
});

test("moderator queue is restricted and only exposes public wishes", async ({
  browser,
}) => {
  const author = await signInUser(browser, authorEmail);
  const authorPage = author.page;
  const list = await apiCall(authorPage, "/api/v1/wishes?limit=50");
  expect(list.status).toBe(200);
  const items = (list.json?.items ?? []) as Array<{ id: string }>;
  const wish = items[0];
  if (!wish) {
    throw new Error("expected the author to have at least one wish");
  }
  const wishId = wish.id;

  // Make the wish public so it enters the moderation queue.
  const visibility = await apiCall(
    authorPage,
    `/api/v1/wishes/${wishId}/visibility`,
    {
      method: "POST",
      body: { visibility: "public", confirmPublicConsent: true },
    },
  );
  expect(visibility.status).toBe(200);

  const moderator = await signInUser(browser, moderatorEmail);
  const modPage = moderator.page;

  await modPage.goto("/moderation");
  await expect(
    modPage.getByRole("heading", { name: "仅平台审核员可访问" }),
  ).toBeVisible();
  await expect(modPage.getByTestId("moderation-item")).toHaveCount(0);

  const prisma = getPrismaClient();
  await prisma.appUser.update({
    where: { email: moderatorEmail },
    data: { isPlatformModerator: true },
  });

  await modPage.goto(`/moderation?q=${runId}`);
  await expect(modPage.getByTestId("moderation-item")).toHaveCount(1);
  await expect(modPage.getByTestId("moderation-total")).toHaveText("1");

  await modPage.getByRole("link", { name: "审核与推进 →" }).first().click();
  await expect(modPage).toHaveURL(
    (url) => url.pathname === `/moderation/wishes/${wishId}`,
  );
  await expect(modPage.getByTestId("wish-governance-panel")).toBeVisible();
  await expect(modPage.getByRole("heading", { level: 1 })).toContainText(runId);
  // Public-only scope: the author's email never appears on moderation pages.
  await expect(modPage.getByText(authorEmail)).toHaveCount(0);

  // Moderator transitions always require a reason.
  await modPage.getByTestId("transition-to-validating").click();
  await expect(
    modPage.getByText("转为「验证中」必须填写原因说明。"),
  ).toBeVisible();
  await modPage
    .locator("#governance-reason")
    .fill("公开需求分诊材料齐全，进入验证");
  await modPage.getByTestId("transition-to-validating").click();
  await expect(modPage.getByTestId("transition-to-validated")).toBeVisible();

  await moderator.close();
  await author.close();
});
