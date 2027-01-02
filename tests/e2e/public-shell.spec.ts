import { expect, test } from "@playwright/test";

test.describe("public foundation shell", () => {
  test("renders the production public shell without milestone badges", async ({
    page,
  }) => {
    const response = await page.goto("/");

    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/Wish to Ship/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "从真实问题开始建造",
    );
    await expect(page.getByText("C-14 · 上线合规")).toHaveCount(0);
    await expect(page.getByText("M1–M4 已落地 · 从证据到建造机会")).toHaveCount(
      0,
    );
    await expect(
      page.getByText(/当前里程碑|后续里程碑|尚未开放|尚未实现|当前阶段/),
    ).toHaveCount(0);
    await expect(page.getByText("公开问题", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "页面导航" }),
    ).toBeVisible();
  });

  test("offers a keyboard skip link as the first focus target", async ({
    page,
  }) => {
    await page.goto("/");

    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", { name: "跳到主要内容" });
    await expect(skipLink).toBeFocused();
    await skipLink.press("Enter");
    await expect(page).toHaveURL(/#main-content$/);
  });

  test("in-page navigation reaches the process and current stage", async ({
    page,
  }) => {
    await page.goto("/");

    await page.getByRole("link", { name: "看看闭环如何运转" }).click();
    await expect(page).toHaveURL(/#how-it-works$/);
    await expect(
      page.getByRole("heading", { name: "一条围绕真实证据的闭环" }),
    ).toBeInViewport();

    await page.getByRole("link", { name: "了解平台能力" }).click();
    await expect(page).toHaveURL(/#current-stage$/);
    await expect(
      page.getByRole("heading", { name: /从真实问题，/ }),
    ).toBeInViewport();
  });

  test("hides development and local debugging notices on auth pages", async ({
    page,
  }) => {
    await page.goto("/sign-in");
    await expect(page.getByText("M1 · 身份与工作区")).toHaveCount(0);
    await expect(page.getByText(/本地开发|本地邮件捕获器/)).toHaveCount(0);

    await page.goto("/sign-in/check-email");
    await expect(
      page.getByRole("heading", { name: "请检查你的邮箱" }),
    ).toBeVisible();
    await expect(
      page.getByText(/本地开发|本地邮件捕获器|\.tmp\/mail/),
    ).toHaveCount(0);
  });

  test("mobile layout does not overflow the viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "页面导航" }),
    ).toBeHidden();
    await expect(
      page.getByRole("navigation", { name: "移动端导航" }),
    ).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test("unknown routes use the localized not-found page", async ({ page }) => {
    const response = await page.goto("/not-a-real-page");

    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "没有找到这个页面" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "返回首页" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
