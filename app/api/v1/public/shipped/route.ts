import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { parseInput } from "@/lib/http/validation";
import { listPublicShipped } from "@/modules/feedback/application/shipped-service";
import { shippedQuerySchema } from "@/modules/feedback/validation";
import { searchParamsToObject } from "@/modules/wish/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §4): anonymous public shipped case list (adopted + public + live only).
export const GET = withApiHandler(async (request) => {
  const url = new URL(request.url);
  const query = parseInput(
    shippedQuerySchema,
    searchParamsToObject(url.searchParams),
  );
  const result = await listPublicShipped(query);
  return NextResponse.json(result);
});
