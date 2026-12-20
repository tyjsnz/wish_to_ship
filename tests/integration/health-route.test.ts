import { afterAll, describe, expect, it } from "vitest";

import { GET } from "@/app/health/route";
import { disconnectPrisma } from "@/lib/db/prisma";

afterAll(async () => {
  await disconnectPrisma();
});

describe("GET /health", () => {
  it("returns database readiness and propagates a safe request id", async () => {
    const response = await GET(
      new Request("http://localhost:3000/health", {
        headers: { "x-request-id": "health-check-12345" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe("health-check-12345");
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      status: "ok",
      checks: { database: "ok" },
    });
  });

  it("never reflects an unsafe request id", async () => {
    const response = await GET(
      new Request("http://localhost:3000/health", {
        headers: { "x-request-id": "<script>alert(1)</script>" },
      }),
    );

    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
    await response.body?.cancel();
  });
});
