import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { listWishStatusHistoryForActor } from "@/modules/wish/application/wish-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M3 (ADR-0005 §7.2): status transition history for authorized viewers.
export const GET = withApiHandler<{ wishId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const items = await listWishStatusHistoryForActor(actor, params.wishId);
    return NextResponse.json({ items });
  },
);
