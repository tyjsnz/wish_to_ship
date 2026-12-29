import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { listActiveWishCategories } from "@/modules/wish/application/wish-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-30 M2: public reference category dictionary.
export const GET = withApiHandler(async () => {
  const items = await listActiveWishCategories();
  return NextResponse.json({ items });
});
