import type { Metadata } from "next";

import { PublicPlaceholder } from "@/components/layout/public-placeholder";

export const metadata: Metadata = { title: "已交付" };

export default function ShippedPage() {
  return (
    <PublicPlaceholder
      eyebrow="Shipped"
      title="交付案例尚未开放"
      milestone="M5"
      description="交付不等于采用；只有真实交付和授权试用反馈接入后，才会展示经过授权的公开案例。"
    />
  );
}
