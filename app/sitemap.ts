import type { MetadataRoute } from "next";

import { getAppUrl } from "@/lib/config/site";
import { getPrismaClient } from "@/lib/db/prisma";

// 2027-01-01 M6 (ADR-0008 §1.4): public-only sitemap. Never list private
// workspaces, private Wishes, notifications, Brief drafts, deliveries or emails.
export const dynamic = "force-dynamic";

const PUBLIC_STATIC_PATHS: Array<{
  path: string;
  priority: number;
  changeFrequency: "daily" | "weekly";
}> = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/discover", priority: 0.8, changeFrequency: "daily" },
  { path: "/validated", priority: 0.7, changeFrequency: "daily" },
  { path: "/build-opportunities", priority: 0.8, changeFrequency: "daily" },
  { path: "/shipped", priority: 0.7, changeFrequency: "daily" },
  // 2027-01-02: public in-site user guide.
  { path: "/help", priority: 0.5, changeFrequency: "weekly" as const },
  // 2027-01-01 C-14 (ADR-0009 §1.2): public legal pages.
  { path: "/privacy", priority: 0.4, changeFrequency: "weekly" as const },
  { path: "/terms", priority: 0.4, changeFrequency: "weekly" as const },
  { path: "/guidelines", priority: 0.4, changeFrequency: "weekly" as const },
];

const PER_SECTION_LIMIT = 5000;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getAppUrl();
  const staticEntries: MetadataRoute.Sitemap = PUBLIC_STATIC_PATHS.map(
    (entry) => ({
      url: `${baseUrl}${entry.path === "/" ? "" : entry.path}`,
      changeFrequency: entry.changeFrequency,
      priority: entry.priority,
    }),
  );

  try {
    const prisma = getPrismaClient();
    const [publicWishes, publishedBriefs, shippedCases] = await Promise.all([
      prisma.wish.findMany({
        where: { visibility: "public", archivedAt: null },
        select: { slug: true, updatedAt: true },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: PER_SECTION_LIMIT,
      }),
      prisma.brief.findMany({
        where: {
          status: "published",
          visibility: "public",
          confirmedAt: { not: null },
          wish: {
            visibility: "public",
            status: "build_ready",
            archivedAt: null,
          },
        },
        select: {
          id: true,
          updatedAt: true,
          currentVersion: true,
          confirmedVersion: true,
        },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: PER_SECTION_LIMIT,
      }),
      prisma.wish.findMany({
        where: {
          status: "adopted",
          visibility: "public",
          archivedAt: null,
          publicConsentAt: { not: null },
        },
        select: { slug: true, updatedAt: true },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: PER_SECTION_LIMIT,
      }),
    ]);

    return [
      ...staticEntries,
      ...publicWishes.map((wish) => ({
        url: `${baseUrl}/wishes/${wish.slug}`,
        lastModified: wish.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.6,
      })),
      ...publishedBriefs
        .filter((brief) => brief.confirmedVersion === brief.currentVersion)
        .map((brief) => ({
          url: `${baseUrl}/build-opportunities/${brief.id}`,
          lastModified: brief.updatedAt,
          changeFrequency: "weekly" as const,
          priority: 0.6,
        })),
      ...shippedCases.map((wish) => ({
        url: `${baseUrl}/shipped/${wish.slug}`,
        lastModified: wish.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.6,
      })),
    ];
  } catch {
    // Sitemap is best-effort; keep static public entries if the database is down.
    return staticEntries;
  }
}
