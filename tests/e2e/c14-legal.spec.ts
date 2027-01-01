import { expect, test } from "@playwright/test";

// 2027-01-01 C-14 (ADR-0009 §1.1–1.2): public legal pages, site-wide legal
// links, sitemap/robots coverage, private account page and the retention worker.

test.describe("C-14 legal pages and account entry", () => {
  test("serves privacy, terms and guidelines with indexable metadata", async ({
    page,
  }) => {
    const documents = [
      {
        path: "/privacy",
        title: "隐私政策",
        heading: "隐私政策",
        mustContain: ["tyjsnz", "tyjsnz@gmail.com", "2027-01-01", "v1.0"],
      },
      {
        path: "/terms",
        title: "服务条款",
        heading: "服务条款",
        mustContain: [
          "tyjsnz",
          "tyjsnz@gmail.com",
          "中华人民共和国法律",
          "中国香港",
          "2027-01-01",
        ],
      },
      {
        path: "/guidelines",
        title: "内容与社区规范",
        heading: "内容与社区规范",
        mustContain: [
          "tyjsnz",
          "tyjsnz@gmail.com",
          "证据不是投票",
          "2027-01-01",
        ],
      },
    ];

    for (const doc of documents) {
      const response = await page.goto(doc.path);
      expect(response?.status(), doc.path).toBe(200);
      await expect(page).toHaveTitle(new RegExp(doc.title));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        doc.heading,
      );
      const bodyText = await page.locator("body").innerText();
      for (const fragment of doc.mustContain) {
        expect(bodyText, `${doc.path} should mention ${fragment}`).toContain(
          fragment,
        );
      }
      // Legal pages are public and indexable.
      await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        new RegExp(`${doc.path}$`),
      );
      await expect(page.locator("main#main-content")).toBeVisible();
    }
  });

  test("links legal pages from the footer and sign-in page", async ({
    page,
  }) => {
    await page.goto("/");
    const footerNav = page.getByRole("navigation", { name: "法律与规则" });
    await expect(footerNav).toBeVisible();
    for (const [name, href] of [
      ["隐私政策", "/privacy"],
      ["服务条款", "/terms"],
      ["内容与社区规范", "/guidelines"],
    ] as const) {
      await expect(footerNav.getByRole("link", { name })).toHaveAttribute(
        "href",
        href,
      );
    }

    await page.goto("/sign-in");
    await expect(
      page.getByRole("link", { name: "《服务条款》" }),
    ).toHaveAttribute("href", "/terms");
    await expect(
      page.getByRole("link", { name: "《隐私政策》" }),
    ).toHaveAttribute("href", "/privacy");

    await page.getByRole("link", { name: "《隐私政策》" }).first().click();
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("includes legal pages in the sitemap and keeps /account private", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    const origin = new URL(page.url()).origin;

    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /account");

    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain(`${origin}/privacy`);
    expect(sitemap).toContain(`${origin}/terms`);
    expect(sitemap).toContain(`${origin}/guidelines`);
    expect(sitemap).not.toContain(`${origin}/account`);

    const response = await page.goto("/account");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Faccount/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
  });

  test("legal pages do not overflow at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ["/privacy", "/terms", "/guidelines"]) {
      await page.goto(path);
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflows, `${path} should not overflow at 390px`).toBe(false);
    }
  });

  test("rejects unauthenticated calls to the internal retention route", async ({
    request,
  }) => {
    const response = await request.post("/api/internal/retention/cleanup");
    expect(response.status()).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("WORKER_UNAUTHORIZED");
  });
});
