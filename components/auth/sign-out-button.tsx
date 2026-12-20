"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/ui/cn";

export function SignOutButton({
  redirectTo = "/",
  label = "退出登录",
  compact = false,
  className,
}: {
  redirectTo?: string;
  label?: string;
  compact?: boolean;
  className?: string;
}) {
  const [pending, setPending] = useState(false);

  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await signOut({ redirectTo });
        } catch {
          setPending(false);
        }
      }}
      className={cn(
        buttonVariants({ variant: "ghost", size: "default" }),
        compact && "min-h-10 px-3",
        className,
      )}
    >
      <LogOut aria-hidden="true" size={16} />
      {pending ? "退出中…" : label}
    </button>
  );
}
