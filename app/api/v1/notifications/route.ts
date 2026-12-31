import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { listNotificationsForActor } from "@/modules/notification/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §5): the signed-in actor's in-app notifications.
export const GET = withApiHandler(async () => {
  const actor = await requireActor();
  const result = await listNotificationsForActor(actor);
  return NextResponse.json(result);
});
