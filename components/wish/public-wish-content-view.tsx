import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import {
  OCCURRENCE_FREQUENCY_LABELS,
  WISH_STATUS_LABELS,
} from "@/modules/wish/constants";
import type { PublicWishDetail } from "@/modules/wish/dto";
import { formatUtcDate } from "@/lib/ui/format";
import { StatusPill } from "./status-pill";
import { WishTagList } from "./wish-card";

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
  const nextStepText =
    wish.status === "submitted"
      ? "当前处于“已提交”阶段，等待平台人工分诊（M3 开放）。证据收集与五维评估尚未开始。"
      : `当前状态为“${WISH_STATUS_LABELS[wish.status]}”。`;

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
        <h3 className="text-base font-bold">下一步与证据</h3>
        <p className="mt-2 text-sm leading-6 text-muted">{nextStepText}</p>
        <Notice className="mt-4" tone="info">
          证据摘要（样本意愿、访谈意愿、试用意愿等）将在 M3 按类型开放；公开
          Brief 将在 M4
          经人工确认后展示。本页不展示点赞数、虚构证据计数或未经确认的报价。
        </Notice>
      </section>
    </div>
  );
}
