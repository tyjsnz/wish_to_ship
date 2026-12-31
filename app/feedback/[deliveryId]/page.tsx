import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { DeliveryFeedbackPanel } from "@/components/feedback/delivery-feedback-panel";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { AppError } from "@/lib/http/errors";
import { getActor } from "@/modules/auth/actor";
import { getDeliveryFeedbackViewForActor } from "@/modules/feedback/application/feedback-service";

export const metadata: Metadata = {
  title: "交付试用与反馈",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function DeliveryFeedbackPage({
  params,
}: {
  params: Promise<{ deliveryId: string }>;
}) {
  const { deliveryId } = await params;
  const actor = await getActor();
  if (!actor) {
    redirect(
      `/sign-in?callbackUrl=${encodeURIComponent(`/feedback/${deliveryId}`)}`,
    );
  }

  let view;
  try {
    view = await getDeliveryFeedbackViewForActor(actor, deliveryId);
  } catch (error) {
    if (error instanceof AppError && error.code === "DELIVERY_NOT_FOUND") {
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
          href={`/builds/${view.project.id}`}
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-green hover:underline"
        >
          <ArrowLeft aria-hidden="true" size={15} />
          返回项目工作台
        </Link>
        <div className="mt-3">
          <DeliveryFeedbackPanel view={view} />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
