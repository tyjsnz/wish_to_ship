import type { Metadata } from "next";

import { PublicPlaceholder } from "@/components/layout/public-placeholder";

export const metadata: Metadata = { title: "提交问题" };

export default function SubmitPage() {
  return (
    <PublicPlaceholder
      eyebrow="Submit a Problem"
      title="提交需求将在下一里程碑开放"
      milestone="M2"
      description="需求表单、公开/私有选择、必填校验与公开预览属于 M2，本阶段不提供没有持久化的提交入口。"
    />
  );
}
