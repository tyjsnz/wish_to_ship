import type { Metadata } from "next";

import { PublicPlaceholder } from "@/components/layout/public-placeholder";

export const metadata: Metadata = { title: "建造机会" };

export default function BuildOpportunitiesPage() {
  return (
    <PublicPlaceholder
      eyebrow="Build Opportunities"
      title="建造机会尚未开放"
      milestone="M4"
      description="只有需求拥有已确认、完整且允许公开的 Brief 后，才可能成为公开建造机会。"
    />
  );
}
