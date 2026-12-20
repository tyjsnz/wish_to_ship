import type { Metadata } from "next";

import { PublicPlaceholder } from "@/components/layout/public-placeholder";

export const metadata: Metadata = { title: "已验证需求" };

export default function ValidatedPage() {
  return (
    <PublicPlaceholder
      eyebrow="Validated"
      title="已验证需求尚未开放"
      milestone="M3"
      description="只有经过人工确认、带有可解释证据的验证结果才会出现在这里；当前没有验证数据。"
    />
  );
}
