import { expect, test } from "@playwright/test";

test("health reports database readiness over HTTP", async ({ request }) => {
  const response = await request.get("/health", {
    headers: { "x-request-id": "e2e-health-12345" },
  });

  expect(response.status()).toBe(200);
  expect(response.headers()["x-request-id"]).toBe("e2e-health-12345");
  expect(response.headers()["cache-control"]).toBe("no-store");
  await expect(response.json()).resolves.toEqual({
    status: "ok",
    checks: { database: "ok" },
  });
});
