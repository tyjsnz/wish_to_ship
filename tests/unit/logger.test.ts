import { describe, expect, it } from "vitest";

import { redactLogFields } from "@/lib/observability/logger";

describe("redactLogFields", () => {
  it("redacts sensitive keys at any supported depth", () => {
    const redacted = redactLogFields({
      requestId: "req-12345678",
      email: "private@example.com",
      headers: {
        Authorization: "Bearer secret-token",
        cookie: "session=secret",
      },
      nested: {
        password: "not-for-logs",
        safe: "visible",
      },
    });

    expect(redacted).toEqual({
      requestId: "req-12345678",
      email: "[REDACTED]",
      headers: {
        Authorization: "[REDACTED]",
        cookie: "[REDACTED]",
      },
      nested: {
        password: "[REDACTED]",
        safe: "visible",
      },
    });
  });

  it("does not copy an Error message or stack into logs", () => {
    const redacted = redactLogFields({
      error: new Error("private requirement text"),
    });

    expect(redacted).toEqual({ error: { name: "Error" } });
  });

  it("handles circular structures and deep data without throwing", () => {
    const circular: Record<string, unknown> = { requestId: "req-12345678" };
    circular.self = circular;

    expect(redactLogFields(circular)).toEqual({
      requestId: "req-12345678",
      self: "[CIRCULAR]",
    });

    const deep = { a: { b: { c: { d: { e: { f: "hidden" } } } } } };
    expect(JSON.stringify(redactLogFields(deep))).toContain("TRUNCATED");
  });
});
