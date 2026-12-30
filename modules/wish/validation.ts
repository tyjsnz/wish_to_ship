import { z } from "zod";

import {
  OCCURRENCE_FREQUENCIES,
  PUBLIC_WISH_SORTS,
  PUBLIC_WISH_STATUSES,
  WISH_CATEGORY_KEY_PATTERN,
  WISH_LIMITS,
  WISH_STATUSES,
  WISH_VISIBILITIES,
  WORKSPACE_SLUG_PATTERN,
} from "./constants";

// 2026-12-30 M2: Zod 4 校验；所有输入先 trim，strict 拒绝 status/visibility 等越权字段混入。

const trimmedRequired = (
  min: number,
  max: number,
  label: string,
  minMessage?: string,
) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z
      .string()
      .min(min, minMessage ?? `${label}至少需要 ${min} 个字符`)
      .max(max, `${label}不能超过 ${max} 个字符`),
  );

function superRefineTagList(
  tags: readonly string[],
  ctx: z.RefinementCtx,
): void {
  if (tags.length > WISH_LIMITS.tagMaxCount) {
    ctx.addIssue({
      code: "custom",
      message: `最多添加 ${WISH_LIMITS.tagMaxCount} 个标签`,
    });
    return;
  }
  for (const raw of tags) {
    const tag = raw.trim();
    if (tag.length === 0) {
      ctx.addIssue({ code: "custom", message: "标签不能为空" });
      return;
    }
    if (tag.length > WISH_LIMITS.tagMaxLength) {
      ctx.addIssue({
        code: "custom",
        message: `每个标签不能超过 ${WISH_LIMITS.tagMaxLength} 个字符`,
      });
      return;
    }
    if (!/^[^<>\u0000-\u001F]+$/u.test(tag)) {
      ctx.addIssue({ code: "custom", message: "标签包含不支持的字符" });
      return;
    }
  }
}

const tagArrayBaseSchema = z
  .array(z.string(), { error: "标签必须为文本数组" })
  .superRefine(superRefineTagList);

export function normalizeWishTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const normalized = raw.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

const categoryKeyCreateSchema = z.preprocess(
  (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === "string" && value.trim() === "") return null;
    return typeof value === "string" ? value.trim().toLowerCase() : value;
  },
  z
    .string()
    .regex(new RegExp(WISH_CATEGORY_KEY_PATTERN), "类别格式不正确")
    .nullable(),
);

const categoryKeyUpdateSchema = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === "string" && value.trim() === "") return null;
    return typeof value === "string" ? value.trim().toLowerCase() : value;
  },
  z
    .string()
    .regex(new RegExp(WISH_CATEGORY_KEY_PATTERN), "类别格式不正确")
    .nullable()
    .optional(),
);

const createOptionalText = (max: number, label: string) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null) return null;
      if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed === "" ? null : trimmed;
      }
      return value;
    },
    z.string().max(max, `${label}不能超过 ${max} 个字符`).nullable(),
  );

const updateOptionalText = (max: number, label: string) =>
  z.preprocess(
    (value) => {
      if (value === undefined) return undefined;
      if (value === null) return null;
      if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed === "" ? null : trimmed;
      }
      return value;
    },
    z.string().max(max, `${label}不能超过 ${max} 个字符`).nullable().optional(),
  );

const workspaceSlugOptional = z.preprocess(
  (value) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value === "string" && value.trim() === "") return undefined;
    return typeof value === "string" ? value.trim() : value;
  },
  z
    .string()
    .regex(new RegExp(WORKSPACE_SLUG_PATTERN), "工作区标识格式不正确")
    .optional(),
);

export const wishCreateSchema = z
  .object({
    title: trimmedRequired(WISH_LIMITS.titleMin, WISH_LIMITS.titleMax, "标题"),
    problemStatement: trimmedRequired(
      WISH_LIMITS.problemMin,
      WISH_LIMITS.problemMax,
      "问题描述",
    ),
    targetUser: trimmedRequired(
      WISH_LIMITS.targetUserMin,
      WISH_LIMITS.targetUserMax,
      "目标用户",
    ),
    usageScenario: trimmedRequired(
      WISH_LIMITS.usageScenarioMin,
      WISH_LIMITS.usageScenarioMax,
      "使用场景",
    ),
    occurrenceFrequency: z.enum(OCCURRENCE_FREQUENCIES, {
      error: "请选择有效的发生频率",
    }),
    currentSolution: trimmedRequired(
      WISH_LIMITS.currentSolutionMin,
      WISH_LIMITS.currentSolutionMax,
      "当前解决办法",
      "请填写当前解决办法；如没有可填写“目前没有解决办法”",
    ),
    expectedOutcome: createOptionalText(
      WISH_LIMITS.optionalTextMax,
      "期望结果",
    ),
    impactDescription: createOptionalText(
      WISH_LIMITS.optionalTextMax,
      "影响说明",
    ),
    categoryKey: categoryKeyCreateSchema,
    tags: tagArrayBaseSchema
      .optional()
      .transform((tags) => normalizeWishTags(tags ?? [])),
    visibility: z.enum(WISH_VISIBILITIES, { error: "请选择公开或私有" }),
    workspaceSlug: workspaceSlugOptional,
    confirmPublicConsent: z.boolean().optional(),
  })
  .strict();

export const wishUpdateSchema = z
  .object({
    title: trimmedRequired(
      WISH_LIMITS.titleMin,
      WISH_LIMITS.titleMax,
      "标题",
    ).optional(),
    problemStatement: trimmedRequired(
      WISH_LIMITS.problemMin,
      WISH_LIMITS.problemMax,
      "问题描述",
    ).optional(),
    targetUser: trimmedRequired(
      WISH_LIMITS.targetUserMin,
      WISH_LIMITS.targetUserMax,
      "目标用户",
    ).optional(),
    usageScenario: trimmedRequired(
      WISH_LIMITS.usageScenarioMin,
      WISH_LIMITS.usageScenarioMax,
      "使用场景",
    ).optional(),
    occurrenceFrequency: z
      .enum(OCCURRENCE_FREQUENCIES, { error: "请选择有效的发生频率" })
      .optional(),
    currentSolution: trimmedRequired(
      WISH_LIMITS.currentSolutionMin,
      WISH_LIMITS.currentSolutionMax,
      "当前解决办法",
      "请填写当前解决办法；如没有可填写“目前没有解决办法”",
    ).optional(),
    expectedOutcome: updateOptionalText(
      WISH_LIMITS.optionalTextMax,
      "期望结果",
    ),
    impactDescription: updateOptionalText(
      WISH_LIMITS.optionalTextMax,
      "影响说明",
    ),
    categoryKey: categoryKeyUpdateSchema,
    tags: tagArrayBaseSchema
      .transform((tags) => normalizeWishTags(tags))
      .optional(),
  })
  .strict()
  .refine(
    (value) => Object.values(value).some((entry) => entry !== undefined),
    { message: "请至少修改一项需求内容" },
  );

export const wishVisibilityInputSchema = z
  .object({
    visibility: z.enum(WISH_VISIBILITIES, { error: "请选择公开或私有" }),
    confirmPublicConsent: z.boolean().optional(),
  })
  .strict();

export const wishArchiveInputSchema = z
  .object({
    reason: updateOptionalText(WISH_LIMITS.archiveReasonMax, "归档原因")
      .transform((value) => value ?? undefined)
      .optional(),
  })
  .strict();

const pageSchema = z.preprocess(
  (value) =>
    value === undefined || value === "" || value === null ? undefined : value,
  z.coerce
    .number()
    .int("页码必须为整数")
    .min(1, "页码至少为 1")
    .max(100_000, "页码超出范围")
    .default(1),
);

const limitSchema = z.preprocess(
  (value) =>
    value === undefined || value === "" || value === null ? undefined : value,
  z.coerce
    .number()
    .int("每页数量必须为整数")
    .min(1, "每页数量至少为 1")
    .max(WISH_LIMITS.maxLimit, `每页数量最多 ${WISH_LIMITS.maxLimit} 条`)
    .default(WISH_LIMITS.defaultLimit),
);

const queryTextSchema = z.preprocess(
  (value) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed === "" ? undefined : trimmed;
  },
  z
    .string()
    .max(
      WISH_LIMITS.queryMaxLength,
      `搜索词不能超过 ${WISH_LIMITS.queryMaxLength} 个字符`,
    )
    .optional(),
);

const tagFilterSchema = z.preprocess(
  (value) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "string") return value;
    const trimmed = value.trim().toLowerCase();
    return trimmed === "" ? undefined : trimmed;
  },
  z
    .string()
    .max(WISH_LIMITS.tagMaxLength)
    .regex(/^[^<>\u0000-\u001F]+$/u, "标签筛选格式不正确")
    .optional(),
);

// 2026-12-30 M2: native GET forms submit unselected <select> options as "".
const emptyStringToUndefined = (value: unknown) =>
  value === undefined || value === null || value === "" ? undefined : value;

export const publicWishQuerySchema = z
  .object({
    q: queryTextSchema,
    status: z.preprocess(
      emptyStringToUndefined,
      z
        .enum(PUBLIC_WISH_STATUSES, { error: "不支持的公开状态筛选" })
        .optional(),
    ),
    category: z.preprocess(
      (value) => {
        if (value === undefined || value === null || value === "") {
          return undefined;
        }
        return typeof value === "string" ? value.trim().toLowerCase() : value;
      },
      z
        .string()
        .regex(new RegExp(WISH_CATEGORY_KEY_PATTERN), "类别筛选格式不正确")
        .optional(),
    ),
    tag: tagFilterSchema,
    sort: z.preprocess(
      emptyStringToUndefined,
      z
        .enum(PUBLIC_WISH_SORTS, { error: "不支持的排序方式" })
        .default("newest"),
    ),
    page: pageSchema,
    limit: limitSchema,
  })
  .strict();

export const privateWishQuerySchema = z
  .object({
    workspaceSlug: workspaceSlugOptional,
    status: z.preprocess(
      emptyStringToUndefined,
      z.enum(WISH_STATUSES, { error: "不支持的状态筛选" }).optional(),
    ),
    visibility: z.preprocess(
      emptyStringToUndefined,
      z.enum(WISH_VISIBILITIES, { error: "不支持的可见性筛选" }).optional(),
    ),
    q: queryTextSchema,
    sort: z.preprocess(
      emptyStringToUndefined,
      z
        .enum(PUBLIC_WISH_SORTS, { error: "不支持的排序方式" })
        .default("newest"),
    ),
    page: pageSchema,
    limit: limitSchema,
  })
  .strict();

// 2026-12-31 M3 (ADR-0005 §4): strict transition input. Reason/exception role rules run after
// 404/403 authorization inside the service so non-Moderator exception requests get 403 first.
export const wishTransitionInputSchema = z
  .object({
    toStatus: z.enum(WISH_STATUSES, { error: "请选择有效的目标状态" }),
    reason: updateOptionalText(
      WISH_LIMITS.archiveReasonMax,
      "流转原因",
    ).transform((value) => value ?? undefined),
    categoryKey: categoryKeyUpdateSchema,
    exceptionApproved: z.boolean().default(false),
  })
  .strict();

export const moderationWishQuerySchema = z
  .object({
    status: z.preprocess(
      emptyStringToUndefined,
      z
        .enum([...PUBLIC_WISH_STATUSES, "archived"] as const, {
          error: "不支持的公开状态筛选",
        })
        .optional(),
    ),
    q: queryTextSchema,
    page: pageSchema,
    limit: limitSchema,
  })
  .strict();

export type WishCreateInput = z.infer<typeof wishCreateSchema>;
export type WishUpdateInput = z.infer<typeof wishUpdateSchema>;
export type WishVisibilityInput = z.infer<typeof wishVisibilityInputSchema>;
export type WishArchiveInput = z.infer<typeof wishArchiveInputSchema>;
export type WishTransitionInput = z.infer<typeof wishTransitionInputSchema>;
export type ModerationWishQuery = z.infer<typeof moderationWishQuerySchema>;
export type PublicWishQuery = z.infer<typeof publicWishQuerySchema>;
export type PrivateWishQuery = z.infer<typeof privateWishQuerySchema>;

/**
 * Convert URLSearchParams (or Next searchParams record) into a plain object for
 * strict query schemas. Array values from repeated params take their first entry.
 */
export function searchParamsToObject(
  source: URLSearchParams | Record<string, string | string[] | undefined>,
): Record<string, unknown> {
  if (source instanceof URLSearchParams) {
    const result: Record<string, unknown> = {};
    for (const key of new Set(source.keys())) {
      result[key] = source.get(key) ?? undefined;
    }
    return result;
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    result[key] = Array.isArray(value) ? value[0] : value;
  }
  return result;
}

/** Pure cross-field consent guard (C-07): public visibility requires explicit opt-in. */
export function hasExplicitPublicConsent(
  visibility: "public" | "private",
  confirmPublicConsent: boolean | undefined,
): boolean {
  return visibility !== "public" || confirmPublicConsent === true;
}

export const WISH_IDEMPOTENCY_KEY_SCHEMA = z
  .string()
  .trim()
  .min(1)
  .max(WISH_LIMITS.idempotencyKeyMaxLength);
