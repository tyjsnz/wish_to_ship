import { NextResponse } from "next/server";

import { readJsonBody } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { acceptWorkspaceInvitation } from "@/modules/workspace/application/invitation-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiHandler<{ token: string }>(
  async (request, { requestId, params }) => {
    const actor = await requireActor();
    await readJsonBody(request);
    const accepted = await acceptWorkspaceInvitation(actor, params.token, {
      requestId,
    });
    return NextResponse.json({ accepted });
  },
);
