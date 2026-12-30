"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightCircle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  inputClassName,
  labelClassName,
  selectClassName,
  textareaClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import { apiRequest, messageFromClientError } from "@/lib/http/client";
import {
  ASSESSMENT_DIMENSION_KEYS,
  ASSESSMENT_DIMENSION_LABELS,
  ASSESSMENT_RATINGS,
  ASSESSMENT_RATING_LABELS,
  ASSESSMENT_RECOMMENDATIONS,
  ASSESSMENT_RECOMMENDATION_LABELS,
  EVIDENCE_INSUFFICIENT_MARKER,
  type AssessmentDimensionKey,
  type AssessmentRating,
  type AssessmentRecommendation,
} from "@/modules/assessment/constants";
import type { AssessmentDto } from "@/modules/assessment/dto";
import {
  WISH_STATUS_GUIDANCE,
  WISH_STATUS_LABELS,
  type WishStatus,
} from "@/modules/wish/constants";
import { StatusPill } from "./status-pill";

// 2026-12-31: server-authorized governance UI for M3 controlled transitions,
// readiness checklist and append-only five-dimension assessments.
// Every action is re-checked by the API; this component only renders entry points.

export interface GovernanceTransition {
  toStatus: WishStatus;
  reasonRequired: boolean;
}

export interface GovernanceReadinessView {
  policyVersion: string;
  ready: boolean;
  missingConditions: string[];
  checks: Array<{
    code: string;
    label: string;
    satisfied: boolean;
    waivable: boolean;
  }>;
}

export interface GovernanceEvidenceOption {
  id: string;
  label: string;
}

interface Props {
  wishId: string;
  status: WishStatus;
  transitions: GovernanceTransition[];
  readiness: GovernanceReadinessView | null;
  assessments: AssessmentDto[];
  evidenceOptions: GovernanceEvidenceOption[];
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function initialRatings(): Record<AssessmentDimensionKey, AssessmentRating> {
  return {
    problemStrength: "unknown",
    evidenceQuality: "unknown",
    solutionGap: "unknown",
    mvpFeasibility: "unknown",
    sustainability: "unknown",
  };
}

function initialRationales(): Record<AssessmentDimensionKey, string> {
  return {
    problemStrength: "",
    evidenceQuality: "",
    solutionGap: "",
    mvpFeasibility: "",
    sustainability: "",
  };
}

function initialRefs(): Record<AssessmentDimensionKey, string[]> {
  return {
    problemStrength: [],
    evidenceQuality: [],
    solutionGap: [],
    mvpFeasibility: [],
    sustainability: [],
  };
}

export function WishGovernancePanel({
  wishId,
  status,
  transitions,
  readiness,
  assessments,
  evidenceOptions,
}: Props) {
  const router = useRouter();

  const [reason, setReason] = useState("");
  const [pendingTransition, setPendingTransition] = useState<WishStatus | null>(
    null,
  );
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [transitionSuccess, setTransitionSuccess] = useState<string | null>(
    null,
  );

  const [formOpen, setFormOpen] = useState(false);
  const [ratings, setRatings] =
    useState<Record<AssessmentDimensionKey, AssessmentRating>>(initialRatings);
  const [rationales, setRationales] =
    useState<Record<AssessmentDimensionKey, string>>(initialRationales);
  const [refs, setRefs] =
    useState<Record<AssessmentDimensionKey, string[]>>(initialRefs);
  const [recommendation, setRecommendation] =
    useState<AssessmentRecommendation>("continue_validation");
  const [overallRationale, setOverallRationale] = useState("");
  const [paymentIntentNote, setPaymentIntentNote] = useState("");
  const [assessmentPending, setAssessmentPending] = useState(false);
  const [assessmentError, setAssessmentError] = useState<string | null>(null);
  const [assessmentSuccess, setAssessmentSuccess] = useState<string | null>(
    null,
  );

  const latestVersion = assessments.reduce(
    (max, item) => Math.max(max, item.version),
    0,
  );

  async function submitTransition(target: GovernanceTransition) {
    setTransitionError(null);
    setTransitionSuccess(null);
    const trimmedReason = reason.trim();
    const targetLabel = WISH_STATUS_LABELS[target.toStatus];
    if (target.reasonRequired && trimmedReason.length === 0) {
      setTransitionError(`转为「${targetLabel}」必须填写原因说明。`);
      return;
    }
    setPendingTransition(target.toStatus);
    try {
      await apiRequest(`/api/v1/wishes/${wishId}/transition`, {
        method: "POST",
        body: {
          toStatus: target.toStatus,
          ...(trimmedReason ? { reason: trimmedReason } : {}),
        },
      });
      setReason("");
      setTransitionSuccess(`状态已更新为「${targetLabel}」。`);
      router.refresh();
    } catch (caught) {
      setTransitionError(messageFromClientError(caught));
    } finally {
      setPendingTransition(null);
    }
  }

  function toggleRef(dimension: AssessmentDimensionKey, evidenceId: string) {
    setRefs((previous) => {
      const current = previous[dimension];
      return {
        ...previous,
        [dimension]: current.includes(evidenceId)
          ? current.filter((item) => item !== evidenceId)
          : [...current, evidenceId],
      };
    });
  }

  async function handleAssessmentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAssessmentError(null);
    setAssessmentSuccess(null);

    for (const key of ASSESSMENT_DIMENSION_KEYS) {
      const label = ASSESSMENT_DIMENSION_LABELS[key];
      const rationale = rationales[key].trim();
      if (rationale.length < 2) {
        setAssessmentError(`请填写「${label}」的评估理由（至少 2 个字符）。`);
        return;
      }
      if (
        refs[key].length === 0 &&
        !rationale.includes(EVIDENCE_INSUFFICIENT_MARKER)
      ) {
        setAssessmentError(
          `「${label}」未引用证据时，理由中必须包含“${EVIDENCE_INSUFFICIENT_MARKER}”。`,
        );
        return;
      }
    }
    const trimmedOverall = overallRationale.trim();
    if (trimmedOverall.length < 5) {
      setAssessmentError("请填写至少 5 个字符的总体理由。");
      return;
    }

    setAssessmentPending(true);
    try {
      await apiRequest(`/api/v1/wishes/${wishId}/assessment`, {
        method: "POST",
        body: {
          problemStrength: {
            rating: ratings.problemStrength,
            rationale: rationales.problemStrength.trim(),
            evidenceRefs: refs.problemStrength,
          },
          evidenceQuality: {
            rating: ratings.evidenceQuality,
            rationale: rationales.evidenceQuality.trim(),
            evidenceRefs: refs.evidenceQuality,
          },
          solutionGap: {
            rating: ratings.solutionGap,
            rationale: rationales.solutionGap.trim(),
            evidenceRefs: refs.solutionGap,
          },
          mvpFeasibility: {
            rating: ratings.mvpFeasibility,
            rationale: rationales.mvpFeasibility.trim(),
            evidenceRefs: refs.mvpFeasibility,
          },
          sustainability: {
            rating: ratings.sustainability,
            rationale: rationales.sustainability.trim(),
            evidenceRefs: refs.sustainability,
          },
          recommendation,
          overallRationale: trimmedOverall,
          paymentIntentNote: paymentIntentNote.trim()
            ? paymentIntentNote.trim()
            : null,
        },
      });
      setRatings(initialRatings());
      setRationales(initialRationales());
      setRefs(initialRefs());
      setRecommendation("continue_validation");
      setOverallRationale("");
      setPaymentIntentNote("");
      setFormOpen(false);
      setAssessmentSuccess(`已保存第 ${latestVersion + 1} 版评估。`);
      router.refresh();
    } catch (caught) {
      setAssessmentError(messageFromClientError(caught));
    } finally {
      setAssessmentPending(false);
    }
  }

  return (
    <section
      aria-label="推进状态与机会评估"
      data-testid="wish-governance-panel"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <ArrowRightCircle
            aria-hidden="true"
            size={18}
            className="text-green"
          />
          推进状态与机会评估
        </h2>
        <StatusPill status={status} />
      </div>
      <p className="mt-2 text-xs leading-6 text-muted">
        {WISH_STATUS_GUIDANCE[status] ??
          `当前状态为「${WISH_STATUS_LABELS[status]}」。`}
        状态只能按受控路径逐步推进，不能跨级；每次变更都会写入状态历史与审计日志。
      </p>

      <div className="mt-5 rounded-2xl border border-line bg-paper/60 p-4">
        <h3 className="text-sm font-bold">推进到下一阶段</h3>
        {transitions.length === 0 ? (
          <p className="mt-2 text-xs leading-5 text-muted">
            当前状态下没有可执行的转换。
            {status === "building"
              ? "（交付与采用属于后续里程碑 M5，当前尚未开放。）"
              : null}
            {status === "shipped" || status === "adopted"
              ? "（后续里程碑 M5 的流转尚未开放。）"
              : null}
          </p>
        ) : (
          <>
            <label htmlFor="governance-reason" className={labelClassName}>
              流转原因 / 备注（标注「必填」的目标必须填写）
            </label>
            <textarea
              id="governance-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              rows={2}
              disabled={pendingTransition !== null}
              placeholder="例如：已电话核实使用场景；或：缺少样本，需补充信息后再验证。"
              className={textareaClassName}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {transitions.map((target) => {
                const label = WISH_STATUS_LABELS[target.toStatus];
                return (
                  <Button
                    key={target.toStatus}
                    type="button"
                    variant="secondary"
                    className="min-h-10 px-3 text-xs"
                    disabled={pendingTransition !== null}
                    data-testid={`transition-to-${target.toStatus}`}
                    onClick={() => {
                      void submitTransition(target);
                    }}
                  >
                    {pendingTransition === target.toStatus ? (
                      <Loader2
                        aria-hidden="true"
                        size={14}
                        className="animate-spin"
                      />
                    ) : (
                      <ArrowRightCircle aria-hidden="true" size={14} />
                    )}
                    转为「{label}」
                    {target.reasonRequired ? (
                      <span className="font-normal text-muted">
                        （原因必填）
                      </span>
                    ) : null}
                  </Button>
                );
              })}
            </div>
          </>
        )}
        <p className="mt-3 text-xs leading-5 text-muted">
          Brief 起草、待建造与建造已按 M4
          开放（待建造需通过准入检查；建造由接受承接申请自动进入）；交付与采用（M5）仍按里程碑边界等待，不会跳过确定性阶段。
        </p>
        {transitionError ? (
          <Notice tone="error" className="mt-3">
            {transitionError}
          </Notice>
        ) : null}
        {transitionSuccess ? (
          <Notice tone="success" className="mt-3">
            {transitionSuccess}
          </Notice>
        ) : null}
      </div>

      {readiness ? (
        <div className="mt-4 rounded-2xl border border-line bg-paper/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold">
              <ShieldCheck
                aria-hidden="true"
                size={15}
                className="text-green"
              />
              进入「待建造」前的准入检查
            </h3>
            <Badge variant="neutral">策略 {readiness.policyVersion}</Badge>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-muted">
            本清单由版本化策略基于需求字段、证据、公开授权与当前 Brief
            计算。平台审核员可对可豁免项写明理由例外放行；「公开授权」与「Brief
            已确认且公开」为硬前提，不可豁免。
          </p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {readiness.checks.map((check) => {
              const isMissing = !check.satisfied;
              return (
                <li
                  key={check.code}
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-5 ${
                    isMissing
                      ? "border-amber/80 bg-amber text-ink"
                      : "border-green/25 bg-white text-ink"
                  }`}
                >
                  {isMissing ? (
                    <XCircle
                      aria-hidden="true"
                      size={14}
                      className="mt-0.5 shrink-0 text-red-700"
                    />
                  ) : (
                    <CheckCircle2
                      aria-hidden="true"
                      size={14}
                      className="mt-0.5 shrink-0 text-green"
                    />
                  )}
                  <span>
                    {check.label}
                    <span className="ml-1 font-semibold">
                      {isMissing ? "（未满足）" : "（已满足）"}
                    </span>
                    {isMissing && check.waivable
                      ? " · 可由平台审核员写明理由例外放行"
                      : null}
                  </span>
                </li>
              );
            })}
          </ul>
          {readiness.missingConditions.length > 0 ? (
            <p className="mt-3 text-xs leading-5 text-muted">
              当前仍缺 {readiness.missingConditions.length}{" "}
              项条件；这不阻止你推进到「已验证」，但应在评估理由中如实说明证据边界。
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-5 rounded-2xl border border-line bg-paper/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-bold">
            <ClipboardCheck
              aria-hidden="true"
              size={15}
              className="text-green"
            />
            五维机会评估
          </h3>
          <Button
            type="button"
            variant="secondary"
            className="min-h-9 px-3 text-xs"
            data-testid="assessment-toggle"
            onClick={() => setFormOpen((open) => !open)}
          >
            {formOpen
              ? "收起评估表单"
              : assessments.length === 0
                ? "填写第一版评估"
                : `填写新版评估（v${latestVersion + 1}）`}
          </Button>
        </div>
        <p className="mt-1.5 text-xs leading-5 text-muted">
          五个维度分别保存评级、理由与证据引用，不合成单一黑盒分数；新评估按版本追加，不覆盖历史。付费意愿只作为声明展示，不代表实际付款。
        </p>

        {assessmentSuccess ? (
          <Notice tone="success" className="mt-3">
            {assessmentSuccess}
          </Notice>
        ) : null}

        {assessments.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line bg-white p-3 text-xs leading-5 text-muted">
            还没有评估记录。建议先补充证据并逐项人工核验，再填写五维评估。
          </p>
        ) : (
          <ol aria-label="评估记录" className="mt-3 space-y-3">
            {assessments.map((assessment) => (
              <li
                key={assessment.id}
                className="rounded-2xl border border-line bg-white p-4"
                data-testid="assessment-item"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="green">v{assessment.version}</Badge>
                  <Badge variant="neutral">
                    {
                      ASSESSMENT_RECOMMENDATION_LABELS[
                        assessment.recommendation
                      ]
                    }
                  </Badge>
                  <span className="text-xs text-muted">
                    {formatDateTime(assessment.createdAt)} · 评估人{" "}
                    {assessment.assessedBy.slice(0, 8)}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-6 break-words whitespace-pre-wrap text-ink">
                  <span className="font-semibold">总体理由：</span>
                  {assessment.overallRationale}
                </p>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  {ASSESSMENT_DIMENSION_KEYS.map((key) => {
                    const dimension = assessment[key];
                    return (
                      <div
                        key={key}
                        className="rounded-xl border border-line bg-paper px-3 py-2.5"
                      >
                        <dt className="text-xs font-bold text-ink">
                          {ASSESSMENT_DIMENSION_LABELS[key]}：
                          {ASSESSMENT_RATING_LABELS[dimension.rating]}
                        </dt>
                        <dd className="mt-1.5 text-xs leading-5 break-words whitespace-pre-wrap text-muted">
                          {dimension.rationale}
                        </dd>
                        <dd className="mt-1.5 text-[11px] text-muted">
                          引用证据：{dimension.evidenceRefs.length} 条
                        </dd>
                      </div>
                    );
                  })}
                </dl>
                {assessment.paymentIntentNote ? (
                  <p className="mt-3 text-xs leading-5 text-muted">
                    付费意愿备注（声明，不等于实际付款）：
                    {assessment.paymentIntentNote}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        )}

        {formOpen ? (
          <form
            onSubmit={handleAssessmentSubmit}
            aria-label="填写五维机会评估"
            className="mt-4 space-y-4 border-t border-line pt-4"
            data-testid="assessment-form"
          >
            {ASSESSMENT_DIMENSION_KEYS.map((key) => {
              const label = ASSESSMENT_DIMENSION_LABELS[key];
              return (
                <fieldset
                  key={key}
                  className="rounded-2xl border border-line bg-white p-4"
                >
                  <legend className="px-1 text-sm font-bold">{label}</legend>
                  <div className="mt-2 grid gap-3 sm:grid-cols-[180px_1fr]">
                    <div>
                      <label
                        htmlFor={`assess-${key}-rating`}
                        className={labelClassName}
                      >
                        评级
                      </label>
                      <select
                        id={`assess-${key}-rating`}
                        value={ratings[key]}
                        onChange={(event) =>
                          setRatings((previous) => ({
                            ...previous,
                            [key]: event.target.value as AssessmentRating,
                          }))
                        }
                        disabled={assessmentPending}
                        className={selectClassName}
                      >
                        {ASSESSMENT_RATINGS.map((rating) => (
                          <option key={rating} value={rating}>
                            {ASSESSMENT_RATING_LABELS[rating]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor={`assess-${key}-rationale`}
                        className={labelClassName}
                      >
                        理由（必填）
                      </label>
                      <textarea
                        id={`assess-${key}-rationale`}
                        value={rationales[key]}
                        onChange={(event) =>
                          setRationales((previous) => ({
                            ...previous,
                            [key]: event.target.value,
                          }))
                        }
                        maxLength={2000}
                        rows={2}
                        required
                        disabled={assessmentPending}
                        placeholder={`说明你给出该评级的依据；没有证据时请写明“${EVIDENCE_INSUFFICIENT_MARKER}”。`}
                        className={textareaClassName}
                      />
                    </div>
                  </div>
                  <div className="mt-3">
                    <p className="text-xs font-semibold text-ink">
                      引用证据（可多选，仅列出你有权查看的证据）
                    </p>
                    {evidenceOptions.length === 0 ? (
                      <p className="mt-1.5 text-xs leading-5 text-muted">
                        当前没有可引用的可见证据；请在上方证据面板提交并核验证据，或在理由中写明“
                        {EVIDENCE_INSUFFICIENT_MARKER}”。
                      </p>
                    ) : (
                      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                        {evidenceOptions.map((option) => {
                          const checkboxId = `assess-${key}-ref-${option.id}`;
                          return (
                            <label
                              key={option.id}
                              htmlFor={checkboxId}
                              className="flex cursor-pointer items-start gap-2 rounded-lg border border-line bg-paper/60 px-2.5 py-2 text-xs leading-5 text-muted hover:border-green/40"
                            >
                              <input
                                id={checkboxId}
                                type="checkbox"
                                checked={refs[key].includes(option.id)}
                                onChange={() => toggleRef(key, option.id)}
                                disabled={assessmentPending}
                                className="mt-0.5 size-3.5 shrink-0 accent-green"
                              />
                              <span className="break-words">
                                {option.label}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </fieldset>
              );
            })}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="assess-recommendation"
                  className={labelClassName}
                >
                  评估建议
                </label>
                <select
                  id="assess-recommendation"
                  value={recommendation}
                  onChange={(event) =>
                    setRecommendation(
                      event.target.value as AssessmentRecommendation,
                    )
                  }
                  disabled={assessmentPending}
                  className={selectClassName}
                >
                  {ASSESSMENT_RECOMMENDATIONS.map((item) => (
                    <option key={item} value={item}>
                      {ASSESSMENT_RECOMMENDATION_LABELS[item]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="assess-payment-note" className={labelClassName}>
                  付费意愿备注（可选，仅作声明）
                </label>
                <input
                  id="assess-payment-note"
                  type="text"
                  value={paymentIntentNote}
                  onChange={(event) => setPaymentIntentNote(event.target.value)}
                  maxLength={2000}
                  disabled={assessmentPending}
                  placeholder="例如：两位受访者口头表示愿按季度付费，尚未实际付款"
                  className={inputClassName}
                />
              </div>
            </div>

            <div>
              <label htmlFor="assess-overall" className={labelClassName}>
                总体理由（必填，5–5000 字）
              </label>
              <textarea
                id="assess-overall"
                value={overallRationale}
                onChange={(event) => setOverallRationale(event.target.value)}
                maxLength={5000}
                rows={3}
                required
                disabled={assessmentPending}
                placeholder="综合说明为什么值得/不值得继续验证，以及最重要的风险或缺口。"
                className={textareaClassName}
              />
            </div>

            {assessmentError ? (
              <Notice tone="error">{assessmentError}</Notice>
            ) : null}

            <Button
              type="submit"
              disabled={assessmentPending}
              data-testid="assessment-submit"
            >
              {assessmentPending ? (
                <Loader2
                  aria-hidden="true"
                  size={16}
                  className="animate-spin"
                />
              ) : (
                <ClipboardCheck aria-hidden="true" size={16} />
              )}
              {assessmentPending ? "正在保存评估…" : "保存评估"}
            </Button>
          </form>
        ) : null}
      </div>
    </section>
  );
}
