import { describe, expect, it, vi } from "vitest";

import { withApiHandler } from "@/lib/http/route";

describe("withApiHandler", () => {
  it("returns a safe unified error and logs no private error text", async () => {
    const stderr = vi
      .spyOn(process.stderr, "write")
      .mockImplementation(() => true);

    try {
      const handler = withApiHandler(() => {
        throw new Error(
          "SELECT * FROM private_rows WHERE email = 'person@example.com'",
        );
      });

      const response = await handler(
        new Request("http://localhost/api/v1/test?email=person@example.com", {
          headers: { "x-request-id": "req-handler-12345" },
        }),
      );
      const body = await response.json();
      const logs = stderr.mock.calls.map((call) => String(call[0])).join("");

      expect(response.status).toBe(500);
      expect(response.headers.get("x-request-id")).toBe("req-handler-12345");
      expect(body).toEqual({
        error: {
          code: "INTERNAL_ERROR",
          message: "服务暂时不可用，请稍后重试。",
          requestId: "req-handler-12345",
        },
      });
      expect(logs).toContain("api_request_failed");
      expect(logs).toContain("req-handler-12345");
      expect(logs).toContain("/api/v1/test");
      expect(logs).not.toContain("private_rows");
      expect(logs).not.toContain("person@example.com");
    } finally {
      stderr.mockRestore();
    }
  });
});
