import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { NotificationList } from "@/components/notifications/notification-list";
import { getActor } from "@/modules/auth/actor";
import { listNotificationsForActor } from "@/modules/notification/service";

export const metadata: Metadata = {
  title: "站内通知",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const actor = await getActor();
  if (!actor) {
    redirect(`/sign-in?callbackUrl=${encodeURIComponent("/notifications")}`);
  }
  const result = await listNotificationsForActor(actor);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[900px] flex-1 px-4 py-8 sm:px-7 sm:py-10"
      >
        <NotificationList
          items={result.items}
          unreadCount={result.unreadCount}
        />
      </main>

      <SiteFooter />
    </div>
  );
}
