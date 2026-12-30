import type { PublicEvidenceSummary } from "@/modules/wish/dto";

// 2026-12-31 M3 (ADR-0005 §3): aggregate-only public evidence summary (never bodies or identities).

export function EvidenceSummaryPanel({
  summary,
  compact = false,
}: {
  summary: PublicEvidenceSummary;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <dl
        aria-label="公开证据摘要"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted"
        data-testid="evidence-summary-compact"
      >
        <div className="flex items-center gap-1">
          <dt>公开证据</dt>
          <dd className="font-mono font-semibold text-ink">
            {summary.totalEvidenceCount}
          </dd>
        </div>
        <span aria-hidden="true">·</span>
        <div className="flex items-center gap-1">
          <dt>独立参与</dt>
          <dd className="font-mono font-semibold text-ink">
            {summary.independentParticipantCount}
          </dd>
        </div>
        <span aria-hidden="true">·</span>
        <div className="flex items-center gap-1">
          <dt>试用意愿</dt>
          <dd className="font-mono font-semibold text-ink">
            {summary.trialOptInCount}
          </dd>
        </div>
      </dl>
    );
  }

  const items = [
    { label: "样本意愿", value: summary.sampleOfferCount },
    { label: "访谈意愿", value: summary.interviewOptInCount },
    { label: "试用意愿", value: summary.trialOptInCount },
    { label: "工作流数据", value: summary.workflowDataCount },
  ];

  return (
    <div data-testid="evidence-summary-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="font-semibold text-ink">
          公开去重参与者：
          <span className="ml-1 font-mono text-base font-bold text-green">
            {summary.independentParticipantCount}
          </span>{" "}
          人
        </p>
        <p className="text-xs text-muted">
          公开授权证据 {summary.totalEvidenceCount} 条 · 其中已人工核验{" "}
          {summary.verifiedEvidenceCount} 条
        </p>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-line bg-paper px-3 py-3"
          >
            <dt className="text-xs text-muted">{item.label}</dt>
            <dd className="mt-1 font-mono text-2xl font-bold text-ink">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 text-xs leading-5 text-muted">
        付费意愿声明（非实际付款）：
        <strong className="ml-1 font-mono text-sm text-ink">
          {summary.paymentIntentCount}
        </strong>{" "}
        条。付费意愿不等于实际支付，证据也不等于投票；私有/工作区范围及已驳回的证据不计入以上公开数字。
      </p>
    </div>
  );
}
