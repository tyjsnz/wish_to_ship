import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { parseInput } from "@/lib/http/validation";
import { listPublicWishes } from "@/modules/wish/application/wish-queries";
import {
  publicWishQuerySchema,
  searchParamsToObject,
} from "@/modules/wish/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-30 M2: anonymous public discovery endpoint.
export const GET = withApiHandler(async (request) => {
  const url = new URL(request.url);
  const query = parseInput(
    publicWishQuerySchema,
    searchParamsToObject(url.searchParams),
  );
  const result = await listPublicWishes(query);
  return NextResponse.json(result);
});
