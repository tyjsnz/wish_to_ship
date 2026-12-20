import { NextResponse } from "next/server";

import { checkDatabase } from "@/lib/db/health";
import { AppError } from "@/lib/http/errors";
import { withApiHandler } from "@/lib/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  try {
    await checkDatabase();
  } catch {
    throw new AppError({
      code: "DATABASE_UNAVAILABLE",
      status: 503,
      message: "服务暂时不可用，请稍后重试。",
    });
  }

  return NextResponse.json(
    { status: "ok", checks: { database: "ok" } },
    { headers: { "cache-control": "no-store" } },
  );
});
