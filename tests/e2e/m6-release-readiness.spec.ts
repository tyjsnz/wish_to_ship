import { expect, test } from "@playwright/test";

// 2027-01-01 M6 (ADR-0008 §1.4): release-readiness checks for SEO routes,
// private noindex, current-nav semantics, mobile layout and the internal worker.

test.describe("M6 release readiness", () => {
  test("robots.txt and sitemap.xml expose only public entries", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    const origin = new URL(page.url()).origin;

    const robotsResponse = await request.get("/robots.txt");
    expect(robotsResponse.status()).toBe(200);
    const robots = await robotsResponse.text();
    expect(robots).toContain("Disallow: /api/");
    expect(robots).toContain("Disallow: /workspaces");
    expect(robots).toContain("Disallow: /notifications");
    expect(robots).toContain("Disallow: /builds");
    expect(robots).toContain("Disallow: /wishes/edit/");
    expect(robots).toContain(`Sitemap: ${origin}/sitemap.xml`);

    const sitemapResponse = await request.get("/sitemap.xml");
    expect(sitemapResponse.status()).toBe(200);
    const sitemap = await sitemapResponse.text();
    expect(sitemap).toContain(`<loc>${origin}</loc>`);
    expect(sitemap).toContain(`${origin}/discover`);
    expect(sitemap).toContain(`${origin}/validated`);
    expect(sitemap).toContain(`${origin}/build-opportunities`);
    expect(sitemap).toContain(`${origin}/shipped`);
    expect(sitemap).not.toContain(`${origin}/workspaces`);
    expect(sitemap).not.toContain(`${origin}/notifications`);
    expect(sitemap).not.toContain(`${origin}/builds`);
    expect(sitemap).not.toContain(`${origin}/feedback`);
    expect(sitemap).not.toContain("/api/");
  });

  test("private pages are noindex while public pages stay indexable", async ({
    page,
  }) => {
    await page.goto("/shipped");
    expect(await page.locator('meta[name="robots"]').count()).toBe(0);

    await page.goto("/sign-in");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /nofollow/,
    );

    await page.goto("/wishes");
    await expect(page).toHaveURL(/\/sign-in\?callbackUrl=/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
  });

  test("marks the current navigation item and avoids 390px overflow on public pages", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of [
      "/discover",
      "/validated",
      "/build-opportunities",
      "/shipped",
    ]) {
      await page.goto(path);
      await expect(page.locator("main#main-content")).toBeVisible();
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflows, `${path} should not overflow at 390px`).toBe(false);
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/discover");
    await expect(
      page
        .getByRole("navigation", { name: "页面导航" })
        .getByRole("link", { name: "发现需求" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page
        .getByRole("navigation", { name: "页面导航" })
        .getByRole("link", { name: "已交付" }),
    ).not.toHaveAttribute("aria-current", "page");
  });

  test("rejects unauthenticated calls to the internal email outbox worker", async ({
    request,
  }) => {
    const response = await request.post("/api/internal/email-outbox/process");
    expect(response.status()).toBe(401);
    const body = (await response.json()) as {
      error: { code: string };
    };
    expect(body.error.code).toBe("WORKER_UNAUTHORIZED");
  });
});
