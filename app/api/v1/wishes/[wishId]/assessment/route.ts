import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { listAssessmentsForActor } from "@/modules/assessment/application/assessment-queries";
import { createAssessment } from "@/modules/assessment/application/assessment-service";
import { assessmentCreateSchema } from "@/modules/assessment/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M3 (ADR-0005 §5): transparent versioned five-dimension assessments.
export const GET = withApiHandler<{ wishId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const items = await listAssessmentsForActor(actor, params.wishId);
    return NextResponse.json({ items });
  },
);

export const POST = withApiHandler<{ wishId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, assessmentCreateSchema);
    const assessment = await createAssessment(actor, params.wishId, input, {
      requestId,
    });
    return NextResponse.json({ assessment }, { status: 201 });
  },
);
