import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import {
  OCCURRENCE_FREQUENCY_LABELS,
  WISH_STATUS_GUIDANCE,
  WISH_STATUS_LABELS,
} from "@/modules/wish/constants";
import type { PublicWishDetail } from "@/modules/wish/dto";
import { formatUtcDate } from "@/lib/ui/format";
import { StatusPill } from "./status-pill";
import { WishTagList } from "./wish-card";
import { EvidenceSummaryPanel } from "./evidence-summary-panel";

// 2026-12-30 M2 (C-07): public page and privacy preview share this exact renderer
// so what the author previews is structurally what anonymous visitors receive.

export function PublicWishContentView({
  wish,
  isPreview = false,
  headingLevel = "h2",
}: {
  wish: PublicWishDetail;
  isPreview?: boolean;
  headingLevel?: "h1" | "h2";
}) {
  const HeadingTag = headingLevel;
  // 2026-12-31 M3: status description matches the live controlled state machine.
  const stageDescription =
    WISH_STATUS_GUIDANCE[wish.status] ??
    `当前状态为「${WISH_STATUS_LABELS[wish.status]}」。`;

  return (
    <div className="space-y-6">
      <section
        aria-label={isPreview ? "公开预览正文" : "公开需求内容"}
        className="rounded-[22px] border border-line bg-white p-5 sm:p-8"
      >
        <div className="flex flex-wrap items-center gap-2">
          {isPreview ? (
            <Badge variant="lime">公开预览（尚未提交）</Badge>
          ) : (
            <span className="font-mono text-sm font-semibold text-green">
              {wish.publicRef}
            </span>
          )}
          <StatusPill status={wish.status} />
          {wish.categoryLabel ? (
            <Badge variant="neutral">{wish.categoryLabel}</Badge>
          ) : (
            <Badge variant="neutral">未选择类别</Badge>
          )}
          <span className="text-xs text-muted">
            发生频率：{OCCURRENCE_FREQUENCY_LABELS[wish.occurrenceFrequency]}
          </span>
          {!isPreview ? (
            <span className="text-xs text-muted sm:ml-auto">
              发布于 {formatUtcDate(wish.createdAt)} · 更新于{" "}
              {formatUtcDate(wish.updatedAt)}
            </span>
          ) : null}
        </div>

        <HeadingTag className="mt-5 text-2xl leading-9 font-bold tracking-[-0.025em] break-words sm:text-3xl sm:leading-[2.6rem]">
          {wish.title || (isPreview ? "（标题将显示在这里）" : "")}
        </HeadingTag>

        {wish.tags.length > 0 ? (
          <div className="mt-4">
            <WishTagList tags={wish.tags} />
          </div>
        ) : null}

        <dl className="mt-7 space-y-6">
          <div>
            <dt className="text-sm font-bold text-ink">问题描述</dt>
            <dd className="mt-2 text-[15px] leading-7 break-words whitespace-pre-wrap text-ink/90">
              {wish.problemStatement ||
                (isPreview ? "（问题描述将显示在这里）" : "")}
            </dd>
          </div>

          <div className="grid gap-6 border-t border-line pt-6 sm:grid-cols-2">
            <div>
              <dt className="text-sm font-bold text-ink">目标用户 / 角色</dt>
              <dd className="mt-2 text-[15px] leading-7 break-words whitespace-pre-wrap text-ink/90">
                {wish.targetUser ||
                  (isPreview ? "（目标用户将显示在这里）" : "")}
              </dd>
            </div>
            <div>
              <dt className="text-sm font-bold text-ink">使用场景</dt>
              <dd className="mt-2 text-[15px] leading-7 break-words whitespace-pre-wrap text-ink/90">
                {wish.usageScenario ||
                  (isPreview ? "（使用场景将显示在这里）" : "")}
              </dd>
            </div>
          </div>

          <div className="border-t border-line pt-6">
            <dt className="text-sm font-bold text-ink">当前解决办法</dt>
            <dd className="mt-2 text-[15px] leading-7 break-words whitespace-pre-wrap text-ink/90">
              {wish.currentSolution ||
                (isPreview ? "（当前解决办法将显示在这里）" : "")}
            </dd>
          </div>

          {wish.expectedOutcome || isPreview ? (
            <div className="border-t border-line pt-6">
              <dt className="text-sm font-bold text-ink">期望结果</dt>
              <dd
                className={`mt-2 text-[15px] leading-7 break-words whitespace-pre-wrap ${
                  wish.expectedOutcome ? "text-ink/90" : "text-muted"
                }`}
              >
                {wish.expectedOutcome ||
                  "（可选：期望结果将显示在这里；留空则不展示）"}
              </dd>
            </div>
          ) : null}

          {wish.impactDescription || isPreview ? (
            <div className="border-t border-line pt-6">
              <dt className="text-sm font-bold text-ink">影响 / 损失说明</dt>
              <dd
                className={`mt-2 text-[15px] leading-7 break-words whitespace-pre-wrap ${
                  wish.impactDescription ? "text-ink/90" : "text-muted"
                }`}
              >
                {wish.impactDescription ||
                  "（可选：影响说明将显示在这里；留空则不展示）"}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section
        aria-label="下一步与证据说明"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      >
        <h3 className="text-base font-bold">证据摘要与下一步</h3>
        <p className="mt-2 text-sm leading-6 text-muted">{stageDescription}</p>
        <div className="mt-4 border-t border-line pt-4">
          <EvidenceSummaryPanel summary={wish.evidenceSummary} />
        </div>
        {isPreview ? (
          <Notice className="mt-4" tone="info">
            预览阶段的证据摘要显示为
            0；正式发布并获得公开授权的证据后，这里只展示真实汇总计数。
          </Notice>
        ) : null}
        <Notice className="mt-4" tone="info">
          公开只展示汇总计数，不公开证据正文、来源标签或提交者身份；公开 Brief
          仅在需求负责人确认并发布后，才会以「公开建造机会」展示。本页不展示点赞数或虚构证据。
        </Notice>
      </section>
    </div>
  );
}
