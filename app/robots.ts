import type { MetadataRoute } from "next";

import { getAppUrl } from "@/lib/config/site";

// 2027-01-01 M6 (ADR-0008 §1.4): dynamic robots.txt derived from APP_URL.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const appUrl = getAppUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/workspaces",
          "/notifications",
          "/moderation",
          "/builds",
          "/feedback",
          "/submit",
          "/sign-in",
          "/invitations",
          "/wishes/edit/",
        ],
      },
    ],
    sitemap: `${appUrl}/sitemap.xml`,
    host: appUrl,
  };
}
