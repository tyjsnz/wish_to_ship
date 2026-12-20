import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { createWorkspaceInvitation } from "@/modules/workspace/application/invitation-service";
import { inviteMemberInputSchema } from "@/modules/workspace/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiHandler<{ slug: string }>(
  async (request, { requestId, params }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, inviteMemberInputSchema);
    const invitation = await createWorkspaceInvitation(
      actor,
      params.slug,
      input,
      { requestId },
    );
    return NextResponse.json({ invitation }, { status: 201 });
  },
);
