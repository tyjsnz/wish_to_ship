"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FlaskConical, Loader2, LogIn } from "lucide-react";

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
import type { EvidenceDto } from "@/modules/evidence/dto";
import type { EvidenceConsentScope } from "@/modules/evidence/constants";

// 2026-12-31 M3 (PRD PUB-006): three separate participation choices with explicit consent scope.

type ParticipationType = "sample_offer" | "interview_opt_in" | "trial_opt_in";

const PARTICIPATION_OPTIONS: ReadonlyArray<{
  type: ParticipationType;
  label: string;
  hint: string;
  defaultSummary: string;
}> = [
  {
    type: "sample_offer",
    label: "样本意愿",
    hint: "愿意提供真实、脱敏后的样本供问题验证参考",
    defaultSummary: "我愿意为该需求提供脱敏后的真实样本供验证参考。",
  },
  {
    type: "interview_opt_in",
    label: "访谈意愿",
    hint: "愿意接受一次围绕真实工作场景的访谈",
    defaultSummary: "我愿意接受一次关于该问题的用户访谈。",
  },
  {
    type: "trial_opt_in",
    label: "试用意愿",
    hint: "未来有最小可用方案时，愿意参与真实试用",
    defaultSummary: "未来有可试用的最小版本时，我愿意参与真实试用。",
  },
];

export function PublicWishParticipation({
  wishId,
  slug,
  isLoggedIn,
}: {
  wishId: string;
  slug: string;
  isLoggedIn: boolean;
}) {
  const router = useRouter();
  const [selectedType, setSelectedType] =
    useState<ParticipationType>("interview_opt_in");
  const [summary, setSummary] = useState(
    PARTICIPATION_OPTIONS[1]?.defaultSummary ?? "",
  );
  const [summaryEdited, setSummaryEdited] = useState(false);
  const [sourceLabel, setSourceLabel] = useState("公开详情页参与意愿登记");
  const [consentScope, setConsentScope] =
    useState<EvidenceConsentScope>("private");
  const [note, setNote] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const activeOption =
    PARTICIPATION_OPTIONS.find((option) => option.type === selectedType) ??
    PARTICIPATION_OPTIONS[0]!;

  function handleTypeChange(nextType: ParticipationType) {
    setSelectedType(nextType);
    const nextOption = PARTICIPATION_OPTIONS.find(
      (option) => option.type === nextType,
    );
    if (!summaryEdited && nextOption) {
      setSummary(nextOption.defaultSummary);
    }
    setError(null);
    setSuccess(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!consentConfirmed) {
      setError("请先勾选确认声明后再提交参与意愿。");
      return;
    }
    if (summary.trim().length < 3) {
      setError("请填写至少 3 个字符的意愿说明。");
      return;
    }
    if (!sourceLabel.trim()) {
      setError("请填写来源说明。");
      return;
    }

    setPending(true);
    try {
      const trimmedNote = note.trim();
      await apiRequest<{ evidence: EvidenceDto }>(
        `/api/v1/wishes/${wishId}/evidence`,
        {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body: {
            evidenceType: selectedType,
            summary: summary.trim(),
            sourceLabel: sourceLabel.trim(),
            consentScope,
            payload: trimmedNote ? { note: trimmedNote } : {},
          },
        },
      );
      setSuccess(
        `参与意愿（${activeOption.label}）已提交成功，感谢你的真实反馈！公开摘要已同步更新。`,
      );
      setConsentConfirmed(false);
      setIdempotencyKey(crypto.randomUUID());
      router.refresh();
    } catch (caught) {
      if (
        caught instanceof ApiClientError &&
        caught.code === "EVIDENCE_DUPLICATE"
      ) {
        setError("你已提交过该意愿，无需重复提交。");
      } else {
        setError(messageFromClientError(caught));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-label="参与验证"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <p className="flex items-center gap-2 text-base font-bold">
        <FlaskConical aria-hidden="true" size={18} className="text-green" />
        参与验证（PUB-006）
      </p>
      <p className="mt-2 text-xs leading-5 text-muted">
        样本、访谈与试用是三种独立的参与承诺。同一类型每人只计一次，不能用意愿代替真实证据。
      </p>

      {!isLoggedIn ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm leading-6 text-muted">
            登录后即可选择参与方式并提交真实意愿；未登录不会记录任何信息。
          </p>
          <Link
            href={`/sign-in?callbackUrl=${encodeURIComponent(`/wishes/${slug}`)}`}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
          >
            <LogIn aria-hidden="true" size={16} />
            登录后参与验证
          </Link>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          aria-label="参与验证表单"
          className="mt-4 space-y-4"
        >
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink">
              选择一种参与方式
            </legend>
            <div className="space-y-2">
              {PARTICIPATION_OPTIONS.map((option) => {
                const inputId = `part-type-${option.type}`;
                return (
                  <div
                    key={option.type}
                    className={`rounded-xl border p-3 transition-colors ${
                      selectedType === option.type
                        ? "border-green bg-green-soft/50"
                        : "border-line bg-white"
                    }`}
                  >
                    <label
                      htmlFor={inputId}
                      className="flex cursor-pointer items-center gap-2.5 text-sm font-bold text-ink"
                    >
                      <input
                        id={inputId}
                        type="radio"
                        name="participationType"
                        value={option.type}
                        checked={selectedType === option.type}
                        onChange={() => handleTypeChange(option.type)}
                        disabled={pending}
                        className="size-4 accent-green"
                      />
                      {option.label}
                    </label>
                    <p className="mt-1 pl-6.5 text-xs leading-5 text-muted">
                      {option.hint}
                    </p>
                  </div>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor="part-summary" className={labelClassName}>
              意愿说明
            </label>
            <textarea
              id="part-summary"
              value={summary}
              onChange={(event) => {
                setSummary(event.target.value);
                setSummaryEdited(true);
              }}
              maxLength={4000}
              rows={3}
              required
              disabled={pending}
              className={textareaClassName}
            />
          </div>

          <div>
            <label htmlFor="part-source" className={labelClassName}>
              来源说明（内部留存，不公开展示）
            </label>
            <input
              id="part-source"
              type="text"
              value={sourceLabel}
              onChange={(event) => setSourceLabel(event.target.value)}
              maxLength={200}
              required
              disabled={pending}
              className={inputClassName}
            />
          </div>

          <div>
            <label htmlFor="part-scope" className={labelClassName}>
              授权可见范围
            </label>
            <select
              id="part-scope"
              value={consentScope}
              onChange={(event) =>
                setConsentScope(event.target.value as EvidenceConsentScope)
              }
              disabled={pending}
              className={selectClassName}
            >
              <option value="private">
                默认私有：不计入公开摘要（仅自己与管理人可见）
              </option>
              <option value="public">
                公开授权：计入上方公开汇总计数（仍不公开正文与身份）
              </option>
            </select>
          </div>

          <div>
            <label htmlFor="part-note" className={labelClassName}>
              补充备注（可选）
            </label>
            <textarea
              id="part-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={1000}
              rows={2}
              placeholder="例如方便的时间段、可提供的样本类型（请勿填写敏感个人信息）"
              disabled={pending}
              className={textareaClassName}
            />
          </div>

          <div className="rounded-xl border border-line bg-paper p-3">
            <label
              htmlFor="part-consent"
              className="flex cursor-pointer items-start gap-2.5 text-xs leading-5 font-semibold text-ink"
            >
              <input
                id="part-consent"
                type="checkbox"
                checked={consentConfirmed}
                onChange={(event) => setConsentConfirmed(event.target.checked)}
                disabled={pending}
                className="mt-0.5 size-4 shrink-0 accent-green"
              />
              <span>
                我确认该意愿真实，并了解平台仅按所选范围记录；核验前状态为「待核验」，付费意愿不等于实际付款。
              </span>
            </label>
          </div>

          {error ? <Notice tone="error">{error}</Notice> : null}
          {success ? <Notice tone="success">{success}</Notice> : null}

          <Button
            type="submit"
            disabled={pending || !consentConfirmed}
            className="w-full"
          >
            {pending ? (
              <Loader2 aria-hidden="true" size={16} className="animate-spin" />
            ) : (
              <FlaskConical aria-hidden="true" size={16} />
            )}
            提交{activeOption.label}
          </Button>
        </form>
      )}
    </section>
  );
}
