"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import {
  inputClassName,
  labelClassName,
  textareaClassName,
} from "@/components/ui/form-controls";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";
import {
  BUILD_APPLICATION_STATUS_LABELS,
  type BuildApplicationStatus,
} from "@/modules/build/constants";
import type { BuildApplicationDto } from "@/modules/build/dto";

// 2026-12-31 M4 (ADR-0006 §4.2): submitting an application never claims the Brief.

export function ApplyForm({
  briefId,
  isLoggedIn,
  isOwner,
  existingApplication,
}: {
  briefId: string;
  isLoggedIn: boolean;
  isOwner: boolean;
  existingApplication: BuildApplicationDto | null;
}) {
  const router = useRouter();
  const [proposal, setProposal] = useState("");
  const [estimatedDuration, setEstimatedDuration] = useState("");
  const [portfolioText, setPortfolioText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState<string | null>(null);

  if (!isLoggedIn) {
    return (
      <section
        aria-label="提交承接申请"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      >
        <h2 className="text-base font-bold">想承接这个需求？</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          登录后可以提交承接方案。申请提交后为「待处理」，不代表已经认领；需求负责人接受后才会创建建造项目。
        </p>
        <Link
          href={`/sign-in?callbackUrl=${encodeURIComponent(`/build-opportunities/${briefId}`)}`}
          className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
        >
          登录并提交申请
        </Link>
      </section>
    );
  }

  if (isOwner) {
    return (
      <section
        aria-label="提交承接申请"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      >
        <h2 className="text-base font-bold">这是你发布的需求</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          需求负责人不能申请承接自己的需求。你可以在需求管理页查看收到的承接申请并决定接受或拒绝。
        </p>
      </section>
    );
  }

  if (existingApplication) {
    const statusLabel =
      BUILD_APPLICATION_STATUS_LABELS[
        existingApplication.status as BuildApplicationStatus
      ] ?? existingApplication.status;
    return (
      <section
        aria-label="我的承接申请"
        data-testid="existing-application"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      >
        <h2 className="text-base font-bold">你已提交承接申请</h2>
        <p className="mt-2 text-sm leading-6">
          当前状态：
          <strong data-testid="my-application-status">{statusLabel}</strong>
          {existingApplication.decisionReason
            ? `（负责人说明：${existingApplication.decisionReason}）`
            : ""}
        </p>
        <p className="mt-2 text-sm leading-6 text-muted">
          {existingApplication.status === "pending"
            ? "申请尚未处理，请等待需求负责人决定；申请不代表已经认领。"
            : existingApplication.status === "accepted"
              ? "负责人已接受你的申请，建造项目已创建，可在「我的承接」中查看。"
              : "很遗憾，本次申请未被接受；你可以关注其他公开建造机会。"}
        </p>
        <Link
          href="/builds"
          className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
        >
          查看我的承接
        </Link>
      </section>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors([]);
    setSuccess(null);
    const trimmedProposal = proposal.trim();
    if (trimmedProposal.length < 30) {
      setError("承接方案至少需要 30 个字符，请说明实现思路与交付范围。");
      return;
    }
    const portfolioUrls = portfolioText
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean);
    if (portfolioUrls.length > 5) {
      setError("作品集链接最多 5 个。");
      return;
    }
    setPending(true);
    try {
      await apiRequest(`/api/v1/briefs/${briefId}/applications`, {
        method: "POST",
        body: {
          proposal: trimmedProposal,
          ...(estimatedDuration.trim()
            ? { estimatedDuration: estimatedDuration.trim() }
            : {}),
          ...(portfolioUrls.length > 0 ? { portfolioUrls } : {}),
        },
      });
      setSuccess(
        "承接申请已提交，状态为「待处理」。申请不代表已认领，需等待需求负责人接受后才会创建建造项目。",
      );
      setProposal("");
      setEstimatedDuration("");
      setPortfolioText("");
      router.refresh();
    } catch (caught) {
      setError(messageFromClientError(caught));
      if (caught instanceof ApiClientError) {
        setFieldErrors(Object.values(caught.fields).flat().slice(0, 6));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-label="提交承接申请"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <h2 className="text-base font-bold">提交承接申请</h2>
      <p className="mt-2 text-sm leading-6 text-muted">
        说明你准备如何实现这个 Brief。提交后状态为「待处理」，
        <strong>不代表已认领</strong>；只有需求负责人接受后才会创建建造项目。
      </p>
      <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
        <div>
          <label htmlFor="application-proposal" className={labelClassName}>
            承接方案（至少 30 个字符）
          </label>
          <textarea
            id="application-proposal"
            value={proposal}
            onChange={(event) => setProposal(event.target.value)}
            rows={6}
            maxLength={5000}
            disabled={pending}
            placeholder="说明实现思路、交付范围、你已有的相关经验与验证方式。"
            className={textareaClassName}
          />
        </div>
        <div>
          <label htmlFor="application-duration" className={labelClassName}>
            预计周期（可选）
          </label>
          <input
            id="application-duration"
            value={estimatedDuration}
            onChange={(event) => setEstimatedDuration(event.target.value)}
            maxLength={120}
            disabled={pending}
            placeholder="例如：4 周内交付可试用 MVP"
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="application-portfolio" className={labelClassName}>
            作品集链接（可选，每行一个 http/https 链接，最多 5 个）
          </label>
          <textarea
            id="application-portfolio"
            value={portfolioText}
            onChange={(event) => setPortfolioText(event.target.value)}
            rows={3}
            disabled={pending}
            placeholder="https://example.com/your-work"
            className={textareaClassName}
          />
        </div>
        {error ? (
          <Notice tone="error">
            <p>{error}</p>
            {fieldErrors.length > 0 ? (
              <ul className="mt-1 list-disc pl-5 text-xs">
                {fieldErrors.map((item, index) => (
                  <li key={`${index}-${item.slice(0, 12)}`}>{item}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        ) : null}
        {success ? <Notice tone="success">{success}</Notice> : null}
        <Button
          type="submit"
          disabled={pending}
          data-testid="application-submit"
        >
          {pending ? (
            <Loader2 aria-hidden="true" size={17} className="animate-spin" />
          ) : (
            <Send aria-hidden="true" size={17} />
          )}
          提交承接申请
        </Button>
      </form>
    </section>
  );
}
