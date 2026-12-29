import { EyeOff, Globe2 } from "lucide-react";

import { Notice } from "@/components/ui/notice";
import type { WishVisibility } from "@/modules/wish/constants";

// 2026-12-30 M2 (UI_DESIGN §5): PrivacyNotice sits directly beside visibility controls.

export function PrivacyNotice({
  visibility,
  workspaceName = null,
}: {
  visibility: WishVisibility;
  workspaceName?: string | null;
}) {
  if (visibility === "public") {
    return (
      <Notice tone="warning" className="border-amber/80">
        <p className="flex items-center gap-2 font-bold">
          <Globe2
            aria-hidden="true"
            size={16}
            className="shrink-0 text-green"
          />
          公开后任何人（包括未登录访客）都能看到右侧预览的全部字段
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 sm:text-sm sm:leading-6">
          <li>
            公开内容：标题、问题描述、目标用户、使用场景、当前解决办法、期望结果、影响说明、类别、标签与发生频率。
          </li>
          <li>
            不会公开：你的账号邮箱、联系方式、用户
            ID、私有工作区名称与成员信息。平台也不会因公开需求自动向建造者分享联系方式。
          </li>
          <li>
            请自行检查正文中不要粘贴真实客户姓名、邮箱、电话、内部数据或未脱敏样本。随时可改回私有，撤回后公开链接立即失效（返回
            404）。
          </li>
        </ul>
      </Notice>
    );
  }

  return (
    <Notice tone="info">
      <p className="flex items-center gap-2 font-bold">
        <EyeOff aria-hidden="true" size={16} className="shrink-0 text-green" />
        私有需求不会出现在公开市场，也不会被搜索引擎收录
      </p>
      <p className="mt-2 text-xs leading-5 sm:text-sm sm:leading-6">
        {workspaceName
          ? `仅该工作区「${workspaceName}」的当前有效成员可查看；只有创建者本人或工作区 Owner / Admin 可以修改内容、调整可见性或归档（归档仅限“已提交”状态）。`
          : "仅你本人可查看、编辑、调整可见性或归档（归档仅限“已提交”状态）。其他用户即使知道链接也会收到统一的 404。"}
        之后若改为公开，需要重新勾选公开授权确认。
      </p>
    </Notice>
  );
}
