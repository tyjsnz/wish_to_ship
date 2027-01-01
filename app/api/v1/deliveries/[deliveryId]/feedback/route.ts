import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import {
  listFeedbackForDeliveryActor,
  submitFeedback,
} from "@/modules/feedback/application/feedback-service";
import { feedbackCreateSchema } from "@/modules/feedback/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §2.4): trial feedback for a delivery (owner or authorized tester).
export const GET = withApiHandler<{ deliveryId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const result = await listFeedbackForDeliveryActor(actor, params.deliveryId);
    return NextResponse.json(result);
  },
);

export const POST = withApiHandler<{ deliveryId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, feedbackCreateSchema);
    const result = await submitFeedback(actor, params.deliveryId, input, {
      requestId,
      idempotencyKeyHeader: request.headers.get("idempotency-key"),
    });
    return NextResponse.json(result, { status: 201 });
  },
);
