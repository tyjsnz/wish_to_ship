"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Eye, Loader2, Save, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  fieldErrorClassName,
  fieldHintClassName,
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
import {
  OCCURRENCE_FREQUENCIES,
  OCCURRENCE_FREQUENCY_LABELS,
  WISH_LIMITS,
  WISH_VISIBILITY_LABELS,
  type OccurrenceFrequency,
  type WishVisibility,
} from "@/modules/wish/constants";
import {
  buildWishSummary,
  emptyPublicEvidenceSummary,
  type PublicWishDetail,
  type WishCategoryDto,
  type WishPrivateDetail,
} from "@/modules/wish/dto";
import {
  hasExplicitPublicConsent,
  wishCreateSchema,
  wishUpdateSchema,
} from "@/modules/wish/validation";
import { PrivacyNotice } from "./privacy-notice";
import { PublicWishContentView } from "./public-wish-content-view";

// 2026-12-30 M2: accessible create/edit form with live public preview and explicit consent.

interface WorkspaceOption {
  slug: string;
  name: string;
}

function parseTagInput(raw: string): string[] {
  return raw
    .split(/[,，\n]/u)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function extractZodFieldErrors(error: {
  issues: Array<{
    path: PropertyKey[];
    message: string;
    code?: string;
  }>;
}): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  const push = (key: string, message: string) => {
    fields[key] = [...(fields[key] ?? []), message];
  };
  for (const issue of error.issues) {
    if (
      issue.code === "unrecognized_keys" &&
      "keys" in issue &&
      Array.isArray(issue.keys)
    ) {
      for (const key of issue.keys as PropertyKey[]) {
        push(String(key), `不支持字段「${String(key)}」`);
      }
      continue;
    }
    const key =
      issue.path.length > 0
        ? issue.path.map((part) => String(part)).join(".")
        : "_form";
    push(key, issue.message);
  }
  return fields;
}

function FieldErrors({ id, errors }: { id: string; errors?: string[] }) {
  if (!errors?.[0]) return null;
  return (
    <p id={`${id}-error`} className={fieldErrorClassName} role="alert">
      {errors[0]}
    </p>
  );
}

function describedBy(id: string, hasHint: boolean, hasError: boolean) {
  return (
    [hasHint ? `${id}-hint` : null, hasError ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined
  );
}

export function WishForm({
  mode,
  categories,
  workspaces = [],
  defaultWorkspaceSlug,
  initialWish,
}: {
  mode: "create" | "edit";
  categories: WishCategoryDto[];
  workspaces?: WorkspaceOption[];
  defaultWorkspaceSlug?: string;
  initialWish?: WishPrivateDetail;
}) {
  const router = useRouter();
  const idempotencyKeyRef = useRef<string | null>(null);

  const [title, setTitle] = useState(initialWish?.title ?? "");
  const [problemStatement, setProblemStatement] = useState(
    initialWish?.problemStatement ?? "",
  );
  const [targetUser, setTargetUser] = useState(initialWish?.targetUser ?? "");
  const [usageScenario, setUsageScenario] = useState(
    initialWish?.usageScenario ?? "",
  );
  const [occurrenceFrequency, setOccurrenceFrequency] =
    useState<OccurrenceFrequency>(initialWish?.occurrenceFrequency ?? "weekly");
  const [currentSolution, setCurrentSolution] = useState(
    initialWish?.currentSolution ?? "",
  );
  const [expectedOutcome, setExpectedOutcome] = useState(
    initialWish?.expectedOutcome ?? "",
  );
  const [impactDescription, setImpactDescription] = useState(
    initialWish?.impactDescription ?? "",
  );
  const [categoryKey, setCategoryKey] = useState(
    initialWish?.categoryKey ?? "",
  );
  const [tagsText, setTagsText] = useState(
    (initialWish?.tags ?? []).join(", "),
  );
  const [workspaceSlug, setWorkspaceSlug] = useState(
    defaultWorkspaceSlug ?? "",
  );
  // Default to minimum privilege: private until the user explicitly opts into public.
  const [visibility, setVisibility] = useState<WishVisibility>("private");
  const [confirmPublicConsent, setConfirmPublicConsent] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [idempotencyConflict, setIdempotencyConflict] = useState(false);
  const [pending, setPending] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);

  const selectedCategoryLabel =
    categories.find((category) => category.key === categoryKey)?.label ?? null;
  const previewWorkspaceName =
    workspaces.find((ws) => ws.slug === workspaceSlug)?.name ??
    initialWish?.workspaceName ??
    null;
  const effectiveVisibility: WishVisibility =
    mode === "edit" ? (initialWish?.visibility ?? "private") : visibility;

  const previewWish: PublicWishDetail = {
    publicRef: initialWish?.publicRef ?? "W-提交后生成",
    slug: initialWish?.slug ?? "preview",
    title: title.trim(),
    summary: buildWishSummary(problemStatement),
    status: initialWish?.status ?? "submitted",
    categoryKey: categoryKey || null,
    categoryLabel: selectedCategoryLabel,
    tags: parseTagInput(tagsText)
      .map((tag) => tag.toLowerCase())
      .filter((tag, index, arr) => arr.indexOf(tag) === index)
      .slice(0, WISH_LIMITS.tagMaxCount),
    occurrenceFrequency,
    createdAt: initialWish?.createdAt ?? new Date(0).toISOString(),
    updatedAt: initialWish?.updatedAt ?? new Date(0).toISOString(),
    problemStatement: problemStatement.trim(),
    targetUser: targetUser.trim(),
    usageScenario: usageScenario.trim(),
    currentSolution: currentSolution.trim(),
    expectedOutcome: expectedOutcome.trim() ? expectedOutcome.trim() : null,
    impactDescription: impactDescription.trim()
      ? impactDescription.trim()
      : null,
    // 2026-12-31 M3: preview carries the same 8-key summary shape (all zero, no fake data).
    evidenceSummary: emptyPublicEvidenceSummary(),
  };

  function updateVisibility(next: WishVisibility) {
    setVisibility(next);
    // Never carry an earlier consent tick silently across a private switch.
    setConfirmPublicConsent(false);
    setFieldErrors((prev) => {
      const nextErrors = { ...prev };
      delete nextErrors.visibility;
      delete nextErrors.confirmPublicConsent;
      return nextErrors;
    });
  }

  function resetEditFields() {
    if (!initialWish) return;
    setTitle(initialWish.title);
    setProblemStatement(initialWish.problemStatement);
    setTargetUser(initialWish.targetUser);
    setUsageScenario(initialWish.usageScenario);
    setOccurrenceFrequency(initialWish.occurrenceFrequency);
    setCurrentSolution(initialWish.currentSolution);
    setExpectedOutcome(initialWish.expectedOutcome ?? "");
    setImpactDescription(initialWish.impactDescription ?? "");
    setCategoryKey(initialWish.categoryKey ?? "");
    setTagsText(initialWish.tags.join(", "));
    setFieldErrors({});
    setFormError(null);
    setSavedNotice(null);
  }

  function buildEditPatch() {
    if (!initialWish) return null;
    const patch: Record<string, unknown> = {};
    if (title.trim() !== initialWish.title) patch.title = title;
    if (problemStatement.trim() !== initialWish.problemStatement) {
      patch.problemStatement = problemStatement;
    }
    if (targetUser.trim() !== initialWish.targetUser) {
      patch.targetUser = targetUser;
    }
    if (usageScenario.trim() !== initialWish.usageScenario) {
      patch.usageScenario = usageScenario;
    }
    if (occurrenceFrequency !== initialWish.occurrenceFrequency) {
      patch.occurrenceFrequency = occurrenceFrequency;
    }
    if (currentSolution.trim() !== initialWish.currentSolution) {
      patch.currentSolution = currentSolution;
    }
    if ((expectedOutcome.trim() || null) !== initialWish.expectedOutcome) {
      patch.expectedOutcome = expectedOutcome;
    }
    if ((impactDescription.trim() || null) !== initialWish.impactDescription) {
      patch.impactDescription = impactDescription;
    }
    if ((categoryKey || null) !== initialWish.categoryKey) {
      patch.categoryKey = categoryKey || null;
    }
    const normalizedTags = parseTagInput(tagsText).map((tag) =>
      tag.toLowerCase(),
    );
    if (
      normalizedTags.length !== initialWish.tags.length ||
      normalizedTags.some((tag, index) => tag !== initialWish.tags[index])
    ) {
      patch.tags = parseTagInput(tagsText);
    }
    return patch;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSavedNotice(null);
    setFieldErrors({});
    setIdempotencyConflict(false);

    const contentPayload = {
      title,
      problemStatement,
      targetUser,
      usageScenario,
      occurrenceFrequency,
      currentSolution,
      expectedOutcome: expectedOutcome.trim() ? expectedOutcome : null,
      impactDescription: impactDescription.trim() ? impactDescription : null,
      categoryKey: categoryKey || null,
      tags: parseTagInput(tagsText),
    };

    const candidate =
      mode === "create"
        ? {
            ...contentPayload,
            visibility,
            workspaceSlug: workspaceSlug || undefined,
            confirmPublicConsent:
              visibility === "public" ? confirmPublicConsent : undefined,
          }
        : (buildEditPatch() ?? {});

    if (mode === "edit" && Object.keys(candidate).length === 0) {
      setSavedNotice("没有检测到内容变化，无需保存。");
      return;
    }

    const schema = mode === "create" ? wishCreateSchema : wishUpdateSchema;
    const clientCheck = schema.safeParse(candidate);
    if (!clientCheck.success) {
      setFieldErrors(extractZodFieldErrors(clientCheck.error));
      setFormError("请先修正表单中标记的错误后再提交。");
      return;
    }

    if (
      mode === "create" &&
      !hasExplicitPublicConsent(visibility, confirmPublicConsent)
    ) {
      setFieldErrors({
        confirmPublicConsent: ["公开需求必须勾选确认公开授权"],
      });
      setFormError("公开需求前请先阅读并确认公开授权说明。");
      return;
    }

    setPending(true);
    try {
      if (mode === "create") {
        // Generated once per mounted form instance so retries of the same
        // user intent replay safely instead of creating duplicates.
        const idempotencyKey = (idempotencyKeyRef.current ??=
          crypto.randomUUID());
        const response = await apiRequest<{ wish: WishPrivateDetail }>(
          "/api/v1/wishes",
          {
            method: "POST",
            body: candidate,
            headers: { "Idempotency-Key": idempotencyKey },
          },
        );
        router.push(`/wishes/edit/${response.wish.id}?created=1`);
        router.refresh();
        return;
      }

      const wishId = initialWish?.id;
      if (!wishId) {
        throw new Error("缺少需求 ID，无法保存修改。");
      }
      await apiRequest<{ wish: WishPrivateDetail }>(
        `/api/v1/wishes/${wishId}`,
        {
          method: "PATCH",
          body: candidate,
        },
      );
      setSavedNotice("修改已保存。若当前为公开状态，公开页内容已同步更新。");
      router.refresh();
      setPending(false);
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        setFieldErrors(caught.fields);
        if (caught.code === "IDEMPOTENCY_CONFLICT") {
          setIdempotencyConflict(true);
        }
        if (caught.code === "WISH_ALREADY_ARCHIVED") {
          router.refresh();
        }
      }
      setFormError(messageFromClientError(caught));
      setPending(false);
    }
  }

  const alerts = (
    <>
      {savedNotice ? <Notice tone="success">{savedNotice}</Notice> : null}
      {formError ? (
        <Notice tone="error" className="mt-4">
          <p>{formError}</p>
          {fieldErrors._form?.[0] ? (
            <p className="mt-1 text-xs">{fieldErrors._form[0]}</p>
          ) : null}
        </Notice>
      ) : null}

      {idempotencyConflict ? (
        <div className="mt-3">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              idempotencyKeyRef.current = crypto.randomUUID();
              setIdempotencyConflict(false);
              setFormError(null);
            }}
          >
            我已修改内容，更换提交标识后重试
          </Button>
        </div>
      ) : null}
    </>
  );

  const fieldsContent: ReactNode = (
    <div className="mt-6 space-y-5">
      <div>
        <label htmlFor="wish-title" className={labelClassName}>
          标题{" "}
          <span className="text-red-700" aria-hidden="true">
            *
          </span>
        </label>
        <input
          id="wish-title"
          name="title"
          required
          maxLength={WISH_LIMITS.titleMax}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={inputClassName}
          aria-invalid={Boolean(fieldErrors.title)}
          aria-describedby={describedBy(
            "wish-title",
            true,
            Boolean(fieldErrors.title),
          )}
          placeholder="一句话说清具体要解决的问题，例如：自动整理每周发票文件"
        />
        <p id="wish-title-hint" className={fieldHintClassName}>
          {WISH_LIMITS.titleMin}–{WISH_LIMITS.titleMax} 个字符，当前{" "}
          {title.trim().length} 字。
        </p>
        <FieldErrors id="wish-title" errors={fieldErrors.title} />
      </div>

      <div>
        <label htmlFor="wish-problem" className={labelClassName}>
          问题描述{" "}
          <span className="text-red-700" aria-hidden="true">
            *
          </span>
        </label>
        <textarea
          id="wish-problem"
          name="problemStatement"
          required
          rows={5}
          maxLength={WISH_LIMITS.problemMax}
          value={problemStatement}
          onChange={(event) => setProblemStatement(event.target.value)}
          className={textareaClassName}
          aria-invalid={Boolean(fieldErrors.problemStatement)}
          aria-describedby={describedBy(
            "wish-problem",
            true,
            Boolean(fieldErrors.problemStatement),
          )}
          placeholder="具体哪里卡住了？现在每次要花多少时间、出现什么错误或损失？请不要写入真实客户姓名、邮箱或内部机密数据。"
        />
        <p id="wish-problem-hint" className={fieldHintClassName}>
          至少 {WISH_LIMITS.problemMin}{" "}
          个字符。公开后这段内容会完整展示在预览与公开页中。
        </p>
        <FieldErrors id="wish-problem" errors={fieldErrors.problemStatement} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="wish-target-user" className={labelClassName}>
            目标用户 / 角色{" "}
            <span className="text-red-700" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="wish-target-user"
            name="targetUser"
            required
            maxLength={WISH_LIMITS.targetUserMax}
            value={targetUser}
            onChange={(event) => setTargetUser(event.target.value)}
            className={inputClassName}
            aria-invalid={Boolean(fieldErrors.targetUser)}
            aria-describedby={describedBy(
              "wish-target-user",
              true,
              Boolean(fieldErrors.targetUser),
            )}
            placeholder="例如：小型电商团队的财务运营"
          />
          <p id="wish-target-user-hint" className={fieldHintClassName}>
            谁会真实遇到这个问题？（至少 {WISH_LIMITS.targetUserMin} 字）
          </p>
          <FieldErrors id="wish-target-user" errors={fieldErrors.targetUser} />
        </div>

        <div>
          <label htmlFor="wish-occurrence" className={labelClassName}>
            发生频率{" "}
            <span className="text-red-700" aria-hidden="true">
              *
            </span>
          </label>
          <select
            id="wish-occurrence"
            name="occurrenceFrequency"
            required
            value={occurrenceFrequency}
            onChange={(event) =>
              setOccurrenceFrequency(event.target.value as OccurrenceFrequency)
            }
            className={selectClassName}
            aria-invalid={Boolean(fieldErrors.occurrenceFrequency)}
            aria-describedby={describedBy(
              "wish-occurrence",
              false,
              Boolean(fieldErrors.occurrenceFrequency),
            )}
          >
            {OCCURRENCE_FREQUENCIES.map((value) => (
              <option key={value} value={value}>
                {OCCURRENCE_FREQUENCY_LABELS[value]}
              </option>
            ))}
          </select>
          <FieldErrors
            id="wish-occurrence"
            errors={fieldErrors.occurrenceFrequency}
          />
        </div>
      </div>

      <div>
        <label htmlFor="wish-scenario" className={labelClassName}>
          使用场景{" "}
          <span className="text-red-700" aria-hidden="true">
            *
          </span>
        </label>
        <textarea
          id="wish-scenario"
          name="usageScenario"
          required
          rows={3}
          maxLength={WISH_LIMITS.usageScenarioMax}
          value={usageScenario}
          onChange={(event) => setUsageScenario(event.target.value)}
          className={textareaClassName}
          aria-invalid={Boolean(fieldErrors.usageScenario)}
          aria-describedby={describedBy(
            "wish-scenario",
            true,
            Boolean(fieldErrors.usageScenario),
          )}
          placeholder="在什么时间、用什么工具、按什么步骤触发这个问题？"
        />
        <p id="wish-scenario-hint" className={fieldHintClassName}>
          描述具体发生过程，至少 {WISH_LIMITS.usageScenarioMin} 个字符。
        </p>
        <FieldErrors id="wish-scenario" errors={fieldErrors.usageScenario} />
      </div>

      <div>
        <label htmlFor="wish-current-solution" className={labelClassName}>
          当前解决办法{" "}
          <span className="text-red-700" aria-hidden="true">
            *
          </span>
        </label>
        <textarea
          id="wish-current-solution"
          name="currentSolution"
          required
          rows={3}
          maxLength={WISH_LIMITS.currentSolutionMax}
          value={currentSolution}
          onChange={(event) => setCurrentSolution(event.target.value)}
          className={textareaClassName}
          aria-invalid={Boolean(fieldErrors.currentSolution)}
          aria-describedby={describedBy(
            "wish-current-solution",
            true,
            Boolean(fieldErrors.currentSolution),
          )}
          placeholder="现在是怎么凑合解决的？如果完全没有替代办法，可填写“目前没有解决办法”。"
        />
        <p id="wish-current-solution-hint" className={fieldHintClassName}>
          必填（至少 {WISH_LIMITS.currentSolutionMin}{" "}
          字）。如没有替代方案，直接填“目前没有解决办法”即可，不能留空。
        </p>
        <FieldErrors
          id="wish-current-solution"
          errors={fieldErrors.currentSolution}
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="wish-category" className={labelClassName}>
            类别 <span className="font-normal text-muted">（可选）</span>
          </label>
          <select
            id="wish-category"
            name="categoryKey"
            value={categoryKey}
            onChange={(event) => setCategoryKey(event.target.value)}
            className={selectClassName}
            aria-invalid={Boolean(fieldErrors.categoryKey)}
            aria-describedby={describedBy(
              "wish-category",
              false,
              Boolean(fieldErrors.categoryKey),
            )}
          >
            <option value="">不指定类别</option>
            {categories.map((category) => (
              <option key={category.key} value={category.key}>
                {category.label}
              </option>
            ))}
          </select>
          <FieldErrors id="wish-category" errors={fieldErrors.categoryKey} />
        </div>

        <div>
          <label htmlFor="wish-tags" className={labelClassName}>
            标签 <span className="font-normal text-muted">（可选）</span>
          </label>
          <input
            id="wish-tags"
            name="tags"
            value={tagsText}
            onChange={(event) => setTagsText(event.target.value)}
            className={inputClassName}
            aria-invalid={Boolean(fieldErrors.tags)}
            aria-describedby={describedBy(
              "wish-tags",
              true,
              Boolean(fieldErrors.tags),
            )}
            placeholder="例如：发票, 自动化"
          />
          <p id="wish-tags-hint" className={fieldHintClassName}>
            用逗号分隔，最多 {WISH_LIMITS.tagMaxCount} 个，自动去重并转小写。
          </p>
          <FieldErrors id="wish-tags" errors={fieldErrors.tags} />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="wish-expected" className={labelClassName}>
            期望结果 <span className="font-normal text-muted">（可选）</span>
          </label>
          <textarea
            id="wish-expected"
            name="expectedOutcome"
            rows={3}
            maxLength={WISH_LIMITS.optionalTextMax}
            value={expectedOutcome}
            onChange={(event) => setExpectedOutcome(event.target.value)}
            className={textareaClassName}
            aria-invalid={Boolean(fieldErrors.expectedOutcome)}
            aria-describedby={describedBy(
              "wish-expected",
              true,
              Boolean(fieldErrors.expectedOutcome),
            )}
            placeholder="希望达到什么可衡量的结果？"
          />
          <p id="wish-expected-hint" className={fieldHintClassName}>
            例如：每周处理时间从 4 小时降到 30 分钟。
          </p>
          <FieldErrors
            id="wish-expected"
            errors={fieldErrors.expectedOutcome}
          />
        </div>

        <div>
          <label htmlFor="wish-impact" className={labelClassName}>
            影响 / 损失 <span className="font-normal text-muted">（可选）</span>
          </label>
          <textarea
            id="wish-impact"
            name="impactDescription"
            rows={3}
            maxLength={WISH_LIMITS.optionalTextMax}
            value={impactDescription}
            onChange={(event) => setImpactDescription(event.target.value)}
            className={textareaClassName}
            aria-invalid={Boolean(fieldErrors.impactDescription)}
            aria-describedby={describedBy(
              "wish-impact",
              true,
              Boolean(fieldErrors.impactDescription),
            )}
            placeholder="不解决会带来什么影响？（请勿写客户隐私数据）"
          />
          <p id="wish-impact-hint" className={fieldHintClassName}>
            描述时间、人力或业务影响，避免客户名称。
          </p>
          <FieldErrors
            id="wish-impact"
            errors={fieldErrors.impactDescription}
          />
        </div>
      </div>

      {mode === "edit" ? (
        <div className="rounded-xl border border-line bg-paper p-4 text-sm leading-6">
          <p>
            当前可见性：
            <strong className="ml-1">
              {WISH_VISIBILITY_LABELS[initialWish?.visibility ?? "private"]}
            </strong>
          </p>
          <p className="mt-1 text-xs text-muted">
            内容保存不会自动改变可见性；如需公开或转私有，请使用右侧/下方独立的“可见性设置”。所属用户或工作区在创建后不可通过本表单变更。
          </p>
        </div>
      ) : (
        <>
          <fieldset>
            <legend className={labelClassName}>
              可见性{" "}
              <span className="text-red-700" aria-hidden="true">
                *
              </span>
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["private", "public"] as const).map((option) => {
                const selected = visibility === option;
                return (
                  <label
                    key={option}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                      selected
                        ? "border-green bg-green-soft/60"
                        : "border-line bg-white hover:bg-paper"
                    }`}
                  >
                    <input
                      type="radio"
                      name="visibility"
                      value={option}
                      checked={selected}
                      onChange={() => updateVisibility(option)}
                      className="mt-1 accent-green"
                    />
                    <span>
                      <span className="block text-sm font-bold">
                        {option === "private"
                          ? "私有（默认推荐）"
                          : "公开到需求市场"}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-muted">
                        {option === "private"
                          ? "仅本人或所属工作区成员可见，不进入公开列表。"
                          : "匿名访客也能查看预览中的全部公开字段，需勾选授权确认。"}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            <FieldErrors id="wish-visibility" errors={fieldErrors.visibility} />
          </fieldset>

          <div>
            <label htmlFor="wish-workspace" className={labelClassName}>
              归属工作区{" "}
              <span className="font-normal text-muted">（可选）</span>
            </label>
            <select
              id="wish-workspace"
              name="workspaceSlug"
              value={workspaceSlug}
              onChange={(event) => setWorkspaceSlug(event.target.value)}
              className={selectClassName}
              aria-invalid={Boolean(fieldErrors.workspaceSlug)}
              aria-describedby={describedBy(
                "wish-workspace",
                true,
                Boolean(fieldErrors.workspaceSlug),
              )}
            >
              <option value="">个人需求（不属于任何工作区）</option>
              {workspaces.map((workspace) => (
                <option key={workspace.slug} value={workspace.slug}>
                  {workspace.name}（{workspace.slug}）
                </option>
              ))}
            </select>
            <p id="wish-workspace-hint" className={fieldHintClassName}>
              归属工作区后，该工作区成员可见私有内容；公开后仍只展示白名单字段，不暴露工作区名称。
            </p>
            <FieldErrors
              id="wish-workspace"
              errors={fieldErrors.workspaceSlug}
            />
          </div>
        </>
      )}
    </div>
  );

  const previewBlock = (
    <section
      aria-label="公开内容预览区"
      className="rounded-[22px] border border-line bg-paper/70 p-4 sm:p-5"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <Eye aria-hidden="true" size={18} className="text-green" />
          {effectiveVisibility === "public"
            ? "公开内容实时预览"
            : "公开预览（当前为私有，不会发布）"}
        </h2>
        <button
          type="button"
          onClick={() => setPreviewOpen((open) => !open)}
          aria-expanded={previewOpen}
          className="rounded-lg px-2 py-1 text-xs font-semibold text-green hover:bg-green-soft"
        >
          {previewOpen ? "收起预览" : "展开预览"}
        </button>
      </div>
      {previewOpen ? (
        effectiveVisibility === "public" ? (
          <div data-testid="public-wish-preview">
            <PublicWishContentView wish={previewWish} isPreview />
          </div>
        ) : (
          <div
            data-testid="private-wish-preview-note"
            className="rounded-card border border-dashed border-line bg-white p-5 text-sm leading-6 text-muted"
          >
            当前选择<strong>私有</strong>
            ：提交后不会生成公开页面，也不会出现在发现页。切换到上方「公开到需求市场」可查看与公开页面完全一致的字段预览。
          </div>
        )
      ) : null}
    </section>
  );

  if (mode === "edit") {
    return (
      <form
        onSubmit={handleSubmit}
        noValidate
        aria-label="编辑需求表单"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-7"
      >
        <h2 className="text-lg font-bold">编辑问题内容</h2>
        {alerts}
        {fieldsContent}
        <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-line pt-6">
          <Button
            type="submit"
            disabled={pending || initialWish?.status === "archived"}
          >
            {pending ? (
              <Loader2 aria-hidden="true" size={17} className="animate-spin" />
            ) : (
              <Save aria-hidden="true" size={17} />
            )}
            {pending ? "正在保存…" : "保存修改"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={resetEditFields}
          >
            放弃未保存修改
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="提交需求表单">
      <div className="grid items-start gap-6 lg:grid-cols-[1.08fr_0.92fr]">
        <section className="rounded-[22px] border border-line bg-white p-5 sm:p-7">
          <h2 className="text-lg font-bold">问题与场景</h2>
          {fieldsContent}
        </section>

        <div className="space-y-6 lg:sticky lg:top-24">
          <section
            aria-label="隐私与公开确认"
            className="rounded-[22px] border border-line bg-white p-5 sm:p-7"
          >
            <h2 className="text-lg font-bold">隐私确认与提交</h2>
            {alerts}
            <div className="mt-4">
              <PrivacyNotice
                visibility={visibility}
                workspaceName={previewWorkspaceName}
              />
            </div>

            {visibility === "public" ? (
              <div className="mt-5 rounded-xl border border-line bg-paper p-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    name="confirmPublicConsent"
                    checked={confirmPublicConsent}
                    onChange={(event) =>
                      setConfirmPublicConsent(event.target.checked)
                    }
                    aria-invalid={Boolean(fieldErrors.confirmPublicConsent)}
                    aria-describedby={
                      fieldErrors.confirmPublicConsent?.[0]
                        ? "confirm-public-consent-error"
                        : undefined
                    }
                    className="mt-1 size-4 shrink-0 accent-green"
                  />
                  <span className="text-sm leading-6 font-semibold">
                    我已核对下方公开预览，确认其中不含联系方式或客户隐私，并明确授权将上述字段向所有人公开。
                  </span>
                </label>
                <FieldErrors
                  id="confirm-public-consent"
                  errors={fieldErrors.confirmPublicConsent}
                />
              </div>
            ) : null}

            <Button
              type="submit"
              disabled={pending}
              className="mt-6 w-full"
              size="lg"
            >
              {pending ? (
                <Loader2
                  aria-hidden="true"
                  size={18}
                  className="animate-spin"
                />
              ) : (
                <Send aria-hidden="true" size={18} />
              )}
              {pending
                ? "正在提交…"
                : visibility === "public"
                  ? "确认公开并提交需求"
                  : "以私有方式提交需求"}
            </Button>
            <p className="mt-3 text-xs leading-5 text-muted">
              提交成功后初始状态固定为「已提交」（submitted）。之后可在需求详情页补充证据、推进分诊与验证，并填写五维机会评估。
            </p>
          </section>

          {previewBlock}
        </div>
      </div>
    </form>
  );
}
