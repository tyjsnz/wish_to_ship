import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { exportAccountData } from "@/modules/account/export-service";
import { requireActor } from "@/modules/auth/actor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2027-01-01 C-14 (ADR-0009 §1.3): download the signed-in actor's own data as JSON.
export const GET = withApiHandler(async (_request, { requestId }) => {
  const actor = await requireActor();
  const data = await exportAccountData(actor, { requestId });
  const filename = `wish-to-ship-export-${data.exportedAt.slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
});
