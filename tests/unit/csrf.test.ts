import { describe, expect, it } from "vitest";

import { assertSameOriginForUnsafeRequest } from "@/lib/http/csrf";
import { AppError } from "@/lib/http/errors";

function expectAppError(action: () => void, code: string, status: number) {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    const appError = error as AppError;
    expect(appError.code).toBe(code);
    expect(appError.status).toBe(status);
    return;
  }
  throw new Error("Expected an AppError.");
}

describe("same-origin mutation protection", () => {
  it("allows safe methods without mutation headers", () => {
    expect(() =>
      assertSameOriginForUnsafeRequest(
        new Request("http://localhost:3000/api/v1/workspaces"),
      ),
    ).not.toThrow();
  });

  it("accepts JSON requests from the configured or request origin", () => {
    const request = new Request("http://localhost:3000/api/v1/workspaces", {
      method: "POST",
      headers: {
        "content-type": "application/json; charset=utf-8",
        origin: "http://localhost:3000",
        "sec-fetch-site": "same-origin",
      },
      body: "{}",
    });
    expect(() => assertSameOriginForUnsafeRequest(request)).not.toThrow();
  });

  it("rejects a cross-origin origin even with JSON content", () => {
    const request = new Request("http://localhost:3000/api/v1/workspaces", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example",
      },
      body: "{}",
    });
    expectAppError(
      () => assertSameOriginForUnsafeRequest(request),
      "CSRF_ORIGIN_REJECTED",
      403,
    );
  });

  it("requires an origin on unsafe cookie-authenticated requests", () => {
    const request = new Request("http://localhost:3000/api/v1/workspaces", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expectAppError(
      () => assertSameOriginForUnsafeRequest(request),
      "CSRF_ORIGIN_REJECTED",
      403,
    );
  });

  it("rejects simple-form media types", () => {
    const request = new Request("http://localhost:3000/api/v1/workspaces", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "http://localhost:3000",
      },
      body: "name=team",
    });
    expectAppError(
      () => assertSameOriginForUnsafeRequest(request),
      "UNSUPPORTED_MEDIA_TYPE",
      415,
    );
  });

  it("rejects browser requests marked as cross-site", () => {
    const request = new Request("http://localhost:3000/api/v1/workspaces", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "sec-fetch-site": "cross-site",
      },
      body: "{}",
    });
    expectAppError(
      () => assertSameOriginForUnsafeRequest(request),
      "CSRF_ORIGIN_REJECTED",
      403,
    );
  });
});
