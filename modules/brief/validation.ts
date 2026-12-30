import { z } from "zod";

import {
  WISH_CATEGORY_KEY_PATTERN,
  WISH_LIMITS,
} from "@/modules/wish/constants";
import { BRIEF_LIMITS, BRIEF_FIELD_LABELS } from "./constants";

// 2026-12-31 M4 (ADR-0006 §1): Brief input validation. Drafts may be incomplete; completeness
// is enforced by `findBriefCompletenessIssues` on confirm/publish.

const L = BRIEF_LIMITS;

function trimmedText(min: number, max: number, label: string) {
  return z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z
      .string()
      .min(min, `${label}至少需要 ${min} 个字符`)
      .max(max, `${label}不能超过 ${max} 个字符`),
  );
}

const shortUrlSchema = z
  .string()
  .trim()
  .min(8, "链接长度不足")
  .max(L.referenceUrlMax, "链接长度超出上限")
  .superRefine((value, ctx) => {
    const lower = value.toLowerCase();
    if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        message: "仅支持 http:// 或 https:// 链接",
      });
      return;
    }
    try {
      const url = new URL(value);
      if (
        (url.protocol !== "http:" && url.protocol !== "https:") ||
        !url.hostname
      ) {
        ctx.addIssue({
          code: "custom",
          message: "仅支持 http/https 协议的链接",
        });
      }
    } catch {
      ctx.addIssue({ code: "custom", message: "链接格式不正确" });
    }
  });

/** List of short text items; each item trimmed, non-empty, bounded; duplicates kept once. */
function textItemList(
  maxItems: number,
  minLen: number,
  maxLen: number,
  label: string,
) {
  return z
    .array(
      z.preprocess(
        (value) => (typeof value === "string" ? value.trim() : value),
        z
          .string()
          .min(minLen, `${label}每一项至少需要 ${minLen} 个字符`)
          .max(maxLen, `${label}每一项不能超过 ${maxLen} 个字符`),
      ),
      { error: `${label}必须为文本数组` },
    )
    .max(maxItems, `${label}最多 ${maxItems} 项`);
}

const acceptanceCriterionSchema = z
  .object({
    given: trimmedText(0, L.criteriaItemMax, "Given 条件"),
    when: trimmedText(0, L.criteriaItemMax, "When 触发"),
    then: trimmedText(0, L.criteriaItemMax, "Then 结果"),
  })
  .strict();

const referenceLinkSchema = z
  .object({
    label: trimmedText(1, L.referenceLabelMax, "参考资料名称"),
    url: z.preprocess(
      (value) =>
        value === undefined || value === null
          ? undefined
          : typeof value === "string" && value.trim() === ""
            ? undefined
            : value,
      shortUrlSchema.optional(),
    ),
  })
  .strict();

export const briefContentSchema = z
  .object({
    title: trimmedText(1, L.titleMax, BRIEF_FIELD_LABELS.title),
    problemContext: trimmedText(
      0,
      L.problemContextMax,
      BRIEF_FIELD_LABELS.problemContext,
    ),
    targetUsers: trimmedText(
      0,
      L.targetUsersMax,
      BRIEF_FIELD_LABELS.targetUsers,
    ),
    goals: trimmedText(0, L.goalsMax, BRIEF_FIELD_LABELS.goals),
    mvpScope: textItemList(
      L.listMax,
      1,
      L.scopeItemMax,
      BRIEF_FIELD_LABELS.mvpScope,
    ),
    nonGoals: textItemList(
      L.listMax,
      1,
      L.scopeItemMax,
      BRIEF_FIELD_LABELS.nonGoals,
    ),
    userScenarios: textItemList(
      L.listMax,
      1,
      L.scenarioItemMax,
      BRIEF_FIELD_LABELS.userScenarios,
    ),
    functionalRequirements: textItemList(
      L.functionalListMax,
      1,
      L.criteriaItemMax,
      BRIEF_FIELD_LABELS.functionalRequirements,
    ),
    acceptanceCriteria: z
      .array(acceptanceCriterionSchema, { error: "验收标准必须为数组" })
      .max(L.listMax, `验收标准最多 ${L.listMax} 条`),
    risks: textItemList(L.listMax, 1, L.riskItemMax, BRIEF_FIELD_LABELS.risks),
    referenceLinks: z
      .array(referenceLinkSchema, { error: "参考资料必须为数组" })
      .max(L.listMax, `参考资料最多 ${L.listMax} 条`),
    openQuestions: textItemList(L.listMax, 1, L.openQuestionMax, "开放问题"),
  })
  .strict();

export type BriefContentInput = z.infer<typeof briefContentSchema>;

export interface BriefCompletenessIssue {
  path: string;
  message: string;
}

/** Pure completeness check shared by confirm/publish (AT-012). */
export function findBriefCompletenessIssues(
  content: BriefContentInput,
): BriefCompletenessIssue[] {
  const issues: BriefCompletenessIssue[] = [];
  const push = (path: string, message: string) =>
    issues.push({ path, message });

  if (content.title.trim().length < L.titleMin) {
    push("title", `${BRIEF_FIELD_LABELS.title}至少需要 ${L.titleMin} 个字符`);
  }
  if (content.problemContext.trim().length < L.problemContextMin) {
    push(
      "problemContext",
      `${BRIEF_FIELD_LABELS.problemContext}至少需要 ${L.problemContextMin} 个字符`,
    );
  }
  if (content.targetUsers.trim().length < L.targetUsersMin) {
    push(
      "targetUsers",
      `${BRIEF_FIELD_LABELS.targetUsers}至少需要 ${L.targetUsersMin} 个字符`,
    );
  }
  if (content.goals.trim().length < L.goalsMin) {
    push("goals", `${BRIEF_FIELD_LABELS.goals}至少需要 ${L.goalsMin} 个字符`);
  }
  if (content.mvpScope.length === 0) {
    push("mvpScope", `请至少填写 1 条${BRIEF_FIELD_LABELS.mvpScope}`);
  }
  if (content.nonGoals.length === 0) {
    push("nonGoals", `请至少填写 1 条${BRIEF_FIELD_LABELS.nonGoals}`);
  }
  if (content.userScenarios.length === 0) {
    push("userScenarios", `请至少填写 1 条${BRIEF_FIELD_LABELS.userScenarios}`);
  } else if (
    content.userScenarios.some((item) => item.trim().length < L.scenarioItemMin)
  ) {
    push("userScenarios", `每条用户场景至少需要 ${L.scenarioItemMin} 个字符`);
  }
  if (content.functionalRequirements.length === 0) {
    push(
      "functionalRequirements",
      `请至少填写 1 条${BRIEF_FIELD_LABELS.functionalRequirements}`,
    );
  }
  if (content.acceptanceCriteria.length === 0) {
    push("acceptanceCriteria", "请至少填写 1 条 Given/When/Then 验收标准");
  } else {
    content.acceptanceCriteria.forEach((item, index) => {
      if (
        item.given.trim().length < L.criteriaItemMin ||
        item.when.trim().length < L.criteriaItemMin ||
        item.then.trim().length < L.criteriaItemMin
      ) {
        push(
          `acceptanceCriteria.${index}`,
          "每条验收标准必须同时填写 Given、When、Then（各至少 2 个字符）",
        );
      }
    });
  }
  if (content.risks.length === 0) {
    push("risks", `请至少填写 1 条${BRIEF_FIELD_LABELS.risks}`);
  }
  return issues;
}

/** Empty-object body schema for confirm/publish/unpublish (strict). */
export const briefActionInputSchema = z.object({}).strict();

const emptyToUndefined = (value: unknown) =>
  value === undefined || value === null || value === "" ? undefined : value;

/** Query schema for GET /api/v1/public/build-opportunities and the public list page. */
export const opportunityQuerySchema = z
  .object({
    q: z.preprocess(
      (value) => {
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
    page: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number()
        .int("页码必须为整数")
        .min(1, "页码至少为 1")
        .max(100_000, "页码超出范围")
        .default(1),
    ),
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number()
        .int("每页数量必须为整数")
        .min(1, "每页数量至少为 1")
        .max(WISH_LIMITS.maxLimit, `每页数量最多 ${WISH_LIMITS.maxLimit} 条`)
        .default(WISH_LIMITS.defaultLimit),
    ),
  })
  .strict();

export type OpportunityQuery = z.infer<typeof opportunityQuerySchema>;
