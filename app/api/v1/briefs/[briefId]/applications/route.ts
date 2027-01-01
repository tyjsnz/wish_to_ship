import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { listApplicationsForBriefActor } from "@/modules/build/application/application-service";
import { applyToBrief } from "@/modules/build/application/application-service";
import { buildApplicationCreateSchema } from "@/modules/build/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M4 (ADR-0006 §4): GET is manager-only application review; POST is a logged-in builder application.
export const GET = withApiHandler<{ briefId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const result = await listApplicationsForBriefActor(actor, params.briefId);
    return NextResponse.json(result);
  },
);

export const POST = withApiHandler<{ briefId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(
      request,
      buildApplicationCreateSchema,
    );
    const result = await applyToBrief(actor, params.briefId, input, {
      requestId,
      idempotencyKeyHeader: request.headers.get("idempotency-key"),
    });
    return NextResponse.json(result, { status: 201 });
  },
);
