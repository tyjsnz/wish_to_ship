import type { ReactNode } from "react";

import { cn } from "@/lib/ui/cn";

export function Notice({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "success" | "error" | "warning";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-xl border px-4 py-3 text-sm leading-6",
        tone === "info" && "border-line bg-blue text-ink",
        tone === "success" && "border-green/20 bg-green-soft text-green",
        tone === "warning" && "border-amber/80 bg-amber text-ink",
        tone === "error" && "border-red-200 bg-red-50 text-red-800",
        className,
      )}
    >
      {children}
    </div>
  );
}
