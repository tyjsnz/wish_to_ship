import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type Page } from "@playwright/test";

import { disconnectPrisma, getPrismaClient } from "../../lib/db/prisma";
import {
  capturedEmailIds,
  extractMagicLink,
  waitForCapturedEmail,
} from "../support/e2e-mail";

// 2026-12-31 M4: end-to-end coverage for the Brief lifecycle, public build opportunities,
// builder application (pending != claimed) and owner acceptance creating a BuildProject.

test.describe.configure({ mode: "serial" });

const runId = randomUUID().replaceAll("-", "").slice(0, 8);
const emailSuffix = `-${runId}@example.test`;
const ownerEmail = `m4owner${emailSuffix}`;
const builderEmail = `m4builder${emailSuffix}`;

test.afterAll(async () => {
  const prisma = getPrismaClient();
  const appUsers = await prisma.appUser.findMany({
    where: { email: { endsWith: emailSuffix } },
    select: { id: true },
  });
  const appUserIds = appUsers.map((user) => user.id);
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

    const testerAuthScope = {
      OR: [
        { testerUserId: { in: appUserIds } },
        { grantedBy: { in: appUserIds } },
        { revokedBy: { in: appUserIds } },
        ...(wishIds.length > 0 ? [{ wishId: { in: wishIds } }] : []),
      ],
    };
    await prisma.emailOutbox.deleteMany({
      where: { recipientUserId: { in: appUserIds } },
    });
    for (const appUserId of appUserIds) {
      await prisma.$executeRaw`
        DELETE FROM "rate_limit_counters"
        WHERE "bucket_key" LIKE ${`%${appUserId}%`}
      `;
    }
    await prisma.notification.deleteMany({
      where: { recipientUserId: { in: appUserIds } },
    });
    await prisma.adoptionFeedback.deleteMany({
      where: {
        OR: [
          { submittedBy: { in: appUserIds } },
          { authorization: testerAuthScope },
          ...(wishIds.length > 0 ? [{ wishId: { in: wishIds } }] : []),
        ],
      },
    });
    await prisma.buildUpdate.deleteMany({
      where: {
        OR: [
          { authorUserId: { in: appUserIds } },
          ...(wishIds.length > 0
            ? [{ project: { brief: { wishId: { in: wishIds } } } }]
            : []),
        ],
      },
    });
    await prisma.delivery.deleteMany({
      where: {
        OR: [
          { submittedBy: { in: appUserIds } },
          { reviewedBy: { in: appUserIds } },
          ...(wishIds.length > 0
            ? [{ project: { brief: { wishId: { in: wishIds } } } }]
            : []),
        ],
      },
    });
    await prisma.testerAuthorization.deleteMany({ where: testerAuthScope });
    await prisma.buildProjectStatusHistory.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: appUserIds } },
          ...(wishIds.length > 0
            ? [{ project: { brief: { wishId: { in: wishIds } } } }]
            : []),
        ],
      },
    });
    await prisma.buildProject.deleteMany({
      where: {
        OR: [
          { builderUserId: { in: appUserIds } },
          ...(wishIds.length > 0
            ? [{ brief: { wishId: { in: wishIds } } }]
            : []),
        ],
      },
    });
    await prisma.buildApplication.deleteMany({
      where: {
        OR: [
          { applicantUserId: { in: appUserIds } },
          { decisionBy: { in: appUserIds } },
          ...(wishIds.length > 0
            ? [{ brief: { wishId: { in: wishIds } } }]
            : []),
        ],
      },
    });
    await prisma.briefVersion.deleteMany({
      where: {
        OR: [
          { createdBy: { in: appUserIds } },
          ...(wishIds.length > 0
            ? [{ brief: { wishId: { in: wishIds } } }]
            : []),
        ],
      },
    });
    await prisma.brief.deleteMany({
      where: {
        OR: [
          { createdBy: { in: appUserIds } },
          { confirmedBy: { in: appUserIds } },
          ...(wishIds.length > 0 ? [{ wishId: { in: wishIds } }] : []),
        ],
      },
    });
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
          ...(wishIds.length > 0 ? [{ entityId: { in: wishIds } }] : []),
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

test("owner drafts, confirms and publishes a Brief; anonymous visitors only see it after build_ready; application stays pending until accepted", async ({
  browser,
}) => {
  const prisma = getPrismaClient();
  const owner = await signInUser(browser, ownerEmail);
  const page = owner.page;
  const token = `M4T${runId}`;
  const title = `订单差异自动核对 ${token}`;

  const created = await apiCall(page, "/api/v1/wishes", {
    method: "POST",
    body: {
      title,
      problemStatement:
        "运营团队每天从五个平台导出订单表手工核对差异，耗时且经常出错。",
      targetUser: "电商运营主管",
      usageScenario: "每天上午十点前汇总前一天各渠道订单并标记异常。",
      occurrenceFrequency: "daily",
      currentSolution: "目前没有解决办法，使用 Excel 手工比对",
      visibility: "public",
      confirmPublicConsent: true,
      categoryKey: "automation",
    },
  });
  expect(created.status).toBe(201);
  const wish = created.json?.wish as {
    id: string;
    slug: string;
    publicRef: string;
  };

  for (const toStatus of ["triage", "validating", "validated"]) {
    const res = await apiCall(page, `/api/v1/wishes/${wish.id}/transition`, {
      method: "POST",
      body: { toStatus },
    });
    expect(res.status, `transition to ${toStatus}`).toBe(200);
  }

  await page.goto(`/wishes/edit/${wish.id}`);
  await expect(page.getByTestId("wish-brief-panel")).toBeVisible();
  await expect(page.getByText("尚未创建")).toBeVisible();

  await page.locator("#brief-title").fill(title);
  await page
    .locator("#brief-problem")
    .fill("运营团队每天从五个平台导出订单表手工核对差异，耗时且经常出错。");
  await page.locator("#brief-target-users").fill("电商运营主管与运营专员");
  await page
    .locator("#brief-goals")
    .fill("自动汇总各渠道订单并标记金额或数量差异，将人工核对时间缩短一半。");
  await page
    .locator("#brief-mvp-scope")
    .fill("导入五个平台的订单导出表\n按订单号比对并高亮差异");
  await page
    .locator("#brief-non-goals")
    .fill("不做自动退款\n不直接写入财务系统");
  await page
    .locator("#brief-user-scenarios")
    .fill("运营专员每天上午上传各平台订单表并查看差异清单。");
  await page
    .locator("#brief-functional")
    .fill("支持上传 CSV 与 Excel\n差异结果可导出");
  await page
    .locator("#brief-ac-given-0")
    .fill("两个平台存在同一订单金额不一致");
  await page.locator("#brief-ac-when-0").fill("运营专员点击开始核对");
  await page.locator("#brief-ac-then-0").fill("差异订单被高亮并显示两边金额");
  await page
    .locator("#brief-risks")
    .fill("不同平台导出字段命名不一致导致匹配失败");

  await page.getByTestId("brief-save").click();
  await expect(page.getByText("Brief 草稿已保存")).toBeVisible();

  // Confirm current version (completeness enforced server-side).
  await expect(page.getByTestId("brief-confirm")).toBeEnabled();
  await page.getByTestId("brief-confirm").click();
  await expect(page.getByText("当前 Brief 版本已确认。")).toBeVisible();

  const briefRes = await apiCall(page, `/api/v1/wishes/${wish.id}/brief`);
  expect(briefRes.status).toBe(200);
  const brief = briefRes.json?.brief as { id: string };

  // Publish as public Brief.
  await expect(page.getByTestId("brief-publish")).toBeEnabled();
  await page.getByTestId("brief-publish").click();
  await expect(page.getByText("Brief 已发布并设为公开")).toBeVisible();

  // Anonymous visitor: published Brief alone is NOT a public opportunity until Wish is build_ready.
  const anonContext = await browser.newContext({ baseURL: baseUrl() });
  const anonPage = await anonContext.newPage();
  await anonPage.goto(`/build-opportunities?q=${encodeURIComponent(token)}`);
  await expect(anonPage.getByTestId("opportunities-total")).toHaveText("0");
  await expect(anonPage.getByTestId("opportunities-empty")).toBeVisible();
  const hiddenDetail = await anonPage.goto(`/build-opportunities/${brief.id}`);
  expect(hiddenDetail?.status()).toBe(404);

  // Builder signs in (creates app_user), then a verified public workflow_data evidence
  // unblocks the m4-v1 ReadinessPolicy.
  const builder = await signInUser(browser, builderEmail);
  const builderUser = await prisma.appUser.findUniqueOrThrow({
    where: { email: builderEmail },
  });
  await prisma.evidence.create({
    data: {
      wishId: wish.id,
      actorUserId: builderUser.id,
      evidenceType: "workflow_data",
      summary: "提供了真实订单核对流程截图与字段说明",
      payload: {},
      consentScope: "public",
      verificationStatus: "verified",
      verifiedBy: builderUser.id,
      verifiedAt: new Date(),
      sourceLabel: "运营团队访谈",
    },
  });

  const ready = await apiCall(page, `/api/v1/wishes/${wish.id}/transition`, {
    method: "POST",
    body: { toStatus: "build_ready" },
  });
  expect(ready.status).toBe(200);

  // Anonymous now sees the opportunity in list + detail (search by unique token).
  await anonPage.goto(`/build-opportunities?q=${encodeURIComponent(token)}`);
  await expect(anonPage.getByTestId("opportunities-total")).toHaveText("1");
  await expect(anonPage.getByTestId("opportunity-card")).toContainText(title);
  await anonPage.getByTestId("opportunity-card").click();
  await expect(anonPage).toHaveURL(
    new RegExp(`/build-opportunities/${brief.id}$`),
  );
  await expect(anonPage.getByTestId("brief-content")).toContainText(
    "两个平台存在同一订单金额不一致",
  );
  await expect(
    anonPage.getByRole("link", { name: "登录并提交申请" }),
  ).toBeVisible();

  // Owner viewing own opportunity gets no application form.
  await page.goto(`/build-opportunities/${brief.id}`);
  await expect(page.getByText("这是你发布的需求")).toBeVisible();

  // Builder applies: 201 pending, no project, Wish stays build_ready.
  await builder.page.goto(`/build-opportunities/${brief.id}`);
  await expect(builder.page.getByTestId("application-submit")).toBeVisible();
  await builder.page
    .locator("#application-proposal")
    .fill(
      "我计划两周内交付 MVP：先实现订单表导入与字段映射，再按订单号比对差异并导出结果，并附验收演示。",
    );
  await builder.page.locator("#application-duration").fill("2 周");
  await builder.page
    .locator("#application-portfolio")
    .fill("https://example.com/frank-work");
  await builder.page.getByTestId("application-submit").click();
  await expect(builder.page.getByTestId("existing-application")).toBeVisible();
  await expect(builder.page.getByTestId("my-application-status")).toHaveText(
    "待处理",
  );

  const wishAfterApply = await prisma.wish.findUniqueOrThrow({
    where: { id: wish.id },
  });
  expect(wishAfterApply.status).toBe("build_ready");
  expect(
    await prisma.buildProject.count({ where: { briefId: brief.id } }),
  ).toBe(0);

  await builder.page.goto("/builds");
  await expect(builder.page.getByTestId("my-applications-total")).toHaveText(
    "1",
  );
  await expect(builder.page.getByTestId("my-projects-total")).toHaveText("0");
  await expect(builder.page.getByTestId("my-projects-empty")).toBeVisible();

  // Owner reviews the application in the Brief panel and accepts it.
  await page.goto(`/wishes/edit/${wish.id}`);
  await expect(page.getByTestId("brief-applications")).toBeVisible();
  const appsRes = await apiCall(
    page,
    `/api/v1/briefs/${brief.id}/applications`,
  );
  expect(appsRes.status).toBe(200);
  const applications = appsRes.json?.items as Array<{ id: string }>;
  expect(applications).toHaveLength(1);
  const applicationId = applications[0]?.id ?? "";
  await expect(
    page.getByTestId(`application-item-${applicationId}`),
  ).toContainText(builderUser.displayName);

  await page.getByTestId(`accept-application-${applicationId}`).click();
  await expect(
    page.getByText("已接受承接申请并创建建造项目；需求进入「建造中」。"),
  ).toBeVisible();
  await expect(
    page.getByTestId(`application-item-${applicationId}`),
  ).toContainText("已接受");

  const project = await prisma.buildProject.findFirstOrThrow({
    where: { briefId: brief.id },
  });
  expect(project.status).toBe("in_progress");
  expect(project.builderUserId).toBe(builderUser.id);
  expect(
    await prisma.buildProjectStatusHistory.count({
      where: { buildProjectId: project.id },
    }),
  ).toBe(1);
  const wishAfterAccept = await prisma.wish.findUniqueOrThrow({
    where: { id: wish.id },
  });
  expect(wishAfterAccept.status).toBe("building");

  // Builder's /builds now shows the accepted application and the in-progress project.
  await builder.page.goto("/builds");
  await expect(builder.page.getByTestId("my-projects-total")).toHaveText("1");
  await expect(builder.page.getByTestId("my-project-item")).toContainText(
    title,
  );
  await expect(builder.page.getByTestId("my-application-item")).toContainText(
    "已接受",
  );

  await anonContext.close();
  await owner.close();
  await builder.close();
});
