import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { getWorkspaceOverview } from "@/modules/workspace/application/workspace-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler<{ slug: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const overview = await getWorkspaceOverview(actor, params.slug);
    return NextResponse.json(overview);
  },
);
