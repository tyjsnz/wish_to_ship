import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { getPublicWishBySlug } from "@/modules/wish/application/wish-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-30 M2: public detail by opaque slug; private/archived/missing -> identical 404.
export const GET = withApiHandler<{ slug: string }>(
  async (_request, { params }) => {
    const wish = await getPublicWishBySlug(params.slug);
    return NextResponse.json({ wish });
  },
);
