import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { getWishReadinessForActor } from "@/modules/wish/application/readiness-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M3 (ADR-0005 §6): ReadinessPolicy m3-v1 evaluation for authorized roles.
export const GET = withApiHandler<{ wishId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const readiness = await getWishReadinessForActor(actor, params.wishId);
    return NextResponse.json({ readiness });
  },
);
