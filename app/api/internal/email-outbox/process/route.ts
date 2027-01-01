import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { logger } from "@/lib/observability/logger";
import { processEmailOutbox } from "@/modules/notification/outbox-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2027-01-01 M6 (ADR-0008 §1.1): token-protected worker endpoint for the
// notification email outbox. Not part of the public /api/v1 contract.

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

function errorResponse(code: string, status: number, message: string) {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: NO_STORE },
  );
}

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.EMAIL_WORKER_TOKEN?.trim();
  if (!expected) {
    return errorResponse("NOT_FOUND", 404, "未找到该资源。");
  }
  const provided = request.headers.get("x-worker-token") ?? "";
  if (!provided || !constantTimeEquals(provided, expected)) {
    return errorResponse("WORKER_UNAUTHORIZED", 401, "无权调用该内部接口。");
  }

  try {
    const result = await processEmailOutbox();
    return NextResponse.json(result, { status: 200, headers: NO_STORE });
  } catch (error) {
    logger.error("email_outbox_process_failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return errorResponse(
      "EMAIL_OUTBOX_UNAVAILABLE",
      503,
      "邮件队列暂时无法处理，请检查邮件服务配置。",
    );
  }
}
