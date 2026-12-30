import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { verifyEvidence } from "@/modules/evidence/application/evidence-service";
import { evidenceVerificationInputSchema } from "@/modules/evidence/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M3 (ADR-0005 §4.1): verification / rejection / reset of an evidence item.
export const POST = withApiHandler<{
  wishId: string;
  evidenceId: string;
}>(async (request, { params, requestId }) => {
  const actor = await requireActor();
  const input = await readValidatedJson(
    request,
    evidenceVerificationInputSchema,
  );
  const evidence = await verifyEvidence(
    actor,
    params.wishId,
    params.evidenceId,
    input,
    { requestId },
  );
  return NextResponse.json({ evidence });
});
