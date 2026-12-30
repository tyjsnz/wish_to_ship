import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { decideApplication } from "@/modules/build/application/application-service";
import { applicationDecisionSchema } from "@/modules/build/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M4 (ADR-0006 §4.3): Wish manager accepts/rejects a pending application.
export const POST = withApiHandler<{
  briefId: string;
  applicationId: string;
}>(async (request, { params, requestId }) => {
  const actor = await requireActor();
  const input = await readValidatedJson(request, applicationDecisionSchema);
  const result = await decideApplication(
    actor,
    params.briefId,
    params.applicationId,
    input,
    { requestId },
  );
  return NextResponse.json(result);
});
