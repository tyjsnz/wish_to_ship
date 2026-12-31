import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { reviewDelivery } from "@/modules/build/application/delivery-service";
import { deliveryReviewSchema } from "@/modules/build/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §3.2): manager-only delivery review (accept | request_changes).
export const POST = withApiHandler<{ deliveryId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, deliveryReviewSchema);
    const result = await reviewDelivery(actor, params.deliveryId, input, {
      requestId,
    });
    return NextResponse.json(result);
  },
);
