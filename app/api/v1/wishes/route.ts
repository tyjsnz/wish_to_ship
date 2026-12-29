import { NextResponse } from "next/server";

import { readValidatedJson } from "@/lib/http/body";
import { withApiHandler } from "@/lib/http/route";
import { parseInput } from "@/lib/http/validation";
import { requireActor } from "@/modules/auth/actor";
import { listWishesForActor } from "@/modules/wish/application/wish-queries";
import { createWish } from "@/modules/wish/application/wish-service";
import {
  privateWishQuerySchema,
  searchParamsToObject,
  wishCreateSchema,
} from "@/modules/wish/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-30 M2: authenticated wish list and creation.
export const GET = withApiHandler(async (request) => {
  const actor = await requireActor();
  const url = new URL(request.url);
  const query = parseInput(
    privateWishQuerySchema,
    searchParamsToObject(url.searchParams),
  );
  const result = await listWishesForActor(actor, query);
  return NextResponse.json(result);
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const actor = await requireActor();
  const input = await readValidatedJson(request, wishCreateSchema);
  const { wish, replayed } = await createWish(actor, input, {
    requestId,
    idempotencyKeyHeader: request.headers.get("idempotency-key"),
  });
  return NextResponse.json({ wish }, { status: replayed ? 200 : 201 });
});
