import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { listMyProjectsForActor } from "@/modules/build/application/application-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M4 (ADR-0006 §4.4): projects where the current user is the builder.
export const GET = withApiHandler(async () => {
  const actor = await requireActor();
  const result = await listMyProjectsForActor(actor);
  return NextResponse.json(result);
});
