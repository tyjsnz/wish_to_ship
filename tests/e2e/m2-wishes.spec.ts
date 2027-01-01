import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type Page } from "@playwright/test";

import { disconnectPrisma, getPrismaClient } from "../../lib/db/prisma";
import {
  capturedEmailIds,
  extractMagicLink,
  waitForCapturedEmail,
} from "../support/e2e-mail";

// 2026-12-30 M2: end-to-end coverage for public market, intake, privacy preview,
// visibility consent, cross-workspace isolation, archive, and mobile layout.

test.describe.configure({ mode: "serial" });

const runId = randomUUID().replaceAll("-", "").slice(0, 8);
const emailSuffix = `-${runId}@example.test`;

// 18-field allowlist of toPublicWishDetail (must stay identical to dto.ts; M3 added evidenceSummary).
const EXPECTED_PUBLIC_DETAIL_KEYS = [
  "publicRef",
  "slug",
  "title",
  "summary",
  "status",
  "categoryKey",
  "categoryLabel",
  "tags",
  "occurrenceFrequency",
  "createdAt",
  "updatedAt",
  "problemStatement",
  "targetUser",
  "usageScenario",
  "currentSolution",
  "expectedOutcome",
  "impactDescription",
  "evidenceSummary",
].sort();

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
  // Ensure session and app_user provisioning completed on a private page.
  await page.goto("/wishes");
  await expect(page).toHaveURL((url) => url.pathname === "/wishes");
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
  options?: {
    method?: string;
    body?: unknown;
    idempotencyKey?: string;
  },
): Promise<ApiResult> {
  return page.evaluate(
    async ({ path: url, method, body, idempotencyKey }) => {
      const headers: Record<string, string> = { Accept: "application/json" };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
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
    {
      path,
      method: options?.method ?? "GET",
      body: options?.body,
      idempotencyKey: options?.idempotencyKey,
    },
  );
}

function wishPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: `自动核对供应商发票差异 ${runId}`,
    problemStatement:
      "财务团队每周需要花四个小时逐张核对供应商 PDF 发票金额与税率，人工比对极易漏行出错。",
    targetUser: "中小型贸易公司的财务专员",
    usageScenario: "每周收到供应商邮件发票后，对照采购订单和入库单核对金额",
    occurrenceFrequency: "weekly",
    currentSolution: "目前靠人工复制到 Excel 表格后逐行肉眼比对",
    expectedOutcome: "自动比对并标出差异行，将核对时间缩短到半小时以内",
    categoryKey: "automation",
    tags: ["发票核对", `tag${runId}`],
    visibility: "private",
    ...overrides,
  };
}

async function createWishViaApi(
  page: Page,
  overrides: Record<string, unknown> = {},
  idempotencyKey = randomUUID(),
): Promise<{ id: string; slug: string; publicRef: string }> {
  const response = await apiCall(page, "/api/v1/wishes", {
    method: "POST",
    body: wishPayload(overrides),
    idempotencyKey,
  });
  expect(response.status, response.text).toBe(201);
  const wish = response.json?.wish as {
    id: string;
    slug: string;
    publicRef: string;
  };
  return { id: wish.id, slug: wish.slug, publicRef: wish.publicRef };
}

async function createWorkspaceViaUi(
  page: Page,
  name: string,
  slug: string,
): Promise<void> {
  await page.goto("/workspaces");
  await page.getByLabel("工作区名称").fill(name);
  await page.getByLabel("工作区标识").fill(slug);
  await page.getByLabel("简介").fill("M2 端到端隔离测试工作区");
  await page.getByRole("button", { name: "创建工作区" }).click();
  await expect(page).toHaveURL((url) => url.pathname === `/workspaces/${slug}`);
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test("AT-001/006/023: anonymous public market, Chinese search, filters and strict public DTO", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const alice = await signInUser(browser, `alice${emailSuffix}`);
  try {
    const pubPayload = wishPayload({
      title: `发票自动核对公开需求 ${runId}`,
      visibility: "public",
      confirmPublicConsent: true,
    });
    const idemKey = randomUUID();
    const created = await apiCall(alice.page, "/api/v1/wishes", {
      method: "POST",
      body: pubPayload,
      idempotencyKey: idemKey,
    });
    expect(created.status, created.text).toBe(201);
    const pubWish = created.json?.wish as { id: string; slug: string };

    // Same Idempotency-Key + same payload replays HTTP 200 with same resource.
    const replay = await apiCall(alice.page, "/api/v1/wishes", {
      method: "POST",
      body: pubPayload,
      idempotencyKey: idemKey,
    });
    expect(replay.status).toBe(200);
    expect((replay.json?.wish as { id: string }).id).toBe(pubWish.id);

    // Idempotency-Key with different payload returns 409 conflict.
    const conflict = await apiCall(alice.page, "/api/v1/wishes", {
      method: "POST",
      body: { ...pubPayload, title: `换一个不同的标题内容 ${runId}` },
      idempotencyKey: idemKey,
    });
    expect(conflict.status).toBe(409);
    expect((conflict.json?.error as { code?: string } | undefined)?.code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );

    const privWish = await createWishViaApi(alice.page, {
      title: `机密成本核算私有需求 ${runId}`,
      problemStatement:
        "这是仅本人可见的内部成本核算问题描述，包含不应出现在公开市场的敏感细节。",
    });

    const anonContext = await browser.newContext({ baseURL: baseUrl() });
    const anonPage = await anonContext.newPage();
    // Navigate first so relative fetch() inside page.evaluate has a real origin.
    await anonPage.goto("/discover");

    const listJson = await apiCall(
      anonPage,
      `/api/v1/public/wishes?q=${runId}`,
    );
    expect(listJson.status).toBe(200);
    const listBody = listJson.json as {
      items: Array<Record<string, unknown>>;
      total: number;
    };
    expect(listBody.items.map((item) => item.slug)).toContain(pubWish.slug);
    expect(listBody.items.map((item) => item.slug)).not.toContain(
      privWish.slug,
    );
    const cardKeys = Object.keys(listBody.items[0] ?? {}).sort();
    expect(cardKeys).toEqual(
      [
        "categoryKey",
        "categoryLabel",
        "createdAt",
        "evidenceSummary",
        "occurrenceFrequency",
        "publicRef",
        "slug",
        "status",
        "summary",
        "tags",
        "title",
        "updatedAt",
      ].sort(),
    );

    const detailJson = await apiCall(
      anonPage,
      `/api/v1/public/wishes/${pubWish.slug}`,
    );
    expect(detailJson.status).toBe(200);
    const detail = detailJson.json?.wish as Record<string, unknown>;
    expect(Object.keys(detail).sort()).toEqual(EXPECTED_PUBLIC_DETAIL_KEYS);
    expect(detailJson.text).not.toContain(`alice${emailSuffix}`);
    expect(detailJson.text).not.toContain("ownerUserId");
    expect(detailJson.text).not.toContain("workspaceSlug");
    expect(detailJson.text).not.toContain("publicConsentAt");

    for (const slug of [privWish.slug, "nonexistent0000000", "bad-slug"]) {
      const missing = await apiCall(anonPage, `/api/v1/public/wishes/${slug}`);
      expect(missing.status).toBe(404);
      expect((missing.json?.error as { code?: string }).code).toBe(
        "WISH_NOT_FOUND",
      );
      expect(missing.text).not.toContain("机密成本核算");
    }

    const anonPrivateApi = await apiCall(anonPage, "/api/v1/wishes");
    expect(anonPrivateApi.status).toBe(401);

    // Browser UI: /discover search + category/tag filter + detail.
    await anonPage.goto(`/discover?q=${encodeURIComponent(runId)}`);
    await expect(
      anonPage
        .getByRole("link", { name: `发票自动核对公开需求 ${runId}` })
        .first(),
    ).toBeVisible();
    await expect(
      anonPage.getByText(`机密成本核算私有需求 ${runId}`),
    ).toHaveCount(0);

    await anonPage.getByLabel("关键词").fill(`发票 核对`);
    await anonPage.getByLabel("类别").selectOption("automation");
    await anonPage.getByRole("button", { name: "筛选需求" }).click();
    await expect(anonPage).toHaveURL(
      (url) =>
        url.pathname === "/discover" &&
        url.searchParams.get("category") === "automation" &&
        (url.searchParams.get("q") ?? "").includes("发票"),
    );
    await expect(
      anonPage
        .getByRole("link", { name: `发票自动核对公开需求 ${runId}` })
        .first(),
    ).toBeVisible();

    // Tag exact filter matches real tag and excludes non-matching tags.
    await anonPage.getByLabel("标签（精确匹配）").fill("发票核对");
    await anonPage.getByRole("button", { name: "筛选需求" }).click();
    await expect(
      anonPage
        .getByRole("link", { name: `发票自动核对公开需求 ${runId}` })
        .first(),
    ).toBeVisible();

    await anonPage.getByLabel("标签（精确匹配）").fill("不存在的标签xyz");
    await anonPage.getByRole("button", { name: "筛选需求" }).click();
    await expect(
      anonPage.getByText("没有找到符合条件的公开需求"),
    ).toBeVisible();

    // Invalid status=archived on web UI shows warning and never lists archived.
    await anonPage.goto("/discover?status=archived&limit=500");
    await expect(anonPage.getByText(/部分筛选参数无效/).first()).toBeVisible();

    const pubDetailResponse = await anonPage.goto(`/wishes/${pubWish.slug}`);
    expect(pubDetailResponse?.status()).toBe(200);
    await expect(anonPage.getByRole("heading", { level: 1 })).toHaveText(
      `发票自动核对公开需求 ${runId}`,
    );
    await expect(anonPage.locator("body")).not.toContainText(
      `alice${emailSuffix}`,
    );
    // Public page may omit <meta name="robots"> entirely; must never be noindex.
    expect(await anonPage.locator('meta[name="robots"]').count()).toBe(0);

    const privateDetailResponse = await anonPage.goto(
      `/wishes/${privWish.slug}`,
    );
    expect(privateDetailResponse?.status()).toBe(404);
    await expect(
      anonPage.getByRole("heading", { name: "没有找到这个页面" }),
    ).toBeVisible();
    await expect(anonPage.locator("body")).not.toContainText(
      "机密成本核算私有需求",
    );
    expect(await anonPage.title()).not.toContain("机密成本核算");

    await anonPage.goto("/wishes");
    await expect(anonPage).toHaveURL(
      (url) =>
        url.pathname === "/sign-in" &&
        url.searchParams.get("callbackUrl") === "/wishes",
    );
    await anonPage.goto("/submit");
    await expect(anonPage).toHaveURL(
      (url) =>
        url.pathname === "/sign-in" &&
        url.searchParams.get("callbackUrl") === "/submit",
    );

    await anonContext.close();
  } finally {
    await alice.close();
  }
});

test("AT-002/003: cross-workspace isolation and workspace member read-only vs owner management", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ownerA = await signInUser(browser, `owner${emailSuffix}`);
  const memberA = await signInUser(browser, `member${emailSuffix}`);
  const outsiderB = await signInUser(browser, `outsider${emailSuffix}`);
  const prisma = getPrismaClient();

  try {
    const wsASlug = `ws-a-${runId}`;
    const wsBSlug = `ws-b-${runId}`;
    await createWorkspaceViaUi(ownerA.page, `工作区甲 ${runId}`, wsASlug);
    await createWorkspaceViaUi(outsiderB.page, `工作区乙 ${runId}`, wsBSlug);

    const wsA = await prisma.workspace.findUniqueOrThrow({
      where: { slug: wsASlug },
      select: { id: true },
    });
    const memberAApp = await prisma.appUser.findUniqueOrThrow({
      where: { email: `member${emailSuffix}` },
      select: { id: true },
    });
    await prisma.workspaceMembership.create({
      data: {
        workspaceId: wsA.id,
        userId: memberAApp.id,
        role: "member",
      },
    });

    const workspaceWish = await createWishViaApi(ownerA.page, {
      title: `甲组内部报销审批卡点 ${runId}`,
      problemStatement:
        "工作区甲内部报销审批经常卡在跨部门负责人确认环节，平均延误三天以上。",
      workspaceSlug: wsASlug,
      visibility: "private",
    });

    // Outsider in workspace B cannot read, edit, archive or filter workspace A.
    const outsiderRead = await apiCall(
      outsiderB.page,
      `/api/v1/wishes/${workspaceWish.id}`,
    );
    expect(outsiderRead.status).toBe(404);
    expect(outsiderRead.text).not.toContain("甲组内部报销审批卡点");

    const outsiderEdit = await apiCall(
      outsiderB.page,
      `/api/v1/wishes/${workspaceWish.id}`,
      { method: "PATCH", body: { title: "越权篡改后的标题内容" } },
    );
    expect(outsiderEdit.status).toBe(404);

    const outsiderArchive = await apiCall(
      outsiderB.page,
      `/api/v1/wishes/${workspaceWish.id}/archive`,
      { method: "POST", body: {} },
    );
    expect(outsiderArchive.status).toBe(404);

    const outsiderFilter = await apiCall(
      outsiderB.page,
      `/api/v1/wishes?workspaceSlug=${wsASlug}`,
    );
    expect(outsiderFilter.status).toBe(404);

    const outsiderPageResponse = await outsiderB.page.goto(
      `/wishes/edit/${workspaceWish.id}`,
    );
    expect(outsiderPageResponse?.status()).toBe(404);
    await expect(outsiderB.page.locator("body")).not.toContainText(
      "甲组内部报销审批卡点",
    );
    const outsiderListPage = await outsiderB.page.goto(
      `/wishes?workspaceSlug=${wsASlug}`,
    );
    expect(outsiderListPage?.status()).toBe(404);

    // Non-author workspace Member can read, cannot edit/visibility/archive.
    const memberRead = await apiCall(
      memberA.page,
      `/api/v1/wishes/${workspaceWish.id}`,
    );
    expect(memberRead.status).toBe(200);
    const memberEdit = await apiCall(
      memberA.page,
      `/api/v1/wishes/${workspaceWish.id}`,
      { method: "PATCH", body: { title: "成员尝试修改他人标题" } },
    );
    expect(memberEdit.status).toBe(403);
    expect((memberEdit.json?.error as { code: string }).code).toBe(
      "WISH_ACTION_FORBIDDEN",
    );
    const memberVisibility = await apiCall(
      memberA.page,
      `/api/v1/wishes/${workspaceWish.id}/visibility`,
      {
        method: "POST",
        body: { visibility: "public", confirmPublicConsent: true },
      },
    );
    expect(memberVisibility.status).toBe(403);

    await memberA.page.goto(`/wishes/edit/${workspaceWish.id}`);
    await expect(
      memberA.page.getByText(/可查看此需求内容（只读）/),
    ).toBeVisible();
    await expect(
      memberA.page.getByRole("form", { name: "编辑需求表单" }),
    ).toHaveCount(0);
    const metaRobots = await memberA.page
      .locator('meta[name="robots"]')
      .first()
      .getAttribute("content", { timeout: 5_000 });
    expect(metaRobots).toContain("noindex");

    // Workspace shell navigation has a real "需求" tab now (no longer disabled).
    await memberA.page.goto(`/workspaces/${wsASlug}`);
    const wsNav = memberA.page.getByRole("navigation", {
      name: "工作区导航",
    });
    await expect(wsNav.getByText("需求 · M2")).toHaveCount(0);
    await wsNav.getByRole("link", { name: "需求", exact: true }).click();
    await expect(memberA.page).toHaveURL(
      (url) =>
        url.pathname === "/wishes" &&
        url.searchParams.get("workspaceSlug") === wsASlug,
    );
    await expect(
      memberA.page
        .getByRole("navigation", { name: "工作区导航" })
        .getByRole("link", { name: "需求", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      memberA.page.getByRole("heading", {
        name: `工作区甲 ${runId} · 需求`,
      }),
    ).toBeVisible();
    await expect(
      memberA.page.getByText("甲组内部报销审批卡点", { exact: false }).first(),
    ).toBeVisible();

    // Workspace overview shows a real non-archived wish count card.
    await ownerA.page.goto(`/workspaces/${wsASlug}`);
    await expect(ownerA.page.getByText("未归档需求")).toBeVisible();
    await expect(
      ownerA.page.getByRole("link", { name: "查看工作区需求" }),
    ).toBeVisible();
  } finally {
    await outsiderB.close();
    await memberA.close();
    await ownerA.close();
  }
});

test("AT-004/005/022: accessible intake validation, live privacy preview, explicit consent and archive", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const author = await signInUser(browser, `author${emailSuffix}`);
  const anonContext = await browser.newContext({ baseURL: baseUrl() });
  const anonPage = await anonContext.newPage();
  const prisma = getPrismaClient();

  try {
    await author.page.goto("/submit");
    await expect(author.page.getByRole("heading", { level: 1 })).toContainText(
      "把卡住你的具体问题讲清楚",
    );

    // Default visibility is private (minimum privilege by default).
    await expect(
      author.page.locator('input[name="visibility"][value="private"]'),
    ).toBeChecked();
    await expect(
      author.page.getByTestId("private-wish-preview-note"),
    ).toBeVisible();

    // AT-004: client-side validation surfaces field-level errors with aria links.
    await author.page
      .getByRole("button", { name: "以私有方式提交需求" })
      .click();
    await expect(author.page).toHaveURL((url) => url.pathname === "/submit");
    await expect(author.page.locator("#wish-title-error")).toBeVisible();
    await expect(author.page.locator("#wish-problem-error")).toBeVisible();
    await expect(
      author.page.locator("#wish-current-solution-error"),
    ).toContainText("请填写当前解决办法");
    await expect(author.page.locator("#wish-title")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    const describedBy = await author.page
      .locator("#wish-current-solution")
      .getAttribute("aria-describedby");
    expect(describedBy).toContain("wish-current-solution-error");

    const uniqueTitle = `跨境电商订单异常自动提醒 ${runId}`;
    await author.page.locator("#wish-title").fill(uniqueTitle);
    await author.page
      .locator("#wish-problem")
      .fill(
        "每天下午客服团队要手工核对三个平台的异常订单，经常遗漏导致客户投诉和退款损失。",
      );
    await author.page
      .locator("#wish-target-user")
      .fill("跨境电商店铺的售后客服主管");
    await author.page
      .locator("#wish-scenario")
      .fill("每天下午四点导出三个平台订单表逐单比对物流状态");
    await author.page.locator("#wish-category").selectOption("automation");
    await author.page.locator("#wish-tags").fill("订单异常, 客服效率");

    // currentSolution still blank -> submission blocked locally.
    await author.page
      .locator('input[name="visibility"][value="public"]')
      .check();
    await expect(author.page.getByTestId("public-wish-preview")).toBeVisible();
    await expect(author.page.getByTestId("public-wish-preview")).toContainText(
      uniqueTitle,
    );
    await author.page
      .getByRole("button", { name: "确认公开并提交需求" })
      .click();
    await expect(
      author.page.locator("#wish-current-solution-error"),
    ).toBeVisible();

    // Fill currentSolution, submit public WITHOUT consent tick -> blocked.
    await author.page
      .locator("#wish-current-solution")
      .fill("目前用人工复制表格加微信群提醒，没有固定系统");
    await author.page
      .getByRole("button", { name: "确认公开并提交需求" })
      .click();
    await expect(
      author.page.locator("#confirm-public-consent-error"),
    ).toBeVisible();
    await expect(author.page).toHaveURL((url) => url.pathname === "/submit");

    // Server-side also rejects missing consent and strict forbidden keys.
    const noConsentApi = await apiCall(author.page, "/api/v1/wishes", {
      method: "POST",
      body: wishPayload({
        visibility: "public",
        confirmPublicConsent: false,
      }),
    });
    expect(noConsentApi.status).toBe(400);
    expect((noConsentApi.json?.error as { code?: string }).code).toBe(
      "PUBLIC_CONSENT_REQUIRED",
    );

    // Check consent and submit through real UI -> /wishes/edit/[id]?created=1.
    await author.page.locator('input[name="confirmPublicConsent"]').check();
    await author.page
      .getByRole("button", { name: "确认公开并提交需求" })
      .click();
    await expect(author.page).toHaveURL(
      (url) =>
        url.pathname.startsWith("/wishes/edit/") &&
        url.searchParams.get("created") === "1",
    );
    await expect(
      author.page.getByText("需求已提交成功", { exact: false }),
    ).toBeVisible();
    const editRobots = await author.page
      .locator('meta[name="robots"]')
      .first()
      .getAttribute("content", { timeout: 5_000 });
    expect(editRobots).toContain("noindex");

    const createdWish = await prisma.wish.findFirstOrThrow({
      where: { title: uniqueTitle },
    });
    expect(createdWish.status).toBe("submitted");
    expect(createdWish.visibility).toBe("public");
    expect(createdWish.publicConsentAt).not.toBeNull();
    expect(createdWish.publicRef).toMatch(/^W-[A-Z0-9]{8}$/);
    const firstConsentAt = createdWish.publicConsentAt!.getTime();

    // Strict PATCH rejects status and visibility injection via API.
    const badPatch = await apiCall(
      author.page,
      `/api/v1/wishes/${createdWish.id}`,
      {
        method: "PATCH",
        body: { title: uniqueTitle, status: "validated", visibility: "public" },
      },
    );
    expect(badPatch.status).toBe(400);
    const badPatchFields = (
      badPatch.json?.error as {
        details?: { fields?: Record<string, string[]> };
      }
    ).details?.fields;
    expect(badPatchFields?.status).toBeTruthy();
    expect(badPatchFields?.visibility).toBeTruthy();

    // AT-006: anonymous public page and API contain zero PII/contact fields.
    const pubResponse = await anonPage.goto(`/wishes/${createdWish.slug}`);
    expect(pubResponse?.status()).toBe(200);
    await expect(anonPage.getByRole("heading", { level: 1 })).toHaveText(
      uniqueTitle,
    );
    await expect(anonPage.locator("body")).toContainText(
      "目前用人工复制表格加微信群提醒",
    );
    await expect(anonPage.locator("body")).not.toContainText(
      `author${emailSuffix}`,
    );

    // Private withdrawal: consent not needed, immediate 404 on public routes.
    const visibilitySection = author.page.getByRole("region", {
      name: "可见性设置",
    });
    await visibilitySection
      .getByRole("button", { name: "转为私有并立即下架" })
      .click();
    await expect(
      visibilitySection.getByText("已转为私有", { exact: false }),
    ).toBeVisible();

    const afterPrivate = await anonPage.goto(`/wishes/${createdWish.slug}`);
    expect(afterPrivate?.status()).toBe(404);
    const afterPrivateApi = await apiCall(
      anonPage,
      `/api/v1/public/wishes/${createdWish.slug}`,
    );
    expect(afterPrivateApi.status).toBe(404);

    // Re-public requires fresh consent and advances publicConsentAt strictly.
    const republishButton = visibilitySection.getByRole("button", {
      name: "公开此需求",
    });
    await expect(republishButton).toBeDisabled();
    await visibilitySection.locator('input[type="checkbox"]').check();
    await republishButton.click();
    await expect(
      visibilitySection.getByText("已设为公开", { exact: false }),
    ).toBeVisible();
    const republishedRow = await prisma.wish.findUniqueOrThrow({
      where: { id: createdWish.id },
    });
    expect(republishedRow.publicConsentAt!.getTime()).toBeGreaterThan(
      firstConsentAt,
    );

    // Content edit updates public detail (PATCH sends dirty fields only).
    const revisedTitle = `${uniqueTitle}（已补充）`;
    await author.page.locator("#wish-title").fill(revisedTitle);
    await author.page
      .getByRole("form", { name: "编辑需求表单" })
      .getByRole("button", { name: "保存修改", exact: true })
      .click();
    await expect(
      author.page.getByText("修改已保存", { exact: false }),
    ).toBeVisible();
    const updatedDetail = await apiCall(
      anonPage,
      `/api/v1/public/wishes/${createdWish.slug}`,
    );
    expect((updatedDetail.json?.wish as { title: string }).title).toBe(
      revisedTitle,
    );

    // Archive via UI: optional reason, history + audit in DB, public 404.
    await author.page.getByRole("button", { name: "归档此需求…" }).click();
    await author.page
      .locator("#archive-reason")
      .fill("团队已改用内部审批脚本解决");
    await author.page
      .getByRole("button", { name: "确认归档", exact: true })
      .click();
    await expect(author.page.getByText(/此需求已归档/).first()).toBeVisible();
    await expect(
      author.page.getByRole("form", { name: "编辑需求表单" }),
    ).toHaveCount(0);
    await expect(
      author.page.getByRole("region", { name: "可见性设置" }),
    ).toHaveCount(0);

    const archivedPublicPage = await anonPage.goto(
      `/wishes/${createdWish.slug}`,
    );
    expect(archivedPublicPage?.status()).toBe(404);
    const archivedSearch = await apiCall(
      anonPage,
      `/api/v1/public/wishes?q=${encodeURIComponent(runId)}`,
    );
    expect(
      (archivedSearch.json as { items: Array<{ slug: string }> }).items.map(
        (item) => item.slug,
      ),
    ).not.toContain(createdWish.slug);

    // Creator still sees the archived wish in private view with status history.
    const privateArchived = await apiCall(
      author.page,
      `/api/v1/wishes/${createdWish.id}`,
    );
    expect(privateArchived.status).toBe(200);
    expect((privateArchived.json?.wish as { status: string }).status).toBe(
      "archived",
    );

    const history = await prisma.wishStatusHistory.findMany({
      where: { wishId: createdWish.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(history.length).toBeGreaterThanOrEqual(2);
    expect(history[0]?.fromStatus).toBeNull();
    expect(history[0]?.toStatus).toBe("submitted");
    expect(history.at(-1)?.toStatus).toBe("archived");
    expect(history.at(-1)?.reason).toBe("团队已改用内部审批脚本解决");

    const audits = await prisma.auditLog.findMany({
      where: { entityType: "wish", entityId: createdWish.id },
    });
    const actions = audits.map((entry) => entry.action);
    expect(actions).toContain("wish.created");
    expect(actions).toContain("wish.updated");
    expect(actions).toContain("wish.visibility_changed");
    expect(actions).toContain("wish.archived");
    const updateAudit = audits.find((entry) => entry.action === "wish.updated");
    expect(JSON.stringify(updateAudit?.changeSummary)).toContain("title");
    expect(JSON.stringify(updateAudit?.changeSummary)).not.toContain(
      revisedTitle,
    );

    // Repeat archive / edit after archive return 409 without duplicating state.
    const reArchive = await apiCall(
      author.page,
      `/api/v1/wishes/${createdWish.id}/archive`,
      { method: "POST", body: {} },
    );
    expect(reArchive.status).toBe(409);
    expect((reArchive.json?.error as { code?: string }).code).toBe(
      "WISH_ALREADY_ARCHIVED",
    );
  } finally {
    await anonContext.close();
    await author.close();
  }
});

test("M2 mobile layout: 390px viewport has no horizontal overflow and exposes real navigation", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const carol = await signInUser(browser, `carol${emailSuffix}`);
  try {
    const wish = await createWishViaApi(carol.page, {
      title: `移动端测试公开需求 ${runId}`,
      visibility: "public",
      confirmPublicConsent: true,
    });
    await carol.page.setViewportSize({ width: 390, height: 844 });

    for (const path of [
      "/",
      "/discover",
      `/wishes/${wish.slug}`,
      "/submit",
      "/wishes",
      `/wishes/edit/${wish.id}`,
    ]) {
      const response = await carol.page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expectNoHorizontalOverflow(carol.page);
    }

    await carol.page.goto("/");
    const mobileNav = carol.page.getByRole("navigation", {
      name: "移动端导航",
    });
    await expect(mobileNav).toBeVisible();
    await mobileNav.getByRole("link", { name: "发现需求" }).click();
    await expect(carol.page).toHaveURL((url) => url.pathname === "/discover");
    await expectNoHorizontalOverflow(carol.page);

    await carol.page
      .getByRole("navigation", { name: "移动端导航" })
      .getByRole("link", { name: "提交问题" })
      .click();
    await expect(carol.page).toHaveURL((url) => url.pathname === "/submit");
  } finally {
    await carol.close();
  }
});
