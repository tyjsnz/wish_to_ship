import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { confirmBriefForActor } from "@/modules/brief/application/brief-service";
import { briefActionInputSchema } from "@/modules/brief/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M4 (ADR-0006 §1.5): confirm the current Brief version (completeness enforced).
export const POST = withApiHandler<{ wishId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    await readValidatedJson(request, briefActionInputSchema);
    const brief = await confirmBriefForActor(actor, params.wishId, {
      requestId,
    });
    return NextResponse.json({ brief });
  },
);
