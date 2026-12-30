import { withApiHandler } from "@/lib/http/route";
import { requireActor } from "@/modules/auth/actor";
import { exportBriefMarkdownForActor } from "@/modules/brief/application/brief-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-12-31 M4 (ADR-0006 §1.7, AT-013): manager-only Markdown export without private data.
export const GET = withApiHandler<{ wishId: string }>(
  async (_request, { params }) => {
    const actor = await requireActor();
    const { markdown, filename } = await exportBriefMarkdownForActor(
      actor,
      params.wishId,
    );
    return new Response(markdown, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  },
);
