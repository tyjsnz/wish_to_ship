import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";

const sectionLinks = [
  { href: "/#how-it-works", label: "闭环" },
  { href: "/#current-stage", label: "当前进展" },
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-[72px] max-w-[1220px] items-center justify-between gap-4 px-4 sm:px-7">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-green"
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
          className="hidden items-center gap-1 md:flex"
        >
          {sectionLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-muted transition-colors hover:bg-green-soft hover:text-green"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <Badge variant="green" className="hidden sm:inline-flex">
          建设中 · 工程基础
        </Badge>
      </div>
    </header>
  );
}
