import { describe, expect, it } from "vitest";

import { REQUEST_ID_HEADER, resolveRequestId } from "@/lib/http/request-id";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("resolveRequestId", () => {
  it("keeps a safe upstream request id", () => {
    expect(REQUEST_ID_HEADER).toBe("x-request-id");
    expect(resolveRequestId("proxy_req-12345678")).toBe("proxy_req-12345678");
  });

  it.each([
    "",
    "short",
    "has spaces 12345",
    "line\nbreak",
    "x".repeat(129),
    "<script>alert(1)</script>",
  ])("replaces an unsafe value: %s", (candidate) => {
    expect(resolveRequestId(candidate)).toMatch(UUID_PATTERN);
  });

  it("generates a new id when no upstream value exists", () => {
    const first = resolveRequestId(null);
    const second = resolveRequestId(undefined);

    expect(first).toMatch(UUID_PATTERN);
    expect(second).toMatch(UUID_PATTERN);
    expect(first).not.toBe(second);
  });
});
