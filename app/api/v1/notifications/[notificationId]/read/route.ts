import { NextResponse } from "next/server";

import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { markNotificationRead } from "@/modules/notification/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M5 (ADR-0007 §5): mark one own notification as read (idempotent).
export const POST = withApiHandler<{ notificationId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const notification = await markNotificationRead(
      actor,
      params.notificationId,
    );
    return NextResponse.json({ notification });
  },
);
