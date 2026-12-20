import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { parseInput } from "@/lib/http/validation";
import { requireActor } from "@/modules/auth/actor";
import {
  changeWorkspaceMemberRole,
  removeWorkspaceMember,
} from "@/modules/workspace/application/workspace-service";
import {
  memberActionInputSchema,
  updateMemberRoleInputSchema,
  uuidSchema,
} from "@/modules/workspace/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { slug: string; userId: string };

export const PATCH = withApiHandler<Context>(
  async (request, { requestId, params }) => {
    const actor = await requireActor();
    const targetUserId = parseInput(uuidSchema, params.userId);
    const input = await readValidatedJson(request, updateMemberRoleInputSchema);
    const member = await changeWorkspaceMemberRole(
      actor,
      params.slug,
      targetUserId,
      input,
      { requestId },
    );
    return NextResponse.json({ member });
  },
);

export const DELETE = withApiHandler<Context>(
  async (request, { requestId, params }) => {
    const actor = await requireActor();
    const targetUserId = parseInput(uuidSchema, params.userId);
    const input = await readValidatedJson(request, memberActionInputSchema);
    await removeWorkspaceMember(actor, params.slug, targetUserId, input, {
      requestId,
    });
    return NextResponse.json({ removed: true, userId: targetUserId });
  },
);
