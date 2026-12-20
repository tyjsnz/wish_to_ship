import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import {
  createWorkspace,
  listWorkspacesForActor,
} from "@/modules/workspace/application/workspace-service";
import { createWorkspaceInputSchema } from "@/modules/workspace/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  const actor = await requireActor();
  const workspaces = await listWorkspacesForActor(actor);
  return NextResponse.json({ items: workspaces });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const actor = await requireActor();
  const input = await readValidatedJson(request, createWorkspaceInputSchema);
  const workspace = await createWorkspace(actor, input, { requestId });
  return NextResponse.json({ workspace }, { status: 201 });
});
