import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { ProjectWorkbench } from "@/components/build/project-workbench";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { AppError } from "@/lib/http/errors";
import { getActor } from "@/modules/auth/actor";
import { getProjectWorkbenchForActor } from "@/modules/build/application/delivery-service";

export const metadata: Metadata = {
  title: "建造项目工作台",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function BuildProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const actor = await getActor();
  if (!actor) {
    redirect(
      `/sign-in?callbackUrl=${encodeURIComponent(`/builds/${projectId}`)}`,
    );
  }

  let view;
  try {
    view = await getProjectWorkbenchForActor(actor, projectId);
  } catch (error) {
    if (error instanceof AppError && error.code === "PROJECT_NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-10"
      >
        <Link
          href="/builds"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-green hover:underline"
        >
          <ArrowLeft aria-hidden="true" size={15} />
          返回我的承接
        </Link>
        <div className="mt-3">
          <ProjectWorkbench view={view} />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
