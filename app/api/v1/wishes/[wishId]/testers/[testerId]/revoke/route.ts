import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { revokeTester } from "@/modules/feedback/application/tester-service";
import { testerRevokeSchema } from "@/modules/feedback/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §2.3): manager-only soft revoke (idempotent; keeps history).
export const POST = withApiHandler<{ wishId: string; testerId: string }>(
  async (request, { params, requestId }) => {
    const actor = await requireActor();
    const input = await readValidatedJson(request, testerRevokeSchema);
    const result = await revokeTester(
      actor,
      params.wishId,
      params.testerId,
      input,
      { requestId },
    );
    return NextResponse.json(result);
  },
);
