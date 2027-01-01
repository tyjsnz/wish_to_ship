import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { accountDeleteInputSchema } from "@/modules/account/validation";
import { deleteAccount } from "@/modules/account/deletion-service";
import { requireActor } from "@/modules/auth/actor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2027-01-01 C-14 (ADR-0009 §1.4): self-service account deletion (anonymization).
export const POST = withApiHandler(async (request, { requestId }) => {
  const actor = await requireActor();
  const input = await readValidatedJson(request, accountDeleteInputSchema);
  const result = await deleteAccount(actor, input, { requestId });
  return NextResponse.json(result);
});
