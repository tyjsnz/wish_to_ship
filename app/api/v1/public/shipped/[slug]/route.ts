import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { getPublicShippedBySlug } from "@/modules/feedback/application/shipped-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §4): public shipped case detail; non-public/non-adopted/missing -> 404.
export const GET = withApiHandler<{ slug: string }>(
  async (_request, { params }) => {
    const shippedCase = await getPublicShippedBySlug(params.slug);
    return NextResponse.json({ shippedCase });
  },
);
