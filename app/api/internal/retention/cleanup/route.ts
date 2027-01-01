import { NextResponse } from "next/server";

import {
  authorizeInternalWorker,
  INTERNAL_NO_STORE,
  workerErrorResponse,
} from "@/lib/http/worker-auth";
import { logger } from "@/lib/observability/logger";
import { runRetentionCleanup } from "@/modules/ops/retention-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2027-01-01 C-14 (ADR-0009 §1.5): token-protected retention cleanup endpoint.
// Not part of the public /api/v1 contract; shares EMAIL_WORKER_TOKEN with the
// email outbox worker route.

export async function POST(request: Request): Promise<Response> {
  const unauthorized = authorizeInternalWorker(request);
  if (unauthorized) return unauthorized;

  try {
    const result = await runRetentionCleanup();
    return NextResponse.json(result, {
      status: 200,
      headers: INTERNAL_NO_STORE,
    });
  } catch (error) {
    logger.error("retention_cleanup_failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return workerErrorResponse(
      "RETENTION_CLEANUP_UNAVAILABLE",
      503,
      "保留清理任务暂时无法执行，请稍后重试。",
    );
  }
}
