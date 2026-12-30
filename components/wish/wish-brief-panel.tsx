"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  FileCheck2,
  Globe2,
  Loader2,
  Plus,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  inputClassName,
  labelClassName,
  textareaClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";
import {
  BRIEF_STATUS_LABELS,
  BRIEF_VISIBILITY_LABELS,
  type BriefStatus,
  type BriefVisibility,
} from "@/modules/brief/constants";
import type { BriefDto } from "@/modules/brief/dto";
import type { BuildApplicationDto } from "@/modules/build/dto";
import {
  BUILD_APPLICATION_STATUS_LABELS,
  type BuildApplicationStatus,
} from "@/modules/build/constants";
import type { WishStatus } from "@/modules/wish/constants";

// 2026-12-31 M4 (ADR-0006 §1/§4): manager-only Brief editor and application review.
// All authorization and completeness rules are enforced by the API; this panel only renders actions.

const BRIEF_EDITABLE_WISH_STATUSES = new Set<string>([
  "validated",
  "brief_draft",
]);

const BRIEF_LOCKED_WISH_STATUSES = new Set<string>([
  "build_ready",
  "building",
  "shipped",
  "adopted",
]);

interface CriterionRow {
  given: string;
  when: string;
  then: string;
}

interface LinkRow {
  label: string;
  url: string;
}

function toLines(value: string): string[] {
  return value
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

export function WishBriefPanel({
  wishId,
  wishStatus,
  wishVisibility,
  canEditWish,
  initialBrief,
  initialApplications,
}: {
  wishId: string;
  wishStatus: WishStatus;
  wishVisibility: "public" | "private";
  canEditWish: boolean;
  initialBrief: BriefDto | null;
  initialApplications: BuildApplicationDto[];
}) {
  const router = useRouter();
  const brief = initialBrief;

  const [title, setTitle] = useState(brief?.title ?? "");
  const [problemContext, setProblemContext] = useState(
    brief?.content.problemContext ?? "",
  );
  const [targetUsers, setTargetUsers] = useState(
    brief?.content.targetUsers ?? "",
  );
  const [goals, setGoals] = useState(brief?.content.goals ?? "");
  const [mvpScopeText, setMvpScopeText] = useState(
    brief?.content.mvpScope.join("\n") ?? "",
  );
  const [nonGoalsText, setNonGoalsText] = useState(
    brief?.content.nonGoals.join("\n") ?? "",
  );
  const [userScenariosText, setUserScenariosText] = useState(
    brief?.content.userScenarios.join("\n") ?? "",
  );
  const [functionalText, setFunctionalText] = useState(
    brief?.content.functionalRequirements.join("\n") ?? "",
  );
  const [risksText, setRisksText] = useState(
    brief?.content.risks.join("\n") ?? "",
  );
  const [openQuestionsText, setOpenQuestionsText] = useState(
    brief?.content.openQuestions.join("\n") ?? "",
  );
  const [criteria, setCriteria] = useState<CriterionRow[]>(
    brief && brief.content.acceptanceCriteria.length > 0
      ? brief.content.acceptanceCriteria.map((item) => ({
          given: item.given,
          when: item.when,
          then: item.then,
        }))
      : [{ given: "", when: "", then: "" }],
  );
  const [links, setLinks] = useState<LinkRow[]>(
    brief
      ? brief.content.referenceLinks.map((item) => ({
          label: item.label,
          url: item.url ?? "",
        }))
      : [],
  );

  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>(
    {},
  );

  const canEditBrief =
    canEditWish && BRIEF_EDITABLE_WISH_STATUSES.has(wishStatus);
  const briefLocked = BRIEF_LOCKED_WISH_STATUSES.has(wishStatus);

  function begin() {
    setError(null);
    setFieldErrors([]);
    setSuccess(null);
  }

  function captureError(caught: unknown) {
    setError(messageFromClientError(caught));
    if (caught instanceof ApiClientError) {
      setFieldErrors(Object.values(caught.fields).flat().slice(0, 8));
    }
  }

  function buildPayload() {
    return {
      title: title.trim(),
      problemContext: problemContext.trim(),
      targetUsers: targetUsers.trim(),
      goals: goals.trim(),
      mvpScope: toLines(mvpScopeText),
      nonGoals: toLines(nonGoalsText),
      userScenarios: toLines(userScenariosText),
      functionalRequirements: toLines(functionalText),
      acceptanceCriteria: criteria
        .map((item) => ({
          given: item.given.trim(),
          when: item.when.trim(),
          then: item.then.trim(),
        }))
        .filter((item) => item.given || item.when || item.then),
      risks: toLines(risksText),
      referenceLinks: links
        .map((item) => ({
          label: item.label.trim(),
          ...(item.url.trim() ? { url: item.url.trim() } : {}),
        }))
        .filter((item) => item.label.length > 0),
      openQuestions: toLines(openQuestionsText),
    };
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEditBrief) return;
    begin();
    setPendingAction("save");
    try {
      await apiRequest(`/api/v1/wishes/${wishId}/brief`, {
        method: "PUT",
        body: buildPayload(),
      });
      setSuccess(
        "Brief 草稿已保存。确认前可继续修改；确认后再次修改会生成新版本并需要重新确认。",
      );
      router.refresh();
    } catch (caught) {
      captureError(caught);
    } finally {
      setPendingAction(null);
    }
  }

  async function handleConfirm() {
    begin();
    setPendingAction("confirm");
    try {
      await apiRequest(`/api/v1/wishes/${wishId}/brief/confirm`, {
        method: "POST",
        body: {},
      });
      setSuccess("当前 Brief 版本已确认。");
      router.refresh();
    } catch (caught) {
      captureError(caught);
    } finally {
      setPendingAction(null);
    }
  }

  async function handlePublish() {
    begin();
    setPendingAction("publish");
    try {
      await apiRequest(`/api/v1/wishes/${wishId}/brief/publish`, {
        method: "POST",
        body: {},
      });
      setSuccess(
        "Brief 已发布并设为公开，满足待建造条件后会出现在公开建造机会列表。",
      );
      router.refresh();
    } catch (caught) {
      captureError(caught);
    } finally {
      setPendingAction(null);
    }
  }

  async function handleUnpublish() {
    begin();
    setPendingAction("unpublish");
    try {
      await apiRequest(`/api/v1/wishes/${wishId}/brief/unpublish`, {
        method: "POST",
        body: {},
      });
      setSuccess("已撤回公开 Brief，公开建造机会列表将不再展示。");
      router.refresh();
    } catch (caught) {
      captureError(caught);
    } finally {
      setPendingAction(null);
    }
  }

  async function decideApplication(
    applicationId: string,
    decision: "accept" | "reject",
  ) {
    begin();
    const reason = (rejectReasons[applicationId] ?? "").trim();
    if (decision === "reject" && reason.length < 2) {
      setError("拒绝承接申请必须填写原因说明（至少 2 个字符）。");
      return;
    }
    setPendingAction(`${decision}-${applicationId}`);
    try {
      await apiRequest(
        `/api/v1/briefs/${brief?.id}/applications/${applicationId}/decision`,
        {
          method: "POST",
          body:
            decision === "accept"
              ? { decision: "accept" }
              : { decision: "reject", reason },
        },
      );
      setSuccess(
        decision === "accept"
          ? "已接受承接申请并创建建造项目；需求进入「建造中」。"
          : "已拒绝该承接申请。",
      );
      setRejectReasons((previous) => {
        const next = { ...previous };
        delete next[applicationId];
        return next;
      });
      router.refresh();
    } catch (caught) {
      captureError(caught);
    } finally {
      setPendingAction(null);
    }
  }

  const briefStatusLabel = brief
    ? (BRIEF_STATUS_LABELS[brief.status as BriefStatus] ?? brief.status)
    : null;
  const briefVisibilityLabel = brief
    ? (BRIEF_VISIBILITY_LABELS[brief.visibility as BriefVisibility] ??
      brief.visibility)
    : null;
  const currentVersionConfirmed = Boolean(
    brief &&
    brief.confirmedVersion === brief.currentVersion &&
    brief.status !== "published",
  );
  const pendingApplications = initialApplications.filter(
    (item) => item.status === "pending",
  );

  return (
    <section
      aria-label="Brief 与建造承接"
      data-testid="wish-brief-panel"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <FileCheck2 aria-hidden="true" size={18} className="text-green" />
          Brief（建造需求包）与承接申请
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {brief ? (
            <>
              <Badge
                variant={brief.status === "published" ? "green" : "neutral"}
              >
                {briefStatusLabel} · v{brief.currentVersion}
              </Badge>
              <Badge variant="neutral">{briefVisibilityLabel}</Badge>
              {currentVersionConfirmed ? (
                <Badge variant="lime">当前版本已确认</Badge>
              ) : brief.status === "published" ? (
                <Badge variant="lime">已确认并公开</Badge>
              ) : (
                <Badge variant="neutral">当前版本未确认</Badge>
              )}
            </>
          ) : (
            <Badge variant="neutral">尚未创建</Badge>
          )}
        </div>
      </div>

      <p className="mt-2 text-xs leading-6 text-muted">
        只有「已验证」或「Brief 起草中」的需求可以编辑
        Brief。已发布版本不会原地修改：确认后再修改会生成新版本、重置为草稿并需要重新确认。需求进入「待建造」或之后
        Brief 会被锁定。
      </p>

      <div className="mt-4 space-y-3">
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
      </div>

      {!canEditBrief ? (
        <Notice tone="info" className="mt-4">
          {briefLocked
            ? "需求已进入「待建造」或之后阶段，Brief 内容已锁定，不能修改。"
            : "当前需求状态不允许编辑 Brief；请先在下方「推进状态与机会评估」中将需求推进到「已验证」。"}
        </Notice>
      ) : null}

      <form onSubmit={handleSave} className="mt-5 space-y-4" noValidate>
        <div>
          <label htmlFor="brief-title" className={labelClassName}>
            Brief 标题
          </label>
          <input
            id="brief-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={140}
            disabled={!canEditBrief || pendingAction !== null}
            placeholder="例如：发票差异自动核对工具"
            className={inputClassName}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="brief-problem" className={labelClassName}>
              问题与背景（至少 20 个字符）
            </label>
            <textarea
              id="brief-problem"
              value={problemContext}
              onChange={(event) => setProblemContext(event.target.value)}
              rows={4}
              maxLength={4000}
              disabled={!canEditBrief || pendingAction !== null}
              className={textareaClassName}
            />
          </div>
          <div>
            <label htmlFor="brief-target-users" className={labelClassName}>
              目标用户（至少 5 个字符）
            </label>
            <textarea
              id="brief-target-users"
              value={targetUsers}
              onChange={(event) => setTargetUsers(event.target.value)}
              rows={4}
              maxLength={2000}
              disabled={!canEditBrief || pendingAction !== null}
              className={textareaClassName}
            />
          </div>
        </div>

        <div>
          <label htmlFor="brief-goals" className={labelClassName}>
            目标与成功定义（至少 5 个字符）
          </label>
          <textarea
            id="brief-goals"
            value={goals}
            onChange={(event) => setGoals(event.target.value)}
            rows={3}
            maxLength={2000}
            disabled={!canEditBrief || pendingAction !== null}
            className={textareaClassName}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="brief-mvp-scope" className={labelClassName}>
              MVP 范围（每行一条，至少 1 条）
            </label>
            <textarea
              id="brief-mvp-scope"
              value={mvpScopeText}
              onChange={(event) => setMvpScopeText(event.target.value)}
              rows={4}
              disabled={!canEditBrief || pendingAction !== null}
              placeholder="支持上传 PDF 发票并提取金额、税率"
              className={textareaClassName}
            />
          </div>
          <div>
            <label htmlFor="brief-non-goals" className={labelClassName}>
              非目标（每行一条，至少 1 条）
            </label>
            <textarea
              id="brief-non-goals"
              value={nonGoalsText}
              onChange={(event) => setNonGoalsText(event.target.value)}
              rows={4}
              disabled={!canEditBrief || pendingAction !== null}
              placeholder="不做自动付款或 ERP 写入"
              className={textareaClassName}
            />
          </div>
        </div>

        <div>
          <label htmlFor="brief-user-scenarios" className={labelClassName}>
            用户场景（每行一条，至少 1 条）
          </label>
          <textarea
            id="brief-user-scenarios"
            value={userScenariosText}
            onChange={(event) => setUserScenariosText(event.target.value)}
            rows={3}
            disabled={!canEditBrief || pendingAction !== null}
            className={textareaClassName}
          />
        </div>

        <div>
          <label htmlFor="brief-functional" className={labelClassName}>
            功能需求（每行一条，至少 1 条）
          </label>
          <textarea
            id="brief-functional"
            value={functionalText}
            onChange={(event) => setFunctionalText(event.target.value)}
            rows={4}
            disabled={!canEditBrief || pendingAction !== null}
            className={textareaClassName}
          />
        </div>

        <fieldset
          className="rounded-2xl border border-line bg-paper/60 p-4"
          disabled={!canEditBrief || pendingAction !== null}
        >
          <legend className="px-1 text-sm font-bold">
            验收标准（Given / When / Then，至少 1 条且每项至少 2 个字符）
          </legend>
          <div className="mt-2 space-y-3">
            {criteria.map((row, index) => (
              <div
                key={index}
                className="grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
              >
                <div>
                  <label
                    htmlFor={`brief-ac-given-${index}`}
                    className="mb-1 block text-xs font-semibold"
                  >
                    Given（前提）
                  </label>
                  <input
                    id={`brief-ac-given-${index}`}
                    value={row.given}
                    onChange={(event) =>
                      setCriteria((previous) =>
                        previous.map((item, i) =>
                          i === index
                            ? { ...item, given: event.target.value }
                            : item,
                        ),
                      )
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <label
                    htmlFor={`brief-ac-when-${index}`}
                    className="mb-1 block text-xs font-semibold"
                  >
                    When（触发）
                  </label>
                  <input
                    id={`brief-ac-when-${index}`}
                    value={row.when}
                    onChange={(event) =>
                      setCriteria((previous) =>
                        previous.map((item, i) =>
                          i === index
                            ? { ...item, when: event.target.value }
                            : item,
                        ),
                      )
                    }
                    className={inputClassName}
                  />
                </div>
                <div>
                  <label
                    htmlFor={`brief-ac-then-${index}`}
                    className="mb-1 block text-xs font-semibold"
                  >
                    Then（结果）
                  </label>
                  <input
                    id={`brief-ac-then-${index}`}
                    value={row.then}
                    onChange={(event) =>
                      setCriteria((previous) =>
                        previous.map((item, i) =>
                          i === index
                            ? { ...item, then: event.target.value }
                            : item,
                        ),
                      )
                    }
                    className={inputClassName}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11 px-3"
                  aria-label={`删除验收标准 ${index + 1}`}
                  data-testid={`brief-remove-criterion-${index}`}
                  disabled={criteria.length <= 1}
                  onClick={() =>
                    setCriteria((previous) =>
                      previous.filter((_, i) => i !== index),
                    )
                  }
                >
                  <Trash2 aria-hidden="true" size={15} />
                </Button>
              </div>
            ))}
          </div>
          <Button
            type="button"
            variant="secondary"
            className="mt-3 min-h-10 px-3 text-xs"
            data-testid="brief-add-criterion"
            onClick={() =>
              setCriteria((previous) => [
                ...previous,
                { given: "", when: "", then: "" },
              ])
            }
          >
            <Plus aria-hidden="true" size={14} />
            添加验收标准
          </Button>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="brief-risks" className={labelClassName}>
              风险与开放问题（每行一条，至少 1 条）
            </label>
            <textarea
              id="brief-risks"
              value={risksText}
              onChange={(event) => setRisksText(event.target.value)}
              rows={3}
              disabled={!canEditBrief || pendingAction !== null}
              className={textareaClassName}
            />
          </div>
          <div>
            <label htmlFor="brief-open-questions" className={labelClassName}>
              开放问题（每行一条，可选）
            </label>
            <textarea
              id="brief-open-questions"
              value={openQuestionsText}
              onChange={(event) => setOpenQuestionsText(event.target.value)}
              rows={3}
              disabled={!canEditBrief || pendingAction !== null}
              className={textareaClassName}
            />
          </div>
        </div>

        <fieldset
          className="rounded-2xl border border-line bg-paper/60 p-4"
          disabled={!canEditBrief || pendingAction !== null}
        >
          <legend className="px-1 text-sm font-bold">
            参考资料（可选，仅 http/https 链接）
          </legend>
          {links.length === 0 ? (
            <p className="mt-1 text-xs text-muted">
              未添加参考资料；不要虚构链接。
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {links.map((row, index) => (
                <div
                  key={index}
                  className="grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
                >
                  <div>
                    <label
                      htmlFor={`brief-ref-label-${index}`}
                      className="mb-1 block text-xs font-semibold"
                    >
                      名称
                    </label>
                    <input
                      id={`brief-ref-label-${index}`}
                      value={row.label}
                      onChange={(event) =>
                        setLinks((previous) =>
                          previous.map((item, i) =>
                            i === index
                              ? { ...item, label: event.target.value }
                              : item,
                          ),
                        )
                      }
                      className={inputClassName}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`brief-ref-url-${index}`}
                      className="mb-1 block text-xs font-semibold"
                    >
                      链接（可选）
                    </label>
                    <input
                      id={`brief-ref-url-${index}`}
                      value={row.url}
                      onChange={(event) =>
                        setLinks((previous) =>
                          previous.map((item, i) =>
                            i === index
                              ? { ...item, url: event.target.value }
                              : item,
                          ),
                        )
                      }
                      className={inputClassName}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-11 px-3"
                    aria-label={`删除参考资料 ${index + 1}`}
                    data-testid={`brief-remove-link-${index}`}
                    onClick={() =>
                      setLinks((previous) =>
                        previous.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 aria-hidden="true" size={15} />
                  </Button>
                </div>
              ))}
            </div>
          )}
          <Button
            type="button"
            variant="secondary"
            className="mt-3 min-h-10 px-3 text-xs"
            data-testid="brief-add-link"
            onClick={() =>
              setLinks((previous) => [...previous, { label: "", url: "" }])
            }
          >
            <Plus aria-hidden="true" size={14} />
            添加参考资料
          </Button>
        </fieldset>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            variant="primary"
            disabled={!canEditBrief || pendingAction !== null}
            data-testid="brief-save"
          >
            {pendingAction === "save" ? (
              <Loader2 aria-hidden="true" size={16} className="animate-spin" />
            ) : (
              <Save aria-hidden="true" size={16} />
            )}
            保存 Brief 草稿
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={
              !brief || brief.status === "published" || pendingAction !== null
            }
            data-testid="brief-confirm"
            onClick={() => {
              void handleConfirm();
            }}
          >
            {pendingAction === "confirm" ? (
              <Loader2 aria-hidden="true" size={16} className="animate-spin" />
            ) : (
              <CheckCircle2 aria-hidden="true" size={16} />
            )}
            确认当前版本
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={
              !brief ||
              brief.status === "published" ||
              brief.confirmedVersion !== brief.currentVersion ||
              wishStatus !== "brief_draft" ||
              wishVisibility !== "public" ||
              pendingAction !== null
            }
            data-testid="brief-publish"
            onClick={() => {
              void handlePublish();
            }}
          >
            {pendingAction === "publish" ? (
              <Loader2 aria-hidden="true" size={16} className="animate-spin" />
            ) : (
              <Globe2 aria-hidden="true" size={16} />
            )}
            发布为公开 Brief
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={
              !brief ||
              brief.status !== "published" ||
              briefLocked ||
              pendingAction !== null
            }
            data-testid="brief-unpublish"
            onClick={() => {
              void handleUnpublish();
            }}
          >
            {pendingAction === "unpublish" ? (
              <Loader2 aria-hidden="true" size={16} className="animate-spin" />
            ) : (
              <Undo2 aria-hidden="true" size={16} />
            )}
            撤回公开 Brief
          </Button>
          {brief ? (
            <a
              href={`/api/v1/wishes/${wishId}/brief/export`}
              data-testid="brief-export"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold text-ink transition-colors hover:border-green hover:text-green"
            >
              <Download aria-hidden="true" size={16} />
              导出 Markdown
            </a>
          ) : null}
        </div>
        {brief && brief.confirmedVersion !== null ? (
          <p className="text-xs text-muted">
            已确认版本：v{brief.confirmedVersion} · 确认时间：
            {formatDateTime(brief.confirmedAt)}
          </p>
        ) : null}
      </form>

      {brief ? (
        <div
          aria-label="承接申请列表"
          data-testid="brief-applications"
          className="mt-6 border-t border-line pt-5"
        >
          <h3 className="text-base font-bold">
            承接申请（{initialApplications.length}）
            {pendingApplications.length > 0 ? (
              <span className="ml-2 text-xs font-semibold text-green">
                待处理 {pendingApplications.length} 条
              </span>
            ) : null}
          </h3>
          <p className="mt-1.5 text-xs leading-5 text-muted">
            申请提交后仅为「待处理」，不代表认领。接受申请会在同一事务中创建「进行中」的建造项目并写入项目状态历史；若需求处于「待建造」，还会转入「建造中」。同一
            Brief 可接受多个不同申请人的申请。
          </p>
          {initialApplications.length === 0 ? (
            <p
              className="mt-3 rounded-xl border border-dashed border-line bg-paper/50 p-4 text-sm text-muted"
              data-testid="brief-applications-empty"
            >
              暂时没有建造者提交承接申请。Brief
              需先发布、需求处于公开且「待建造」后才会出现在公开建造机会列表。
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {initialApplications.map((application) => {
                const statusLabel =
                  BUILD_APPLICATION_STATUS_LABELS[
                    application.status as BuildApplicationStatus
                  ] ?? application.status;
                const busyAccept = pendingAction === `accept-${application.id}`;
                const busyReject = pendingAction === `reject-${application.id}`;
                return (
                  <article
                    key={application.id}
                    data-testid={`application-item-${application.id}`}
                    className="rounded-2xl border border-line bg-paper/40 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold">
                        {application.applicantDisplayName}
                      </p>
                      <Badge
                        variant={
                          application.status === "accepted"
                            ? "green"
                            : application.status === "rejected"
                              ? "neutral"
                              : "lime"
                        }
                      >
                        {statusLabel}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm leading-6 whitespace-pre-wrap text-ink/90">
                      {application.proposal}
                    </p>
                    <p className="mt-2 text-xs text-muted">
                      提交时间：{formatDateTime(application.createdAt)} ·
                      预计周期：
                      {application.estimatedDuration ?? "未填写"}
                    </p>
                    {application.portfolioUrls.length > 0 ? (
                      <ul className="mt-1.5 list-disc pl-5 text-xs">
                        {application.portfolioUrls.map((url, index) => (
                          <li key={`${index}-${url.slice(0, 16)}`}>
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="break-all text-green underline"
                            >
                              {url}
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {application.status !== "pending" ? (
                      <p className="mt-2 text-xs text-muted">
                        决定时间：{formatDateTime(application.decidedAt)}
                        {application.decisionReason
                          ? ` · 说明：${application.decisionReason}`
                          : ""}
                        {application.projectId ? " · 已创建建造项目" : ""}
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            className="min-h-10 px-3 text-xs"
                            disabled={pendingAction !== null}
                            data-testid={`accept-application-${application.id}`}
                            onClick={() => {
                              void decideApplication(application.id, "accept");
                            }}
                          >
                            {busyAccept ? (
                              <Loader2
                                aria-hidden="true"
                                size={14}
                                className="animate-spin"
                              />
                            ) : (
                              <CheckCircle2 aria-hidden="true" size={14} />
                            )}
                            接受申请并创建项目
                          </Button>
                        </div>
                        <div className="flex flex-wrap items-end gap-2">
                          <div className="min-w-[220px] flex-1">
                            <label
                              htmlFor={`reject-reason-${application.id}`}
                              className="mb-1 block text-xs font-semibold"
                            >
                              拒绝原因（拒绝时必填，至少 2 个字符）
                            </label>
                            <input
                              id={`reject-reason-${application.id}`}
                              data-testid={`reject-reason-${application.id}`}
                              value={rejectReasons[application.id] ?? ""}
                              onChange={(event) =>
                                setRejectReasons((previous) => ({
                                  ...previous,
                                  [application.id]: event.target.value,
                                }))
                              }
                              maxLength={2000}
                              disabled={pendingAction !== null}
                              className={inputClassName}
                            />
                          </div>
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-h-11 px-3 text-xs"
                            disabled={pendingAction !== null}
                            data-testid={`reject-application-${application.id}`}
                            onClick={() => {
                              void decideApplication(application.id, "reject");
                            }}
                          >
                            {busyReject ? (
                              <Loader2
                                aria-hidden="true"
                                size={14}
                                className="animate-spin"
                              />
                            ) : null}
                            拒绝申请
                          </Button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
