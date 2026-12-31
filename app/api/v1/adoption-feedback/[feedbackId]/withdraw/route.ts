import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { withdrawFeedback } from "@/modules/feedback/application/feedback-service";
import { feedbackWithdrawSchema } from "@/modules/feedback/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §2.4/§2.6): submitter-only withdraw with adoption re-evaluation.
export const POST = withApiHandler<{ feedbackId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, feedbackWithdrawSchema);
    const result = await withdrawFeedback(actor, params.feedbackId, input, {
      requestId,
    });
    return NextResponse.json(result);
  },
);
