"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquare, Send } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  fieldErrorClassName,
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
import type { ProjectWorkbenchView } from "@/modules/build/application/delivery-service";
import {
  BUILD_PROJECT_STATUS_LABELS,
  BUILD_UPDATE_ALLOWED_PROJECT_STATUSES,
  DELIVERY_LIMITS,
  DELIVERY_STATUS_LABELS,
  type BuildProjectStatus,
  type DeliveryStatus,
} from "@/modules/build/constants";
import type { AcceptanceResultDto, DeliveryDto } from "@/modules/build/dto";

// 2026-12-31 M5 (ADR-0007 §3): project workbench — progress updates (builder), delivery submission
// (builder), delivery review (manager) and links into the trial-feedback flow.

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

function isSafeHttpUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function DeliveryLink({ label, url }: { label: string; url: string | null }) {
  if (!isSafeHttpUrl(url)) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="text-sm font-semibold break-all text-green hover:underline"
    >
      {label}
    </a>
  );
}

function AcceptanceList({ results }: { results: AcceptanceResultDto[] }) {
  if (results.length === 0) return null;
  return (
    <ul className="mt-3 space-y-2">
      {results.map((item) => (
        <li
          key={item.criterionIndex}
          className="rounded-xl border border-line bg-paper/60 p-3 text-xs leading-5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={item.passed ? "green" : "neutral"}>
              {item.passed ? "通过" : "未通过"}
            </Badge>
            <span className="font-semibold text-ink">
              验收项 {item.criterionIndex + 1}
            </span>
          </div>
          <p className="mt-1 text-muted">
            假设：{item.given || "—"}；当：{item.when || "—"}；则：
            {item.then || "—"}
          </p>
          {item.note ? (
            <p className="mt-1 text-muted">说明：{item.note}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function ProjectWorkbench({ view }: { view: ProjectWorkbenchView }) {
  const { project, role, wish, brief, updates, deliveries, history } = view;
  const statusLabel =
    BUILD_PROJECT_STATUS_LABELS[project.status as BuildProjectStatus] ??
    project.status;
  const isArchived = wish.archivedAt !== null;
  const latestDelivery = deliveries[0] ?? null;
  const canAddUpdate =
    role === "builder" &&
    !isArchived &&
    (BUILD_UPDATE_ALLOWED_PROJECT_STATUSES as readonly string[]).includes(
      project.status,
    );
  const canSubmitDelivery =
    role === "builder" &&
    !isArchived &&
    project.status === "in_progress" &&
    wish.status === "building";
  const canReview =
    role === "manager" &&
    !isArchived &&
    project.status === "submitted" &&
    latestDelivery?.status === "submitted";

  return (
    <div className="space-y-6">
      <header className="rounded-[22px] border border-line bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-green">
            {wish.publicRef}
          </span>
          <Badge variant="lime">{statusLabel}</Badge>
          <Badge variant="neutral">
            {role === "builder" ? "我的建造项目" : "需求负责人视角"}
          </Badge>
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-[-0.03em] break-words sm:text-3xl">
          {project.title}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          对应需求：
          {wish.visibility === "public" ? (
            <Link
              href={`/wishes/${wish.slug}`}
              className="font-semibold text-green hover:underline"
            >
              {wish.title}
            </Link>
          ) : (
            <span className="font-semibold text-ink">{wish.title}</span>
          )}
          （需求状态：{wish.status}） · 建造者：
          {project.builderDisplayName}
        </p>
        {isArchived ? (
          <Notice tone="warning" className="mt-4">
            该需求已归档，项目不可再提交进度或交付，也不能提交新的试用反馈。
          </Notice>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <Link
            href="/builds"
            className="font-semibold text-green hover:underline"
          >
            返回我的承接
          </Link>
          {role === "manager" ? (
            <Link
              href={`/wishes/edit/${wish.id}#testers`}
              className="font-semibold text-green hover:underline"
            >
              管理测试者授权
            </Link>
          ) : null}
        </div>
      </header>

      {canSubmitDelivery ? (
        <DeliveryForm
          projectId={project.id}
          criteria={brief.acceptanceCriteria}
          confirmed={
            brief.currentVersion >= 1 &&
            brief.confirmedVersion === brief.currentVersion
          }
        />
      ) : null}

      {canReview && latestDelivery ? (
        <ReviewForm delivery={latestDelivery} />
      ) : null}

      <section
        aria-label="交付记录"
        data-testid="delivery-list"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      >
        <h2 className="text-base font-bold">交付物 · {deliveries.length} 次</h2>
        {deliveries.length === 0 ? (
          <p className="mt-2 text-sm leading-6 text-muted">
            尚未提交交付物。Builder 完成可试用版本后，按当前已确认 Brief
            的验收标准逐项填写并提交。
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {deliveries.map((delivery) => {
              const deliveryStatus =
                DELIVERY_STATUS_LABELS[delivery.status as DeliveryStatus] ??
                delivery.status;
              return (
                <article
                  key={delivery.id}
                  data-testid="delivery-item"
                  className="rounded-[18px] border border-line p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          delivery.status === "accepted"
                            ? "green"
                            : delivery.status === "submitted"
                              ? "lime"
                              : "neutral"
                        }
                      >
                        {deliveryStatus}
                      </Badge>
                      <span className="text-xs text-muted">
                        Brief v{delivery.briefVersion} · 提交于{" "}
                        {formatDateTime(delivery.createdAt)}
                      </span>
                    </div>
                    <Link
                      href={`/feedback/${delivery.id}`}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-green hover:underline"
                    >
                      <MessageSquare aria-hidden="true" size={15} />
                      试用反馈
                    </Link>
                  </div>
                  <p className="mt-3 text-sm leading-6 whitespace-pre-wrap">
                    {delivery.summary}
                  </p>
                  <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-semibold text-muted">
                        演示 / 发布链接
                      </dt>
                      <dd className="mt-1 flex flex-col gap-1">
                        <DeliveryLink label="Demo" url={delivery.demoUrl} />
                        <DeliveryLink
                          label="Release"
                          url={delivery.releaseUrl}
                        />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted">
                        源码 / 文档
                      </dt>
                      <dd className="mt-1 flex flex-col gap-1">
                        <DeliveryLink label="Source" url={delivery.sourceUrl} />
                        <DeliveryLink
                          label="Docs"
                          url={delivery.documentationUrl}
                        />
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                    <div className="rounded-xl bg-paper/70 p-3">
                      <p className="text-xs font-semibold text-muted">
                        已知限制
                      </p>
                      <p className="mt-1 leading-6 whitespace-pre-wrap">
                        {delivery.knownLimitations}
                      </p>
                    </div>
                    <div className="rounded-xl bg-paper/70 p-3">
                      <p className="text-xs font-semibold text-muted">
                        运行 / 访问说明
                      </p>
                      <p className="mt-1 leading-6 whitespace-pre-wrap">
                        {delivery.runInstructions}
                      </p>
                    </div>
                  </div>
                  <AcceptanceList results={delivery.acceptanceResults} />
                  {delivery.reviewNote ? (
                    <p className="mt-3 rounded-xl bg-blue px-3 py-2 text-xs leading-5 text-ink">
                      审核说明：{delivery.reviewNote}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {canAddUpdate ? <UpdateForm projectId={project.id} /> : null}

      <section
        aria-label="进度更新"
        data-testid="build-update-list"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      >
        <h2 className="text-base font-bold">进度更新 · {updates.length} 条</h2>
        {updates.length === 0 ? (
          <p className="mt-2 text-sm leading-6 text-muted">
            还没有进度更新。Builder 可在进行中或已交付待审核阶段记录进展。
          </p>
        ) : (
          <ol className="mt-4 space-y-3">
            {updates.map((update) => (
              <li
                key={update.id}
                data-testid="build-update-item"
                className="rounded-[18px] border border-line p-4"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="font-semibold text-ink">
                    {update.authorDisplayName}
                  </span>
                  <span>{formatDateTime(update.createdAt)}</span>
                  {update.statusLabel ? (
                    <Badge variant="neutral">{update.statusLabel}</Badge>
                  ) : null}
                </div>
                <p className="mt-2 text-sm leading-6 whitespace-pre-wrap">
                  {update.body}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section
        aria-label="项目状态历史"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      >
        <h2 className="text-base font-bold">项目状态历史</h2>
        <ol className="mt-4 space-y-2 text-sm">
          {history.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center gap-2 text-muted"
            >
              <span className="font-mono text-xs text-ink">
                {item.fromStatus ?? "—"} → {item.toStatus}
              </span>
              <span className="text-xs">{formatDateTime(item.createdAt)}</span>
              {item.reason ? (
                <span className="text-xs">{item.reason}</span>
              ) : null}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function UpdateForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [statusLabel, setStatusLabel] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrors([]);
    setSuccess(false);
    try {
      await apiRequest(`/api/v1/build-projects/${projectId}/updates`, {
        method: "POST",
        body: {
          ...(statusLabel.trim() ? { statusLabel: statusLabel.trim() } : {}),
          body,
        },
      });
      setStatusLabel("");
      setBody("");
      setSuccess(true);
      router.refresh();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-label="提交进度更新"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <h2 className="text-base font-bold">提交进度更新</h2>
      <p className="mt-1 text-sm leading-6 text-muted">
        记录当前进展，需求负责人可见；不产生通知。
      </p>
      {errors.length > 0 ? (
        <Notice tone="error" className="mt-4">
          <ul className="space-y-1">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {success ? (
        <Notice tone="success" className="mt-4">
          进度更新已提交。
        </Notice>
      ) : null}
      <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
        <div>
          <label htmlFor="update-status" className={labelClassName}>
            阶段标签（可选）
          </label>
          <input
            id="update-status"
            value={statusLabel}
            onChange={(event) => setStatusLabel(event.target.value)}
            maxLength={80}
            className={inputClassName}
            placeholder="例如：核心流程已完成"
          />
        </div>
        <div>
          <label htmlFor="update-body" className={labelClassName}>
            进展说明
          </label>
          <textarea
            id="update-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            required
            minLength={5}
            maxLength={5000}
            className={textareaClassName}
            placeholder="说明本次进展、待办与风险（至少 5 个字符）"
          />
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? (
            <Loader2 aria-hidden="true" size={16} className="animate-spin" />
          ) : (
            <Send aria-hidden="true" size={16} />
          )}
          提交进度更新
        </Button>
      </form>
    </section>
  );
}

function DeliveryForm({
  projectId,
  criteria,
  confirmed,
}: {
  projectId: string;
  criteria: Array<{ given: string; when: string; then: string }>;
  confirmed: boolean;
}) {
  const router = useRouter();
  const [demoUrl, setDemoUrl] = useState("");
  const [releaseUrl, setReleaseUrl] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [documentationUrl, setDocumentationUrl] = useState("");
  const [summary, setSummary] = useState("");
  const [knownLimitations, setKnownLimitations] = useState("");
  const [runInstructions, setRunInstructions] = useState("");
  const [results, setResults] = useState<
    Array<{ passed: boolean; note: string }>
  >(() => criteria.map(() => ({ passed: true, note: "" })));
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState(false);

  function updateResult(
    index: number,
    patch: Partial<{ passed: boolean; note: string }>,
  ) {
    setResults((current) =>
      current.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrors([]);
    setSuccess(false);
    try {
      await apiRequest(`/api/v1/build-projects/${projectId}/deliveries`, {
        method: "POST",
        body: {
          ...(demoUrl.trim() ? { demoUrl: demoUrl.trim() } : {}),
          ...(releaseUrl.trim() ? { releaseUrl: releaseUrl.trim() } : {}),
          ...(sourceUrl.trim() ? { sourceUrl: sourceUrl.trim() } : {}),
          ...(documentationUrl.trim()
            ? { documentationUrl: documentationUrl.trim() }
            : {}),
          summary,
          knownLimitations,
          runInstructions,
          acceptanceResults: results.map((item, index) => ({
            criterionIndex: index,
            passed: item.passed,
            ...(item.note.trim() ? { note: item.note.trim() } : {}),
          })),
        },
      });
      setSuccess(true);
      router.refresh();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-label="提交交付物"
      data-testid="delivery-form"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <h2 className="text-base font-bold">提交交付物</h2>
      <p className="mt-1 text-sm leading-6 text-muted">
        提交后项目进入「已交付待审核」，交付物即可被授权测试者试用并反馈。每次提交都会保留历史；只有最新交付可被审核。
      </p>
      {criteria.length === 0 || !confirmed ? (
        <Notice tone="warning" className="mt-4">
          当前 Brief
          版本尚未确认或没有验收标准，暂不能提交交付。请先回到需求管理页确认
          Brief。
        </Notice>
      ) : null}
      {errors.length > 0 ? (
        <Notice tone="error" className="mt-4">
          <ul className="space-y-1">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {success ? (
        <Notice tone="success" className="mt-4">
          交付物已提交，等待需求负责人审核。可前往「试用反馈」查看反馈。
        </Notice>
      ) : null}
      <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="delivery-demo" className={labelClassName}>
              演示地址（Demo URL，与发布地址至少填一个）
            </label>
            <input
              id="delivery-demo"
              value={demoUrl}
              onChange={(event) => setDemoUrl(event.target.value)}
              maxLength={DELIVERY_LIMITS.urlMax}
              className={inputClassName}
              placeholder="https://"
            />
          </div>
          <div>
            <label htmlFor="delivery-release" className={labelClassName}>
              发布 / 下载地址（Release URL）
            </label>
            <input
              id="delivery-release"
              value={releaseUrl}
              onChange={(event) => setReleaseUrl(event.target.value)}
              maxLength={DELIVERY_LIMITS.urlMax}
              className={inputClassName}
              placeholder="https://"
            />
          </div>
          <div>
            <label htmlFor="delivery-source" className={labelClassName}>
              源码地址（可选）
            </label>
            <input
              id="delivery-source"
              value={sourceUrl}
              onChange={(event) => setSourceUrl(event.target.value)}
              maxLength={DELIVERY_LIMITS.urlMax}
              className={inputClassName}
              placeholder="https://"
            />
          </div>
          <div>
            <label htmlFor="delivery-docs" className={labelClassName}>
              文档地址（可选）
            </label>
            <input
              id="delivery-docs"
              value={documentationUrl}
              onChange={(event) => setDocumentationUrl(event.target.value)}
              maxLength={DELIVERY_LIMITS.urlMax}
              className={inputClassName}
              placeholder="https://"
            />
          </div>
        </div>
        <div>
          <label htmlFor="delivery-summary" className={labelClassName}>
            完成说明
          </label>
          <textarea
            id="delivery-summary"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            required
            minLength={DELIVERY_LIMITS.summaryMin}
            maxLength={DELIVERY_LIMITS.summaryMax}
            className={textareaClassName}
            placeholder="说明实现了什么、如何对应 Brief 目标（20–5000 字符）"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="delivery-limitations" className={labelClassName}>
              已知限制（必填，无则写“无”）
            </label>
            <textarea
              id="delivery-limitations"
              value={knownLimitations}
              onChange={(event) => setKnownLimitations(event.target.value)}
              required
              minLength={DELIVERY_LIMITS.knownLimitationsMin}
              maxLength={DELIVERY_LIMITS.knownLimitationsMax}
              className={textareaClassName}
            />
          </div>
          <div>
            <label htmlFor="delivery-run" className={labelClassName}>
              运行 / 访问说明（必填）
            </label>
            <textarea
              id="delivery-run"
              value={runInstructions}
              onChange={(event) => setRunInstructions(event.target.value)}
              required
              minLength={DELIVERY_LIMITS.runInstructionsMin}
              maxLength={DELIVERY_LIMITS.runInstructionsMax}
              className={textareaClassName}
            />
          </div>
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-ink">
            逐项验收结果（当前 Brief 版本共 {criteria.length} 项）
          </legend>
          {criteria.map((criterion, index) => (
            <div
              key={index}
              className="rounded-[18px] border border-line p-4 text-sm"
            >
              <p className="font-semibold">验收项 {index + 1}</p>
              <p className="mt-1 text-xs leading-5 text-muted">
                假设：{criterion.given}；当：{criterion.when}；则：
                {criterion.then}
              </p>
              <div className="mt-3 flex flex-wrap gap-4">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`criterion-${index}`}
                    checked={results[index]?.passed === true}
                    onChange={() => updateResult(index, { passed: true })}
                  />
                  通过
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`criterion-${index}`}
                    checked={results[index]?.passed === false}
                    onChange={() => updateResult(index, { passed: false })}
                  />
                  未通过
                </label>
              </div>
              {results[index]?.passed === false ? (
                <div className="mt-2">
                  <label
                    htmlFor={`criterion-note-${index}`}
                    className={labelClassName}
                  >
                    未通过说明（必填，2–1000 字符）
                  </label>
                  <textarea
                    id={`criterion-note-${index}`}
                    value={results[index]?.note ?? ""}
                    onChange={(event) =>
                      updateResult(index, { note: event.target.value })
                    }
                    maxLength={DELIVERY_LIMITS.acceptanceNoteMax}
                    className={textareaClassName}
                  />
                </div>
              ) : null}
            </div>
          ))}
        </fieldset>

        <Button type="submit" disabled={pending}>
          {pending ? (
            <Loader2 aria-hidden="true" size={16} className="animate-spin" />
          ) : (
            <Send aria-hidden="true" size={16} />
          )}
          提交交付物
        </Button>
      </form>
    </section>
  );
}

function ReviewForm({ delivery }: { delivery: DeliveryDto }) {
  const router = useRouter();
  const [decision, setDecision] = useState<"accept" | "request_changes">(
    "accept",
  );
  const [reviewNote, setReviewNote] = useState("");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrors([]);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/deliveries/${delivery.id}/review`, {
        method: "POST",
        body: {
          decision,
          ...(reviewNote.trim() ? { reviewNote: reviewNote.trim() } : {}),
        },
      });
      setReviewNote("");
      setSuccess(
        decision === "accept"
          ? "已接受交付。接受交付不等于需求已采用，仍需有效试用反馈后再转为「已采用」。"
          : "已要求修改，项目回到进行中，Wish 回到「建造中」。",
      );
      router.refresh();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-label="审核交付"
      data-testid="delivery-review-form"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <h2 className="text-base font-bold">审核最新交付</h2>
      <p className="mt-1 text-sm leading-6 text-muted">
        只能审核最新一次且状态为「已提交待审核」的交付。通过不等于采用；要求修改会退回项目并重新进入建造中。
      </p>
      {errors.length > 0 ? (
        <Notice tone="error" className="mt-4">
          <ul className="space-y-1">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {success ? (
        <Notice tone="success" className="mt-4">
          {success}
        </Notice>
      ) : null}
      <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
        <div>
          <label htmlFor="review-decision" className={labelClassName}>
            审核结论
          </label>
          <select
            id="review-decision"
            value={decision}
            onChange={(event) =>
              setDecision(event.target.value as "accept" | "request_changes")
            }
            className={selectClassName}
          >
            <option value="accept">接受交付（accept）</option>
            <option value="request_changes">要求修改（request_changes）</option>
          </select>
        </div>
        <div>
          <label htmlFor="review-note" className={labelClassName}>
            审核说明（要求修改时必填，10–3000 字符）
          </label>
          <textarea
            id="review-note"
            value={reviewNote}
            onChange={(event) => setReviewNote(event.target.value)}
            maxLength={DELIVERY_LIMITS.reviewNoteMax}
            className={textareaClassName}
          />
          {decision === "request_changes" && reviewNote.trim().length < 10 ? (
            <p className={fieldErrorClassName}>
              要求修改时请填写至少 10 个字符的具体修改意见。
            </p>
          ) : null}
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? (
            <Loader2 aria-hidden="true" size={16} className="animate-spin" />
          ) : (
            <Send aria-hidden="true" size={16} />
          )}
          提交审核结论
        </Button>
      </form>
    </section>
  );
}
