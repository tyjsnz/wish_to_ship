import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

// 2027-01-01 C-14 (ADR-0009 §1.5): shared token check for internal ops routes
// (email outbox worker + retention cleanup). Extracted from the outbox route
// so both endpoints fail closed identically.

const NO_STORE = { "cache-control": "no-store" };

function constantTimeEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) {
    // Compare against itself so the branch timing stays flat-ish; result is false.
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

export function workerErrorResponse(
  code: string,
  status: number,
  message: string,
): NextResponse {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: NO_STORE },
  );
}

/**
 * Returns an error response when the caller is not an authorized internal
 * worker (404 when EMAIL_WORKER_TOKEN is not configured, 401 on missing or
 * wrong x-worker-token); returns null when the request may proceed.
 */
export function authorizeInternalWorker(request: Request): NextResponse | null {
  const expected = process.env.EMAIL_WORKER_TOKEN?.trim();
  if (!expected) {
    return workerErrorResponse("NOT_FOUND", 404, "未找到该资源。");
  }
  const provided = request.headers.get("x-worker-token") ?? "";
  if (!provided || !constantTimeEquals(provided, expected)) {
    return workerErrorResponse(
      "WORKER_UNAUTHORIZED",
      401,
      "无权调用该内部接口。",
    );
  }
  return null;
}

export const INTERNAL_NO_STORE = NO_STORE;
