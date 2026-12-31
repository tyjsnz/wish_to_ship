"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquare, Send } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  inputClassName,
  labelClassName,
  selectClassName,
  textareaClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";
import type { DeliveryFeedbackView } from "@/modules/feedback/dto";
import {
  CONTINUED_USE_INTENTS,
  CONTINUED_USE_INTENT_LABELS,
  TESTER_BASIS_LABELS,
  type ContinuedUseIntent,
  type TesterBasis,
} from "@/modules/feedback/constants";

// 2026-12-31 M5 (ADR-0007 §2.4): trial feedback page — submit (owner / authorized tester),
// read scoped feedback and withdraw one's own active feedback.

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function errorMessages(error: unknown): string[] {
  if (error instanceof ApiClientError) {
    const messages = Object.values(error.fields).flat();
    if (messages.length > 0) return messages;
    return [error.message];
  }
  return [messageFromClientError(error)];
}

export function DeliveryFeedbackPanel({
  view,
}: {
  view: DeliveryFeedbackView;
}) {
  const router = useRouter();
  const { delivery, project, wish, viewer, feedback } = view;
  const [triedProduct, setTriedProduct] = useState(false);
  const [solvedCoreProblem, setSolvedCoreProblem] = useState(false);
  const [continuedUseIntent, setContinuedUseIntent] =
    useState<ContinuedUseIntent>("maybe");
  const [feedbackText, setFeedbackText] = useState("");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState<string | null>(null);
  const [withdrawReason, setWithdrawReason] = useState("");
  const [withdrawPendingId, setWithdrawPendingId] = useState<string | null>(
    null,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrors([]);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/deliveries/${delivery.id}/feedback`, {
        method: "POST",
        body: {
          triedProduct,
          solvedCoreProblem,
          continuedUseIntent,
          feedback: feedbackText,
        },
      });
      setFeedbackText("");
      setTriedProduct(false);
      setSolvedCoreProblem(false);
      setContinuedUseIntent("maybe");
      setSuccess(
        "试用反馈已提交。只有真实试用且解决核心问题的反馈才能支持需求转为「已采用」。",
      );
      router.refresh();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setPending(false);
    }
  }

  async function handleWithdraw(feedbackId: string) {
    setWithdrawPendingId(feedbackId);
    setErrors([]);
    setSuccess(null);
    try {
      const result = await apiRequest<{
        feedback: { id: string };
        wish: { id: string; status: string };
      }>(`/api/v1/adoption-feedback/${feedbackId}/withdraw`, {
        method: "POST",
        body: withdrawReason.trim() ? { reason: withdrawReason.trim() } : {},
      });
      setWithdrawReason("");
      setSuccess(
        result.wish.status === "shipped"
          ? "反馈已撤回。因不再有有效正向反馈，需求已自动从「已采用」回退为「已交付」。"
          : "反馈已撤回。",
      );
      router.refresh();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setWithdrawPendingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-[22px] border border-line bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-green">
            {wish.publicRef}
          </span>
          <Badge variant="lime">交付试用与反馈</Badge>
          <Badge variant="neutral">需求状态：{wish.status}</Badge>
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-[-0.03em] break-words sm:text-3xl">
          {wish.title}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          项目「{project.title}」· 建造者：{project.builderDisplayName} · Brief
          v{delivery.briefVersion} · 交付状态：{delivery.status}
        </p>
        <p className="mt-3 text-sm leading-6 whitespace-pre-wrap">
          {delivery.summary}
        </p>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <Link
            href={`/builds/${project.id}`}
            className="font-semibold text-green hover:underline"
          >
            返回项目工作台
          </Link>
          {wish.status === "adopted" ? (
            <Link
              href={`/shipped`}
              className="font-semibold text-green hover:underline"
            >
              查看已交付案例
            </Link>
          ) : null}
        </div>
      </header>

      {errors.length > 0 ? (
        <Notice tone="error">
          <ul className="space-y-1">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {success ? <Notice tone="success">{success}</Notice> : null}

      {viewer.canSubmitFeedback ? (
        <section
          aria-label="提交试用反馈"
          data-testid="feedback-form"
          className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
        >
          <h2 className="text-base font-bold">提交试用反馈</h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            你是
            {viewer.isOwner ? "原始需求者" : "已授权的测试者"}
            ，可以提交一次有效反馈。提交后不可修改，若需更正请先撤回再重新提交。
          </p>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            <div>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={triedProduct}
                  onChange={(event) => {
                    setTriedProduct(event.target.checked);
                    if (!event.target.checked) setSolvedCoreProblem(false);
                  }}
                />
                我已完成试用（安装了交付物或实际访问了演示环境）
              </label>
            </div>
            <div>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={solvedCoreProblem}
                  disabled={!triedProduct}
                  onChange={(event) =>
                    setSolvedCoreProblem(event.target.checked)
                  }
                />
                这个交付解决了我描述的核心问题
              </label>
              {!triedProduct ? (
                <p className="mt-1 text-xs text-muted">
                  未完成试用时不能表示已解决核心问题。
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="feedback-intent" className={labelClassName}>
                持续使用意愿
              </label>
              <select
                id="feedback-intent"
                value={continuedUseIntent}
                onChange={(event) =>
                  setContinuedUseIntent(
                    event.target.value as ContinuedUseIntent,
                  )
                }
                className={selectClassName}
              >
                {CONTINUED_USE_INTENTS.map((intent) => (
                  <option key={intent} value={intent}>
                    {CONTINUED_USE_INTENT_LABELS[intent]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="feedback-text" className={labelClassName}>
                试用反馈（10–5000 字符）
              </label>
              <textarea
                id="feedback-text"
                value={feedbackText}
                onChange={(event) => setFeedbackText(event.target.value)}
                required
                minLength={10}
                maxLength={5000}
                className={textareaClassName}
                placeholder="记录试用过程、遇到的问题与改进建议"
              />
            </div>
            <Button type="submit" disabled={pending}>
              {pending ? (
                <Loader2
                  aria-hidden="true"
                  size={16}
                  className="animate-spin"
                />
              ) : (
                <Send aria-hidden="true" size={16} />
              )}
              提交试用反馈
            </Button>
          </form>
        </section>
      ) : (
        <Notice tone="info">
          {viewer.isBuilder
            ? "Builder 不能为自己的交付提交试用反馈；只有原始需求者或已授权的测试者可以提交。"
            : viewer.myActiveFeedback
              ? "你已提交过有效反馈；如需更正，请先撤回原反馈再重新提交。"
              : "只有原始需求者或由需求经理授权的测试者可以提交试用反馈。"}
        </Notice>
      )}

      <section
        aria-label="试用反馈记录"
        data-testid="feedback-list"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      >
        <h2 className="flex items-center gap-2 text-base font-bold">
          <MessageSquare aria-hidden="true" size={17} className="text-green" />
          试用反馈 · {feedback.length} 条
        </h2>
        {feedback.length === 0 ? (
          <p className="mt-2 text-sm leading-6 text-muted">
            还没有试用反馈。需求经理可在需求管理页授权测试者；原始需求者默认具备测试者资格。
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {feedback.map((item) => {
              const isMineActive =
                viewer.myActiveFeedback?.id === item.id &&
                item.withdrawnAt === null;
              const positive =
                item.triedProduct &&
                item.solvedCoreProblem &&
                !item.withdrawnAt;
              return (
                <li
                  key={item.id}
                  data-testid="feedback-item"
                  className="rounded-[18px] border border-line p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={item.withdrawnAt ? "neutral" : "green"}>
                      {item.withdrawnAt ? "已撤回" : "有效"}
                    </Badge>
                    <Badge variant="neutral">
                      {TESTER_BASIS_LABELS[item.testerBasis as TesterBasis] ??
                        item.testerBasis}
                    </Badge>
                    {!item.withdrawnAt ? (
                      <Badge variant={positive ? "lime" : "neutral"}>
                        {positive
                          ? "正向：已试用且解决核心问题"
                          : item.triedProduct
                            ? "已试用但未解决核心问题"
                            : "未完成试用"}
                      </Badge>
                    ) : null}
                    <span className="text-xs text-muted">
                      {formatDateTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    提交者：{item.submittedByDisplayName} · 持续使用意愿：
                    {CONTINUED_USE_INTENT_LABELS[
                      item.continuedUseIntent as ContinuedUseIntent
                    ] ?? item.continuedUseIntent}
                  </p>
                  <p className="mt-2 text-sm leading-6 whitespace-pre-wrap">
                    {item.feedback}
                  </p>
                  {item.withdrawnAt ? (
                    <p className="mt-2 text-xs text-muted">
                      撤回于 {formatDateTime(item.withdrawnAt)}
                      {item.withdrawalReason
                        ? ` · 原因：${item.withdrawalReason}`
                        : ""}
                    </p>
                  ) : null}
                  {isMineActive ? (
                    <div className="mt-3 space-y-2 rounded-xl bg-paper/70 p-3">
                      <label
                        htmlFor={`withdraw-reason-${item.id}`}
                        className={labelClassName}
                      >
                        撤回原因（可选，≤500 字符）
                      </label>
                      <input
                        id={`withdraw-reason-${item.id}`}
                        value={withdrawReason}
                        onChange={(event) =>
                          setWithdrawReason(event.target.value)
                        }
                        maxLength={500}
                        className={inputClassName}
                        placeholder="例如：试用后发现关键场景未覆盖"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={withdrawPendingId === item.id}
                        onClick={() => void handleWithdraw(item.id)}
                      >
                        {withdrawPendingId === item.id ? (
                          <Loader2
                            aria-hidden="true"
                            size={16}
                            className="animate-spin"
                          />
                        ) : null}
                        撤回这条反馈
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
