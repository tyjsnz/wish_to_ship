import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import {
  getBriefForActor,
  upsertBriefForActor,
} from "@/modules/brief/application/brief-service";
import { briefContentSchema } from "@/modules/brief/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M4 (ADR-0006 §1): manager-only Brief draft read/save.
export const GET = withApiHandler<{ wishId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const brief = await getBriefForActor(actor, params.wishId);
    return NextResponse.json({ brief });
  },
);

export const PUT = withApiHandler<{ wishId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, briefContentSchema);
    const brief = await upsertBriefForActor(actor, params.wishId, input, {
      requestId,
    });
    return NextResponse.json({ brief });
  },
);
