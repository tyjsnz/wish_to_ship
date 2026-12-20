import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Actor } from "@/modules/auth/types";

const publicLinks = [
  { href: "/discover", label: "发现需求" },
  { href: "/validated", label: "已验证" },
  { href: "/build-opportunities", label: "建造机会" },
  { href: "/shipped", label: "已交付" },
  { href: "/submit", label: "提交问题" },
] as const;

export function SiteHeader({ actor = null }: { actor?: Actor | null }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-[72px] max-w-[1220px] items-center justify-between gap-3 px-4 sm:px-7">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-green"
          aria-label="Wish to Ship 首页"
        >
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-green text-white"
          >
            <ArrowUpRight size={19} strokeWidth={2.4} />
          </span>
          <span className="leading-none">
            <span className="block text-[17px] font-extrabold tracking-[-0.02em]">
              Wish to Ship
            </span>
            <span className="mt-1 hidden text-[9px] font-semibold tracking-[0.14em] text-muted sm:block">
              FROM PROBLEM TO PRODUCT
            </span>
          </span>
        </Link>

        <nav
          aria-label="页面导航"
          className="hidden items-center gap-0.5 lg:flex"
        >
          {publicLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg px-2.5 py-2 text-sm font-semibold whitespace-nowrap text-muted transition-colors hover:bg-green-soft hover:text-green"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          {actor ? (
            <>
              <Link
                href="/workspaces"
                className={`${buttonVariants({ variant: "secondary" })} min-h-10 px-3 whitespace-nowrap`}
              >
                我的工作区
              </Link>
              <span className="hidden max-w-32 truncate text-sm font-semibold text-muted lg:inline">
                {actor.displayName}
              </span>
              <SignOutButton compact label="退出" />
            </>
          ) : (
            <Link
              href="/sign-in"
              className={`${buttonVariants({ variant: "primary" })} min-h-10 whitespace-nowrap`}
            >
              登录
            </Link>
          )}
          <Badge
            variant="green"
            className="ml-1 hidden whitespace-nowrap xl:inline-flex"
          >
            M1 · 身份与工作区
          </Badge>
        </div>
      </div>
    </header>
  );
}
