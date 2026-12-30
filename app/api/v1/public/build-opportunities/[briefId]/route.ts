import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { getPublicOpportunityDetail } from "@/modules/brief/application/opportunity-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M4 (ADR-0006 §3): public opportunity detail; unpublished/invalid ids are identical 404.
export const GET = withApiHandler<{ briefId: string }>(
  async (_request, { params }) => {
    const opportunity = await getPublicOpportunityDetail(params.briefId);
    return NextResponse.json({ opportunity });
  },
);
