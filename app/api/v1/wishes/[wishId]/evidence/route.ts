import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { listEvidenceForActor } from "@/modules/evidence/application/evidence-queries";
import { createEvidence } from "@/modules/evidence/application/evidence-service";
import { evidenceCreateSchema } from "@/modules/evidence/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M3 (ADR-0005 §2/§7): authorized evidence list and idempotent creation.
export const GET = withApiHandler<{ wishId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const items = await listEvidenceForActor(actor, params.wishId);
    return NextResponse.json({ items });
  },
);

export const POST = withApiHandler<{ wishId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, evidenceCreateSchema);
    const { evidence, replayed } = await createEvidence(
      actor,
      params.wishId,
      input,
      {
        requestId,
        idempotencyKeyHeader: request.headers.get("idempotency-key"),
      },
    );
    return NextResponse.json({ evidence }, { status: replayed ? 200 : 201 });
  },
);
