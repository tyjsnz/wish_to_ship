import { NextResponse } from "next/server";

import { readJsonBody } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { parseInput } from "@/lib/http/validation";
import { requireActor } from "@/modules/auth/actor";
import { revokeWorkspaceInvitation } from "@/modules/workspace/application/invitation-service";
import { uuidSchema } from "@/modules/workspace/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiHandler<{ slug: string; invitationId: string }>(
  async (request, { requestId, params }) => {
    const actor = await requireActor();
    const invitationId = parseInput(uuidSchema, params.invitationId);
    await readJsonBody(request);
    await revokeWorkspaceInvitation(actor, params.slug, invitationId, {
      requestId,
    });
    return NextResponse.json({ revoked: true, invitationId });
  },
);
