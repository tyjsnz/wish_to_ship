import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { parseInput } from "@/lib/http/validation";
import { listPublicOpportunities } from "@/modules/brief/application/opportunity-queries";
import { opportunityQuerySchema } from "@/modules/brief/validation";
import { searchParamsToObject } from "@/modules/wish/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M4 (ADR-0006 §3, AT-014): anonymous public build opportunities.
export const GET = withApiHandler(async (request) => {
  const url = new URL(request.url);
  const query = parseInput(
    opportunityQuerySchema,
    searchParamsToObject(url.searchParams),
  );
  const result = await listPublicOpportunities(query);
  return NextResponse.json(result);
});
