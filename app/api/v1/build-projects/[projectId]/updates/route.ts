import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import {
  addBuildUpdate,
  listBuildUpdatesForProjectActor,
} from "@/modules/build/application/delivery-service";
import { buildUpdateCreateSchema } from "@/modules/build/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §3.5): builder progress updates; readable by builder and Wish manager.
export const GET = withApiHandler<{ projectId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const result = await listBuildUpdatesForProjectActor(
      actor,
      params.projectId,
    );
    return NextResponse.json(result);
  },
);

export const POST = withApiHandler<{ projectId: string }>(
  async (request, { params }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, buildUpdateCreateSchema);
    const result = await addBuildUpdate(actor, params.projectId, input);
    return NextResponse.json(result, { status: 201 });
  },
);
