import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { getBuildProjectForActor } from "@/modules/build/application/application-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M4 (ADR-0006 §4.4): project detail for its builder or the Wish manager; others 404.
export const GET = withApiHandler<{ projectId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const project = await getBuildProjectForActor(actor, params.projectId);
    return NextResponse.json({ project });
  },
);
