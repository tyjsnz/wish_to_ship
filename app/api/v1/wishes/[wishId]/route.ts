import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { getPrivateWishForActor } from "@/modules/wish/application/wish-queries";
import { updateWishContent } from "@/modules/wish/application/wish-service";
import { wishUpdateSchema } from "@/modules/wish/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-30 M2: authorized private detail and strict content-only PATCH.
export const GET = withApiHandler<{ wishId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const wish = await getPrivateWishForActor(actor, params.wishId);
    return NextResponse.json({ wish });
  },
);

export const PATCH = withApiHandler<{ wishId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, wishUpdateSchema);
    const wish = await updateWishContent(actor, params.wishId, input, {
      requestId,
    });
    return NextResponse.json({ wish });
  },
);
