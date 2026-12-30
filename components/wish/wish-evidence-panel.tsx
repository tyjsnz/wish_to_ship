"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Loader2,
  PlusCircle,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  fieldHintClassName,
  inputClassName,
  labelClassName,
  selectClassName,
  textareaClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import { apiRequest, messageFromClientError } from "@/lib/http/client";
import {
  EVIDENCE_CONSENT_SCOPES,
  EVIDENCE_CONSENT_SCOPE_LABELS,
  EVIDENCE_TYPES,
  EVIDENCE_TYPE_LABELS,
  EVIDENCE_VERIFICATION_STATUS_LABELS,
  type EvidenceConsentScope,
  type EvidenceType,
  type EvidenceVerificationStatus,
} from "@/modules/evidence/constants";
import type { EvidenceDto } from "@/modules/evidence/dto";

// 2026-12-31 M3: evidence list + creation + manual verification controls.
// Verification buttons render strictly from server-computed canVerifyIds; API re-checks.

const SHORT_SCOPE_LABELS: Record<EvidenceConsentScope, string> = {
  private: "私有（仅作者与管理人）",
  workspace: "工作区可见",
  public: "公开授权（计入公开摘要）",
};

const PAYLOAD_KEY_LABELS: Record<string, string> = {
  frequency: "频率",
  note: "补充说明",
  sampleUrl: "样本链接",
  licenseNote: "授权说明",
  desensitized: "已脱敏",
  availabilityNote: "时间说明",
  contactNote: "联系备注",
  environmentNote: "环境说明",
  dataUrl: "数据链接",
  metricNote: "指标说明",
  sampleSizeNote: "样本量",
  budgetNote: "预算说明",
  currencyNote: "币种说明",
  triggerNote: "付费触发条件",
  alternativeName: "替代方案",
  painPoint: "不满点",
  referenceUrl: "参考链接",
};

const FREQUENCY_OPTIONS = [
  { value: "daily", label: "每天" },
  { value: "weekly", label: "每周" },
  { value: "monthly", label: "每月" },
  { value: "once", label: "一次性 / 偶发" },
  { value: "unknown", label: "不确定" },
];

function EvidenceVerificationControls({
  wishId,
  evidence,
}: {
  wishId: string;
  evidence: EvidenceDto;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [pendingDecision, setPendingDecision] =
    useState<EvidenceVerificationStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submitDecision(decision: EvidenceVerificationStatus) {
    setError(null);
    if (decision === "rejected" && !reason.trim()) {
      setError("驳回证据必须填写驳回原因。");
      return;
    }
    setPendingDecision(decision);
    try {
      await apiRequest<{ evidence: EvidenceDto }>(
        `/api/v1/wishes/${wishId}/evidence/${evidence.id}/verification`,
        {
          method: "POST",
          body: {
            decision,
            ...(reason.trim() ? { reason: reason.trim() } : {}),
          },
        },
      );
      setReason("");
      router.refresh();
    } catch (caught) {
      setError(messageFromClientError(caught));
    } finally {
      setPendingDecision(null);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-line bg-paper/70 p-3">
      <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
        <ShieldCheck aria-hidden="true" size={14} className="text-green" />
        人工核验（可核验该证据）
      </p>
      <label htmlFor={`verify-reason-${evidence.id}`} className="sr-only">
        核验原因（{evidence.id.slice(0, 8)}）
      </label>
      <input
        id={`verify-reason-${evidence.id}`}
        type="text"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        maxLength={500}
        placeholder="核验备注（驳回时必填原因）"
        disabled={pendingDecision !== null}
        className={`${inputClassName} mt-2 min-h-10`}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          className="min-h-9 px-3 text-xs"
          disabled={pendingDecision !== null}
          onClick={() => submitDecision("verified")}
        >
          <CheckCircle2 aria-hidden="true" size={14} className="text-green" />
          核验通过
        </Button>
        <Button
          variant="secondary"
          className="min-h-9 px-3 text-xs"
          disabled={pendingDecision !== null}
          onClick={() => submitDecision("rejected")}
        >
          <XCircle aria-hidden="true" size={14} className="text-red-700" />
          驳回
        </Button>
        {evidence.verificationStatus !== "unverified" ? (
          <Button
            variant="ghost"
            className="min-h-9 px-3 text-xs"
            disabled={pendingDecision !== null}
            onClick={() => submitDecision("unverified")}
          >
            重置为待核验
          </Button>
        ) : null}
      </div>
      {error ? (
        <Notice tone="error" className="mt-2 py-2 text-xs">
          {error}
        </Notice>
      ) : null}
    </div>
  );
}

export function WishEvidencePanel({
  wishId,
  wishVisibility,
  isWorkspaceWishBoolean,
  isArchived,
  initialEvidence,
}: {
  wishId: string;
  wishVisibility: "public" | "private";
  isWorkspaceWishBoolean: boolean;
  isArchived: boolean;
  initialEvidence: EvidenceDto[];
}) {
  const isWorkspaceWish = isWorkspaceWishBoolean;
  const router = useRouter();
  const [evidenceType, setEvidenceType] =
    useState<EvidenceType>("problem_frequency");
  const [summary, setSummary] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [consentScope, setConsentScope] =
    useState<EvidenceConsentScope>("private");
  const [refUrl, setRefUrl] = useState("");
  const [extraField, setExtraField] = useState("");
  const [note, setNote] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // 2026-12-31 M3: 根据 each EvidenceDto 自带的 canVerify 字段（由 listEvidenceForActor 计算）生成可核验证据 ID 集合。
  const canVerifyIds = initialEvidence
    .filter((ev) => ev.canVerify)
    .map((ev) => ev.id);

  const availableScopes = EVIDENCE_CONSENT_SCOPES.filter((scope) => {
    if (scope === "workspace" && !isWorkspaceWish) return false;
    return true;
  });

  const showUrlInput = (
    [
      "sample_offer",
      "workflow_data",
      "alternative_dissatisfaction",
      "other",
    ] as string[]
  ).includes(evidenceType);

  function handleTypeChange(nextType: EvidenceType) {
    setEvidenceType(nextType);
    setRefUrl("");
    setExtraField("");
    setNote("");
  }

  function buildPayload(): Record<string, unknown> {
    const trimmedNote = note.trim();
    const trimmedExtra = extraField.trim();
    const trimmedUrl = refUrl.trim();
    const payload: Record<string, unknown> = {};

    if (evidenceType === "problem_frequency") {
      payload.frequency = extraField || "weekly";
    } else if (trimmedExtra) {
      if (evidenceType === "payment_intent") payload.budgetNote = trimmedExtra;
      if (evidenceType === "alternative_dissatisfaction") {
        payload.alternativeName = trimmedExtra;
      }
    }

    if (showUrlInput && trimmedUrl) {
      if (evidenceType === "sample_offer") payload.sampleUrl = trimmedUrl;
      else if (evidenceType === "workflow_data") payload.dataUrl = trimmedUrl;
      else payload.referenceUrl = trimmedUrl;
    }

    if (trimmedNote) {
      if (evidenceType === "alternative_dissatisfaction") {
        payload.painPoint = trimmedNote;
      } else {
        payload.note = trimmedNote;
      }
    }
    return payload;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (isArchived) {
      setError("需求已归档，不能继续新增证据。");
      return;
    }
    setPending(true);
    try {
      await apiRequest<{ evidence: EvidenceDto }>(
        `/api/v1/wishes/${wishId}/evidence`,
        {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body: {
            evidenceType,
            summary: summary.trim(),
            sourceLabel: sourceLabel.trim(),
            consentScope,
            payload: buildPayload(),
          },
        },
      );
      setSummary("");
      setRefUrl("");
      setExtraField("");
      setNote("");
      setSuccess("证据已提交（初始为「待核验」，需经授权人员人工核验）。");
      setIdempotencyKey(crypto.randomUUID());
      router.refresh();
    } catch (caught) {
      setError(messageFromClientError(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-label="证据列表与录入"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-7"
      data-testid="wish-evidence-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">证据与核验</h2>
        <Badge variant="neutral">共 {initialEvidence.length} 条可见</Badge>
      </div>
      <p className="mt-1.5 text-xs leading-6 text-muted">
        你只能看到自己有权查看范围的证据；「付费意愿声明」不等于实际付款，证据也不等于投票。授权范围为
        public 的证据在需求公开时计入公开摘要。
      </p>

      <div className="mt-5 space-y-4">
        {initialEvidence.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-paper p-4 text-sm text-muted">
            你当前可见范围内还没有证据，可在下方提交第一条真实证据。
          </p>
        ) : (
          <ul aria-label="证据列表" className="space-y-4">
            {initialEvidence.map((evidence) => (
              <li
                key={evidence.id}
                className="rounded-2xl border border-line bg-white p-4"
                data-testid="evidence-item"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="green">
                    {EVIDENCE_TYPE_LABELS[evidence.evidenceType]}
                  </Badge>
                  <Badge
                    variant={
                      evidence.verificationStatus === "verified"
                        ? "lime"
                        : "neutral"
                    }
                  >
                    {
                      EVIDENCE_VERIFICATION_STATUS_LABELS[
                        evidence.verificationStatus
                      ]
                    }
                  </Badge>
                  <Badge variant="neutral">
                    {SHORT_SCOPE_LABELS[evidence.consentScope]}
                  </Badge>
                </div>
                <p className="mt-3 text-sm leading-6 break-words whitespace-pre-wrap text-ink">
                  {evidence.summary}
                </p>
                <p className="mt-2 text-xs break-words text-muted">
                  来源：{evidence.sourceLabel}
                </p>
                {Object.keys(evidence.payload).length > 0 ? (
                  <dl className="mt-3 space-y-1 rounded-xl bg-paper p-3 text-xs">
                    {Object.entries(evidence.payload).map(([key, value]) => (
                      <div key={key} className="flex flex-wrap gap-2">
                        <dt className="font-semibold text-muted">
                          {PAYLOAD_KEY_LABELS[key] ?? key}：
                        </dt>
                        <dd className="break-all text-ink">
                          {typeof value === "string"
                            ? value
                            : JSON.stringify(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {canVerifyIds.includes(evidence.id) ? (
                  <EvidenceVerificationControls
                    wishId={wishId}
                    evidence={evidence}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        aria-label="新增证据表单"
        className="mt-7 space-y-4 border-t border-line pt-6"
      >
        <h3 className="text-base font-bold">新增证据</h3>
        {isArchived ? (
          <Notice tone="warning">
            需求已归档，不能新增证据；如恢复至「分诊中」可继续收集。
          </Notice>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ev-create-type" className={labelClassName}>
              证据类型
            </label>
            <select
              id="ev-create-type"
              value={evidenceType}
              onChange={(event) =>
                handleTypeChange(event.target.value as EvidenceType)
              }
              disabled={pending || isArchived}
              className={selectClassName}
            >
              {EVIDENCE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {EVIDENCE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ev-create-scope" className={labelClassName}>
              授权范围（consentScope）
            </label>
            <select
              id="ev-create-scope"
              value={consentScope}
              onChange={(event) =>
                setConsentScope(event.target.value as EvidenceConsentScope)
              }
              disabled={pending || isArchived}
              className={selectClassName}
            >
              {availableScopes.map((scope) => (
                <option key={scope} value={scope}>
                  {EVIDENCE_CONSENT_SCOPE_LABELS[scope]}
                </option>
              ))}
            </select>
            <p className={fieldHintClassName}>
              默认 private；只有 public 且未驳回的证据才计入公开摘要。
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="ev-create-summary" className={labelClassName}>
            证据摘要（3–4000 字）
          </label>
          <textarea
            id="ev-create-summary"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            minLength={3}
            maxLength={4000}
            rows={3}
            required
            placeholder="客观描述观察到的频率、样本内容、访谈结论或流程数据，不要只写主观结论。"
            disabled={pending || isArchived}
            className={textareaClassName}
          />
        </div>

        <div>
          <label htmlFor="ev-create-source" className={labelClassName}>
            来源标签（sourceLabel，必填）
          </label>
          <input
            id="ev-create-source"
            type="text"
            value={sourceLabel}
            onChange={(event) => setSourceLabel(event.target.value)}
            maxLength={200}
            required
            placeholder="例如：2026-12-31 与财务主管李女士访谈"
            disabled={pending || isArchived}
            className={inputClassName}
          />
        </div>

        {evidenceType === "problem_frequency" ? (
          <div>
            <label htmlFor="ev-create-frequency" className={labelClassName}>
              发生频率
            </label>
            <select
              id="ev-create-frequency"
              value={extraField || "weekly"}
              onChange={(event) => setExtraField(event.target.value)}
              disabled={pending || isArchived}
              className={selectClassName}
            >
              {FREQUENCY_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {evidenceType === "payment_intent" ? (
          <div>
            <label htmlFor="ev-create-budget" className={labelClassName}>
              预算说明（可选，付费意愿非实际付款）
            </label>
            <input
              id="ev-create-budget"
              type="text"
              value={extraField}
              onChange={(event) => setExtraField(event.target.value)}
              maxLength={200}
              disabled={pending || isArchived}
              className={inputClassName}
            />
          </div>
        ) : null}

        {evidenceType === "alternative_dissatisfaction" ? (
          <div>
            <label htmlFor="ev-create-alt" className={labelClassName}>
              替代方案名称（可选）
            </label>
            <input
              id="ev-create-alt"
              type="text"
              value={extraField}
              onChange={(event) => setExtraField(event.target.value)}
              maxLength={200}
              disabled={pending || isArchived}
              className={inputClassName}
            />
          </div>
        ) : null}

        {showUrlInput ? (
          <div>
            <label htmlFor="ev-create-url" className={labelClassName}>
              外链地址（可选，仅 http/https）
            </label>
            <input
              id="ev-create-url"
              type="url"
              value={refUrl}
              onChange={(event) => setRefUrl(event.target.value)}
              maxLength={2000}
              placeholder="https://example.com/evidence"
              disabled={pending || isArchived}
              className={inputClassName}
            />
          </div>
        ) : null}

        <div>
          <label htmlFor="ev-create-note" className={labelClassName}>
            {evidenceType === "alternative_dissatisfaction"
              ? "不满点说明（可选）"
              : "补充说明（可选）"}
          </label>
          <textarea
            id="ev-create-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={1000}
            rows={2}
            disabled={pending || isArchived}
            className={textareaClassName}
          />
        </div>

        {wishVisibility === "private" ? (
          <p className="text-xs leading-5 text-muted">
            当前需求为私有：即使证据选择 public
            授权，只要需求本身未公开，也不会出现在任何公开页面或公开 API 中。
          </p>
        ) : null}

        {error ? <Notice tone="error">{error}</Notice> : null}
        {success ? <Notice tone="success">{success}</Notice> : null}

        <Button type="submit" disabled={pending || isArchived}>
          {pending ? (
            <Loader2 aria-hidden="true" size={16} className="animate-spin" />
          ) : (
            <PlusCircle aria-hidden="true" size={16} />
          )}
          提交证据
        </Button>
      </form>
    </section>
  );
}
