import type { PublicEvidenceSummary } from "@/modules/wish/dto";
import type { BriefContentDto } from "./dto";

// 2026-12-31 M4 (ADR-0006 §1.7, AT-013): deterministic Markdown export.
// Only public/shareable fields: no emails, user IDs, workspace IDs or private evidence bodies.

export interface BriefMarkdownInput {
  publicRef: string;
  briefTitle: string;
  version: number;
  statusLabel: string;
  confirmedAt: string | null;
  generatedAt: string;
  content: BriefContentDto;
  evidenceSummary: PublicEvidenceSummary;
}

function bulletList(items: readonly string[]): string {
  if (items.length === 0) return "（未填写）";
  return items.map((item) => `- ${item}`).join("\n");
}

export function renderBriefMarkdown(input: BriefMarkdownInput): string {
  const { content, evidenceSummary: e } = input;
  const lines: string[] = [];

  lines.push(`# ${input.briefTitle}`);
  lines.push("");
  lines.push(`- 需求编号：${input.publicRef}`);
  lines.push(`- Brief 版本：v${input.version}`);
  lines.push(`- 状态：${input.statusLabel}`);
  lines.push(`- 版本确认时间：${input.confirmedAt ?? "尚未确认"}`);
  lines.push(`- 导出时间：${input.generatedAt}`);
  lines.push("");

  lines.push("## 问题与背景");
  lines.push("");
  lines.push(content.problemContext || "（未填写）");
  lines.push("");

  lines.push("## 目标用户");
  lines.push("");
  lines.push(content.targetUsers || "（未填写）");
  lines.push("");

  lines.push("## 目标与成功定义");
  lines.push("");
  lines.push(content.goals || "（未填写）");
  lines.push("");

  lines.push("## MVP 范围");
  lines.push("");
  lines.push(bulletList(content.mvpScope));
  lines.push("");

  lines.push("## 非目标");
  lines.push("");
  lines.push(bulletList(content.nonGoals));
  lines.push("");

  lines.push("## 用户场景");
  lines.push("");
  lines.push(bulletList(content.userScenarios));
  lines.push("");

  lines.push("## 功能需求");
  lines.push("");
  lines.push(bulletList(content.functionalRequirements));
  lines.push("");

  lines.push("## 验收标准（Given / When / Then）");
  lines.push("");
  if (content.acceptanceCriteria.length === 0) {
    lines.push("（未填写）");
  } else {
    content.acceptanceCriteria.forEach((item, index) => {
      lines.push(`### AC-${index + 1}`);
      lines.push(`- **Given** ${item.given}`);
      lines.push(`- **When** ${item.when}`);
      lines.push(`- **Then** ${item.then}`);
      lines.push("");
    });
    lines.pop();
  }
  lines.push("");

  lines.push("## 风险与开放问题");
  lines.push("");
  lines.push(bulletList(content.risks));
  lines.push("");

  lines.push("## 参考资料");
  lines.push("");
  if (content.referenceLinks.length === 0) {
    lines.push("（未提供参考资料）");
  } else {
    for (const link of content.referenceLinks) {
      lines.push(`- ${link.label}${link.url ? `：${link.url}` : ""}`);
    }
  }
  lines.push("");

  lines.push("## 开放问题");
  lines.push("");
  lines.push(bulletList(content.openQuestions));
  lines.push("");

  lines.push("## 证据摘要（公开范围聚合计数）");
  lines.push("");
  lines.push(`- 公开证据总数：${e.totalEvidenceCount}`);
  lines.push(`- 已核验公开证据：${e.verifiedEvidenceCount}`);
  lines.push(`- 公开去重参与人数：${e.independentParticipantCount}`);
  lines.push(`- 样本提供意愿：${e.sampleOfferCount}`);
  lines.push(`- 访谈意愿：${e.interviewOptInCount}`);
  lines.push(`- 试用意愿：${e.trialOptInCount}`);
  lines.push(`- 付费意愿声明（非实际付款）：${e.paymentIntentCount}`);
  lines.push(`- 工作流数据证据：${e.workflowDataCount}`);
  lines.push("");
  lines.push(
    "> 证据摘要仅统计允许公开且未被驳回的证据，不代表样本已交付、付款已发生或问题已被解决。计数不包含证据正文、来源或提交者身份。",
  );
  lines.push("");

  return lines.join("\n");
}
