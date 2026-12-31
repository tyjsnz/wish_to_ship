import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/ui/cn";
import {
  WORKSPACE_ROLE_LABELS,
  type WorkspaceRole,
} from "@/modules/access/policy";
import type { Actor } from "@/modules/auth/types";

const activeLinkClass =
  "border-green bg-white text-green shadow-[inset_0_-2px_0_var(--green)]";
const idleLinkClass =
  "border-transparent text-muted hover:border-line hover:bg-white/70 hover:text-ink";

export function WorkspaceShell({
  actor,
  workspace,
  currentRole,
  active,
  children,
}: {
  actor: Actor;
  workspace: { slug: string; name: string };
  currentRole: WorkspaceRole;
  active: "overview" | "members" | "wishes";
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-line bg-paper/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1220px] items-center gap-3 px-4 sm:px-7">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-green"
            aria-label="Wish to Ship 首页"
          >
            <span
              aria-hidden="true"
              className="grid size-8 place-items-center rounded-[10px] bg-green text-white"
            >
              <ArrowUpRight size={19} strokeWidth={2.4} />
            </span>
            <span className="hidden text-[17px] font-extrabold tracking-[-0.02em] sm:inline">
              Wish to Ship
            </span>
          </Link>
          <span aria-hidden="true" className="text-line">
            /
          </span>
          <Link
            href="/workspaces"
            className="rounded-md px-1.5 py-1 text-sm font-semibold text-muted hover:text-green"
          >
            工作区
          </Link>
          <span aria-hidden="true" className="text-muted">
            /
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-bold">
            {workspace.name}
          </span>
          <Badge variant="green" className="hidden sm:inline-flex">
            {WORKSPACE_ROLE_LABELS[currentRole]}
          </Badge>
          <span className="hidden max-w-32 truncate text-sm text-muted lg:inline">
            {actor.displayName}
          </span>
          <SignOutButton compact label="退出" />
        </div>
        <div className="border-t border-line bg-white/55">
          <nav
            aria-label="工作区导航"
            className="mx-auto flex max-w-[1220px] items-center gap-1 overflow-x-auto px-2 sm:px-5"
          >
            <Link
              href={`/workspaces/${workspace.slug}`}
              aria-current={active === "overview" ? "page" : undefined}
              className={cn(
                "flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-semibold transition-colors",
                active === "overview" ? activeLinkClass : idleLinkClass,
              )}
            >
              概览
            </Link>
            <Link
              href={`/workspaces/${workspace.slug}/members`}
              aria-current={active === "members" ? "page" : undefined}
              className={cn(
                "flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-semibold transition-colors",
                active === "members" ? activeLinkClass : idleLinkClass,
              )}
            >
              成员
            </Link>
            <Link
              href={`/wishes?workspaceSlug=${encodeURIComponent(workspace.slug)}`}
              aria-current={active === "wishes" ? "page" : undefined}
              className={cn(
                "flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-semibold transition-colors",
                active === "wishes" ? activeLinkClass : idleLinkClass,
              )}
            >
              需求
            </Link>
            <Link
              href="/builds"
              className="flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-3 text-sm font-semibold text-muted transition-colors hover:bg-green-soft hover:text-green"
            >
              我的承接
            </Link>
            <Link
              href="/build-opportunities"
              className="flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-3 text-sm font-semibold text-muted transition-colors hover:bg-green-soft hover:text-green"
            >
              建造机会
            </Link>
            <Link
              href="/notifications"
              className="flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-3 text-sm font-semibold text-muted transition-colors hover:bg-green-soft hover:text-green"
            >
              通知
            </Link>
            <Link
              href="/shipped"
              className="flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-3 text-sm font-semibold text-muted transition-colors hover:bg-green-soft hover:text-green"
            >
              已交付案例
            </Link>
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-10"
      >
        {children}
      </main>
    </div>
  );
}
