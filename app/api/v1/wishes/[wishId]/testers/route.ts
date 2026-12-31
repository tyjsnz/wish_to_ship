import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import {
  authorizeTester,
  getTesterPanelForActor,
} from "@/modules/feedback/application/tester-service";
import { testerGrantSchema } from "@/modules/feedback/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §2.3): manager-only tester authorization panel and grant.
export const GET = withApiHandler<{ wishId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const panel = await getTesterPanelForActor(actor, params.wishId);
    return NextResponse.json(panel);
  },
);

export const POST = withApiHandler<{ wishId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, testerGrantSchema);
    const result = await authorizeTester(actor, params.wishId, input, {
      requestId,
    });
    return NextResponse.json(result, { status: 201 });
  },
);
