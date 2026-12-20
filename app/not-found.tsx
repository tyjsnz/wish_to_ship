import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-[1220px] flex-1 flex-col items-start justify-center px-4 py-20 sm:px-7"
      >
        <p className="font-mono text-sm font-semibold text-green">404</p>
        <h1 className="mt-4 text-4xl font-bold tracking-[-0.04em] sm:text-5xl">
          没有找到这个页面
        </h1>
        <p className="mt-4 max-w-[560px] text-[15px] leading-7 text-muted">
          链接可能已经失效，或者这个页面还没有开放。当前站点只提供工程基础阶段的首页。
        </p>
        <Link
          href="/"
          className={`${buttonVariants({ variant: "primary" })} mt-7`}
        >
          <ArrowLeft aria-hidden="true" size={17} />
          返回首页
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}
