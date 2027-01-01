import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type Page } from "@playwright/test";

import { disconnectPrisma, getPrismaClient } from "../../lib/db/prisma";
import {
  capturedEmailIds,
  extractMagicLink,
  waitForCapturedEmail,
} from "../support/e2e-mail";

// 2026-12-31 M5: end-to-end happy path — delivery submission (builder), review (manager),
// tester authorization, trial feedback, adopted, public shipped case and feedback-withdraw rollback.

test.describe.configure({ mode: "serial" });

const runId = randomUUID().replaceAll("-", "").slice(0, 8);
const emailSuffix = `-${runId}@example.test`;
const ownerEmail = `m5owner${emailSuffix}`;
const builderEmail = `m5builder${emailSuffix}`;
const testerEmail = `m5tester${emailSuffix}`;

test.afterAll(async () => {
  const prisma = getPrismaClient();
  const appUsers = await prisma.appUser.findMany({
    where: { email: { endsWith: emailSuffix } },
    select: { id: true },
  });
  const appUserIds = appUsers.map((user) => user.id);
  if (appUserIds.length > 0) {
    const wishes = await prisma.wish.findMany({
      where: { ownerUserId: { in: appUserIds } },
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
        OR: [
          ...(wishIds.length > 0 ? [{ wishId: { in: wishIds } }] : []),
          { assessedBy: { in: appUserIds } },
        ],
      },
    });
    await prisma.evidence.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: appUserIds } },
          { verifiedBy: { in: appUserIds } },
          ...(wishIds.length > 0 ? [{ wishId: { in: wishIds } }] : []),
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
        ],
      },
    });
    await prisma.wish.deleteMany({ where: { id: { in: wishIds } } });
    await prisma.appUser.deleteMany({ where: { id: { in: appUserIds } } });
  }
  await prisma.user.deleteMany({ where: { email: { endsWith: emailSuffix } } });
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

test("builder submits delivery, manager accepts, tester gives feedback, owner adopts, shipped case appears then rolls back on withdraw", async ({
  browser,
}) => {
  const prisma = getPrismaClient();
  const token = `M5T${runId}`;
  const title = `订单差异自动核对 ${token}`;

  const owner = await signInUser(browser, ownerEmail);
  const builder = await signInUser(browser, builderEmail);
  const tester = await signInUser(browser, testerEmail);

  // ---- Owner prepares a build_ready public opportunity via API ----
  const created = await apiCall(owner.page, "/api/v1/wishes", {
    method: "POST",
    body: {
      title,
      problemStatement:
        "运营团队每天需要从五个平台导出订单表手工核对差异，耗时且经常出错。",
      targetUser: "电商运营主管",
      usageScenario: "每天上午十点前汇总前一天各渠道订单并标记异常。",
      occurrenceFrequency: "daily",
      currentSolution: "目前没有解决办法，使用 Excel 手工比对",
      visibility: "public",
      confirmPublicConsent: true,
      categoryKey: "file_processing",
    },
  });
  expect(created.status, created.text).toBe(201);
  const wish = created.json?.wish as {
    id: string;
    slug: string;
    publicRef: string;
  };
  for (const toStatus of ["triage", "validating", "validated"]) {
    const res = await apiCall(
      owner.page,
      `/api/v1/wishes/${wish.id}/transition`,
      {
        method: "POST",
        body: { toStatus },
      },
    );
    expect(res.status, `transition ${toStatus}: ${res.text}`).toBe(200);
  }
  const briefPut = await apiCall(
    owner.page,
    `/api/v1/wishes/${wish.id}/brief`,
    {
      method: "PUT",
      body: {
        title: "订单差异自动核对工具",
        problemContext:
          "运营团队每天需要从五个平台导出订单表手工核对差异，耗时且经常出错。",
        targetUsers: "电商运营主管与运营专员",
        goals:
          "自动汇总各渠道订单并标记金额或数量差异，将人工核对时间缩短一半。",
        mvpScope: ["导入五个平台的订单导出表", "按订单号比对并高亮差异"],
        nonGoals: ["不做自动退款", "不直接写入财务系统"],
        userScenarios: [
          "运营专员每天上午上传各平台订单表并查看差异清单。",
          "主管复核差异后导出结果发给财务。",
        ],
        functionalRequirements: ["支持上传 CSV 与 Excel", "差异结果可导出"],
        acceptanceCriteria: [
          {
            given: "两个平台存在同一订单金额不一致",
            when: "运营专员点击开始核对",
            then: "差异订单被高亮并显示两边金额",
          },
        ],
        risks: ["不同平台导出字段命名不一致导致匹配失败"],
        referenceLinks: [
          { label: "示例订单表", url: "https://example.com/orders" },
        ],
        openQuestions: ["是否需要保存历史核对记录？"],
      },
    },
  );
  expect(briefPut.status, briefPut.text).toBe(200);
  const briefId = (briefPut.json?.brief as { id: string }).id;
  for (const action of ["confirm", "publish"]) {
    const res = await apiCall(
      owner.page,
      `/api/v1/wishes/${wish.id}/brief/${action}`,
      { method: "POST", body: {} },
    );
    expect(res.status, `brief ${action}: ${res.text}`).toBe(200);
  }

  const testerUser = await prisma.appUser.findUniqueOrThrow({
    where: { email: testerEmail },
    select: { id: true },
  });
  await prisma.evidence.createMany({
    data: [
      {
        wishId: wish.id,
        actorUserId: testerUser.id,
        evidenceType: "workflow_data",
        summary: "提供了真实订单核对流程截图与字段说明",
        payload: {},
        consentScope: "public",
        verificationStatus: "verified",
        verifiedBy: testerUser.id,
        verifiedAt: new Date(),
        sourceLabel: "运营团队访谈",
      },
      {
        wishId: wish.id,
        actorUserId: testerUser.id,
        evidenceType: "trial_opt_in",
        summary: "愿意在交付后参与试用并反馈",
        payload: {},
        consentScope: "public",
        verificationStatus: "unverified",
        sourceLabel: "候选测试者",
      },
    ],
  });
  const ready = await apiCall(
    owner.page,
    `/api/v1/wishes/${wish.id}/transition`,
    {
      method: "POST",
      body: { toStatus: "build_ready" },
    },
  );
  expect(ready.status, ready.text).toBe(200);

  // ---- Builder applies; owner accepts → project ----
  const applied = await apiCall(
    builder.page,
    `/api/v1/briefs/${briefId}/applications`,
    {
      method: "POST",
      body: {
        proposal:
          "我会用 Next.js 与 PostgreSQL 实现订单导入、字段映射与差异核对，并在一周内交付可试用版本。",
      },
    },
  );
  expect(applied.status, applied.text).toBe(201);
  const applicationId = (applied.json?.application as { id: string }).id;
  const accepted = await apiCall(
    owner.page,
    `/api/v1/briefs/${briefId}/applications/${applicationId}/decision`,
    { method: "POST", body: { decision: "accept" } },
  );
  expect(accepted.status, accepted.text).toBe(200);
  const projectId = (accepted.json?.project as { id: string }).id;

  // ---- Builder submits delivery through the project workbench UI ----
  await builder.page.goto(`/builds/${projectId}`);
  await expect(builder.page.getByTestId("delivery-form")).toBeVisible();
  await builder.page.locator("#delivery-demo").fill("https://example.com/demo");
  await builder.page
    .locator("#delivery-summary")
    .fill("已实现订单导入与差异核对核心流程，并附上逐项验收结果供测试者复核。");
  await builder.page
    .locator("#delivery-limitations")
    .fill("暂不支持批量导入历史数据");
  await builder.page
    .locator("#delivery-run")
    .fill("打开演示链接使用演示账号登录即可体验全部核心流程");
  await builder.page.getByRole("button", { name: "提交交付物" }).click();
  await expect(builder.page.getByTestId("delivery-item").first()).toBeVisible();
  await expect(builder.page.getByText("已交付待审核").first()).toBeVisible();

  const delivery = await prisma.delivery.findFirstOrThrow({
    where: { buildProjectId: projectId },
    orderBy: { createdAt: "desc" },
  });

  // ---- Owner reviews and accepts through UI ----
  await owner.page.goto(`/builds/${projectId}`);
  await expect(owner.page.getByTestId("delivery-review-form")).toBeVisible();
  await owner.page.getByRole("button", { name: "提交审核结论" }).click();
  await expect(owner.page.getByText("已验收").first()).toBeVisible();

  // ---- Owner authorizes the tester via wish edit tester panel ----
  await owner.page.goto(`/wishes/edit/${wish.id}`);
  const candidate = owner.page.getByTestId("tester-candidate").first();
  await expect(candidate).toBeVisible();
  await candidate.getByRole("button", { name: "授权为测试者" }).click();
  await expect(
    owner.page.getByText("已授权该用户为测试者").first(),
  ).toBeVisible();

  // ---- Tester submits feedback through /feedback/[deliveryId] ----
  await tester.page.goto(`/feedback/${delivery.id}`);
  await expect(tester.page.getByTestId("feedback-form")).toBeVisible();
  await tester.page.getByLabel(/我已完成试用/).check();
  await tester.page.getByLabel(/解决了我描述的核心问题/).check();
  await tester.page
    .locator("#feedback-text")
    .fill("完成了订单导入与差异核对试用，核对结果准确，愿意继续使用。");
  await tester.page.getByRole("button", { name: "提交试用反馈" }).click();
  await expect(tester.page.getByTestId("feedback-item").first()).toBeVisible();
  await expect(
    tester.page.getByText("正向：已试用且解决核心问题").first(),
  ).toBeVisible();

  // ---- Owner adopts the Wish (requires the valid positive feedback) ----
  const adopted = await apiCall(
    owner.page,
    `/api/v1/wishes/${wish.id}/transition`,
    {
      method: "POST",
      body: { toStatus: "adopted", reason: "已完成试用并有正向反馈" },
    },
  );
  expect(adopted.status, adopted.text).toBe(200);

  // ---- Public shipped pages ----
  const anon = await browser.newContext({ baseURL: baseUrl() });
  const anonPage = await anon.newPage();
  await anonPage.goto("/shipped");
  await expect(anonPage.getByText(title).first()).toBeVisible();
  await anonPage.goto(`/shipped/${wish.slug}`);
  await expect(anonPage.getByRole("heading", { name: title })).toBeVisible();
  await expect(anonPage.getByTestId("shipped-positive-count")).toHaveText("1");
  await expect(anonPage.getByTestId("shipped-trial-count")).toHaveText("1");

  // ---- Owner sees notification; tester withdraws feedback → automatic rollback ----
  await owner.page.goto("/notifications");
  await expect(
    owner.page.getByTestId("notification-item").first(),
  ).toBeVisible();

  await tester.page.goto(`/feedback/${delivery.id}`);
  await tester.page.getByRole("button", { name: "撤回这条反馈" }).click();
  await expect(
    tester.page.getByText(/自动从「已采用」回退/).first(),
  ).toBeVisible();

  await anonPage.goto("/shipped");
  await expect(anonPage.getByText(title)).toHaveCount(0);
  await anonPage.goto(`/shipped/${wish.slug}`);
  await expect(
    anonPage.getByRole("heading", { name: "没有找到这个页面" }),
  ).toBeVisible();

  await anon.close();
  await owner.close();
  await builder.close();
  await tester.close();
});
