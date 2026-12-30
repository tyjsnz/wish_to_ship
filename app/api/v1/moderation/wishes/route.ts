import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { parseInput } from "@/lib/http/validation";
import { requireActor } from "@/modules/auth/actor";
import { listModerationWishesForModerator } from "@/modules/wish/application/moderation-queries";
import {
  moderationWishQuerySchema,
  searchParamsToObject,
} from "@/modules/wish/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M3 (ADR-0005 §4.5): platform Moderator public-only moderation queue.
export const GET = withApiHandler(async (request) => {
  const actor = await requireActor();
  const url = new URL(request.url);
  const query = parseInput(
    moderationWishQuerySchema,
    searchParamsToObject(url.searchParams),
  );
  const result = await listModerationWishesForModerator(actor, query);
  return NextResponse.json(result);
});
