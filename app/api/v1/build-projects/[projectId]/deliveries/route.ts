import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import {
  listDeliveriesForProjectActor,
  submitDelivery,
} from "@/modules/build/application/delivery-service";
import { deliveryInputSchema } from "@/modules/build/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §3.1): builder-only delivery submission with acceptance checklist.
export const GET = withApiHandler<{ projectId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const result = await listDeliveriesForProjectActor(actor, params.projectId);
    return NextResponse.json(result);
  },
);

export const POST = withApiHandler<{ projectId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, deliveryInputSchema);
    const result = await submitDelivery(actor, params.projectId, input, {
      requestId,
      idempotencyKeyHeader: request.headers.get("idempotency-key"),
    });
    return NextResponse.json(result, { status: 201 });
  },
);
