import type { Metadata } from "next";

import { PublicPlaceholder } from "@/components/layout/public-placeholder";

export const metadata: Metadata = { title: "发现需求" };

export default function DiscoverPage() {
  return (
    <PublicPlaceholder
      eyebrow="Discover"
      title="公开需求市场尚未开放"
      milestone="M2"
      description="公开需求列表、关键词搜索、类别与状态筛选将在 M2 接入真实 PostgreSQL 数据后开放。"
    />
  );
}
