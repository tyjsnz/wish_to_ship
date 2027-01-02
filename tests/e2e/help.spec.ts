import { expect, test } from "@playwright/test";

// 2027-01-02: public in-site user guide (/help), aligned with docs/USER_GUIDE.md.

test.describe("in-site help page", () => {
  test("serves /help with indexable metadata and complete guide content", async ({
    page,
  }) => {
    const response = await page.goto("/help");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/使用帮助/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "使用帮助",
    );
    await expect(page.locator("main#main-content")).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      /\/help$/,
    );

    const bodyText = await page.locator("body").innerText();
    for (const fragment of [
      "邮箱一次性登录链接",
      "no-reply@wish.flacn.net",
      "证据不是投票",
      "接受交付」不会自动等于「已采用",
      "ACCOUNT_DELETION_BLOCKED",
      "tyjsnz@gmail.com",
    ]) {
      expect(bodyText, `/help should mention ${fragment}`).toContain(fragment);
    }

    const toc = page.getByRole("navigation", { name: "帮助目录" });
    await expect(toc).toBeVisible();
    for (const [name, href] of [
      ["1. 快速开始：登录", "#sign-in"],
      ["2. 匿名用户可以做什么", "#public"],
      ["3. 完整使用流程", "#flow"],
      ["4. 角色与权限速查", "#roles"],
      ["5. 账号、隐私与数据权利", "#account"],
      ["6. 常见问题", "#faq"],
    ] as const) {
      await expect(toc.getByRole("link", { name })).toHaveAttribute(
        "href",
        href,
      );
    }
    await toc.getByRole("link", { name: "6. 常见问题" }).click();
    await expect(page).toHaveURL(/#faq$/);
  });

  test("links /help from footer and sign-in page and includes it in sitemap", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("contentinfo").getByRole("link", { name: "使用帮助" }),
    ).toHaveAttribute("href", "/help");

    await page.goto("/sign-in");
    await expect(
      page.getByRole("link", { name: "第一次使用？查看使用帮助" }),
    ).toHaveAttribute("href", "/help");

    const origin = new URL(page.url()).origin;
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain(`${origin}/help`);
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).not.toContain("Disallow: /help");
  });

  test("help page does not overflow at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/help");
    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflows).toBe(false);
  });
});
