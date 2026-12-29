import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/ui/cn";
import { WISH_STATUS_LABELS, type WishStatus } from "@/modules/wish/constants";

// 2026-12-30 M2: shared status label/color mapping (single source of truth).

const STATUS_TONE_CLASS: Record<WishStatus, string> = {
  draft: "bg-paper text-muted border border-line",
  submitted: "bg-green-soft text-green",
  triage: "bg-amber text-ink",
  needs_info: "bg-amber text-ink",
  validating: "bg-blue text-ink",
  validated: "bg-lime text-hero",
  brief_draft: "bg-blue text-ink",
  build_ready: "bg-lime text-hero",
  building: "bg-blue text-ink",
  shipped: "bg-green-soft text-green",
  adopted: "bg-lime text-hero",
  not_now: "bg-paper text-muted border border-line",
  archived: "bg-paper text-muted border border-line",
};

export function StatusPill({
  status,
  className,
}: {
  status: WishStatus;
  className?: string;
}) {
  return (
    <Badge
      variant="neutral"
      className={cn("border-0", STATUS_TONE_CLASS[status], className)}
    >
      {WISH_STATUS_LABELS[status]}
    </Badge>
  );
}
