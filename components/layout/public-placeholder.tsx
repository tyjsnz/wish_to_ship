import Link from "next/link";
import { ArrowLeft, Clock3 } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { getActor } from "@/modules/auth/actor";

export async function PublicPlaceholder({
  eyebrow,
  title,
  milestone,
  description,
}: {
  eyebrow: string;
  title: string;
  milestone: string;
  description: string;
}) {
  const actor = await getActor();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />
      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-12 sm:px-7 sm:py-20"
      >
        <div className="max-w-3xl rounded-[24px] border border-line bg-white p-6 sm:p-10">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="green">{eyebrow}</Badge>
            <Badge variant="neutral">{milestone} 开放</Badge>
          </div>
          <h1 className="mt-5 text-3xl leading-tight font-bold tracking-[-0.03em] sm:text-4xl">
            {title}
          </h1>
          <p className="mt-4 text-[15px] leading-7 text-muted">{description}</p>
          <Notice className="mt-6" tone="info">
            <span className="flex items-start gap-2">
              <Clock3 aria-hidden="true" className="mt-1 shrink-0" size={17} />
              <span>
                当前里程碑：M4（Brief
                与公开建造机会）。此入口如实说明尚未开放的能力，不展示无后端支撑的按钮、虚构需求或演示市场数据。
              </span>
            </span>
          </Notice>
          <Link
            href="/"
            className={`${buttonVariants({ variant: "secondary" })} mt-7`}
          >
            <ArrowLeft aria-hidden="true" size={17} />
            返回首页
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
