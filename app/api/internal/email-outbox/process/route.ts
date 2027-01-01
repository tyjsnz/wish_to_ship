import { NextResponse } from "next/server";

import {
  authorizeInternalWorker,
  INTERNAL_NO_STORE,
  workerErrorResponse,
} from "@/lib/http/worker-auth";
import { logger } from "@/lib/observability/logger";
import { processEmailOutbox } from "@/modules/notification/outbox-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2027-01-01 M6 (ADR-0008 §1.1): token-protected worker endpoint for the
// notification email outbox. Not part of the public /api/v1 contract.
// 2027-01-01 C-14: token check shared with the retention cleanup route.

export async function POST(request: Request): Promise<Response> {
  const unauthorized = authorizeInternalWorker(request);
  if (unauthorized) return unauthorized;

  try {
    const result = await processEmailOutbox();
    return NextResponse.json(result, {
      status: 200,
      headers: INTERNAL_NO_STORE,
    });
  } catch (error) {
    logger.error("email_outbox_process_failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return workerErrorResponse(
      "EMAIL_OUTBOX_UNAVAILABLE",
      503,
      "邮件队列暂时无法处理，请检查邮件服务配置。",
    );
  }
}
