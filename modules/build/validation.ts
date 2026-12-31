import { z } from "zod";

import { BUILD_LIMITS, DELIVERY_LIMITS } from "./constants";

// 2026-12-31 M4 (ADR-0006 §4): strict application & decision input validation.

const L = BUILD_LIMITS;

function trimmedText(min: number, max: number, label: string) {
  return z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z
      .string()
      .min(min, `${label}至少需要 ${min} 个字符`)
      .max(max, `${label}不能超过 ${max} 个字符`),
  );
}

const optionalShortText = (max: number, label: string) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null) return undefined;
      if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed === "" ? undefined : trimmed;
      }
      return value;
    },
    z.string().max(max, `${label}不能超过 ${max} 个字符`).optional(),
  );

const portfolioUrlSchema = z
  .string()
  .trim()
  .min(8, "作品集链接长度不足")
  .max(L.portfolioUrlMax, `作品集链接不能超过 ${L.portfolioUrlMax} 个字符`)
  .superRefine((value, ctx) => {
    const lower = value.toLowerCase();
    if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        message: "作品集链接仅支持 http:// 或 https://",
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
          message: "作品集链接仅支持 http/https 协议",
        });
      }
    } catch {
      ctx.addIssue({ code: "custom", message: "作品集链接格式不正确" });
    }
  });

export const buildApplicationCreateSchema = z
  .object({
    proposal: trimmedText(L.proposalMin, L.proposalMax, "承接方案"),
    estimatedDuration: optionalShortText(L.estimatedDurationMax, "预计周期"),
    portfolioUrls: z
      .array(portfolioUrlSchema, { error: "作品集链接必须为数组" })
      .max(L.portfolioMaxCount, `作品集链接最多 ${L.portfolioMaxCount} 个`)
      .optional()
      .transform((items) => items ?? []),
  })
  .strict();

export type BuildApplicationCreateInput = z.infer<
  typeof buildApplicationCreateSchema
>;

export const applicationDecisionSchema = z
  .object({
    decision: z.enum(["accept", "reject"], {
      error: "请选择接受或拒绝",
    }),
    reason: z.preprocess(
      (value) => {
        if (value === undefined || value === null) return undefined;
        if (typeof value === "string") {
          const trimmed = value.trim();
          return trimmed === "" ? undefined : trimmed;
        }
        return value;
      },
      z
        .string()
        .min(
          L.decisionReasonMin,
          `拒绝原因至少需要 ${L.decisionReasonMin} 个字符`,
        )
        .max(L.decisionReasonMax, `原因不能超过 ${L.decisionReasonMax} 个字符`)
        .optional(),
    ),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.decision === "reject" && !value.reason) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "拒绝承接申请必须填写原因说明",
      });
    }
  });

export type ApplicationDecisionInput = z.infer<
  typeof applicationDecisionSchema
>;

// 2026-12-31 M5 (ADR-0007 §3): strict delivery, review and progress update inputs.

const trimmedOptional = (min: number, max: number, label: string) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null) return undefined;
      if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed === "" ? undefined : trimmed;
      }
      return value;
    },
    z
      .string()
      .min(min, `${label}至少需要 ${min} 个字符`)
      .max(max, `${label}不能超过 ${max} 个字符`)
      .optional(),
  );

export function isValidHttpUrl(value: string): boolean {
  const lower = value.toLowerCase();
  if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
    return false;
  }
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      Boolean(url.hostname) &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
}

const optionalHttpUrl = (label: string) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null) return undefined;
      if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed === "" ? undefined : trimmed;
      }
      return value;
    },
    z
      .string()
      .max(L.portfolioUrlMax, `${label}不能超过 ${L.portfolioUrlMax} 个字符`)
      .superRefine((value, ctx) => {
        if (!isValidHttpUrl(value)) {
          ctx.addIssue({
            code: "custom",
            message: `${label}仅支持 http/https 链接，且不能包含用户名或密码`,
          });
        }
      })
      .optional(),
  );

const DL = DELIVERY_LIMITS;

const deliveryReviewSchemaBase = z
  .object({
    decision: z.enum(["accept", "request_changes"], {
      error: "请选择接受交付或要求修改",
    }),
    reviewNote: trimmedOptional(1, DL.reviewNoteMax, "审核说明"),
  })
  .strict();

export const deliveryReviewSchema = deliveryReviewSchemaBase.superRefine(
  (value, ctx) => {
    if (value.decision !== "request_changes") return;
    if (
      !value.reviewNote ||
      value.reviewNote.length < DL.requestChangesNoteMin
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["reviewNote"],
        message: `要求修改交付时必须填写至少 ${DL.requestChangesNoteMin} 个字符的修改说明`,
      });
    }
  },
);

export type DeliveryReviewInput = z.infer<typeof deliveryReviewSchema>;

const acceptanceResultItemSchema = z
  .object({
    criterionIndex: z
      .number({ error: "验收标准序号必须为数字" })
      .int("验收标准序号必须为整数")
      .min(0, "验收标准序号不能为负数")
      .max(DL.acceptanceResultMax - 1, "验收标准序号超出范围"),
    passed: z.boolean({ error: "请选择该项验收标准是否通过" }),
    note: trimmedOptional(2, DL.acceptanceNoteMax, "验收说明"),
  })
  .strict();

export const deliveryInputSchema = z
  .object({
    demoUrl: optionalHttpUrl("演示链接"),
    releaseUrl: optionalHttpUrl("发布地址"),
    sourceUrl: optionalHttpUrl("源代码链接"),
    documentationUrl: optionalHttpUrl("文档链接"),
    summary: trimmedText(DL.summaryMin, DL.summaryMax, "完成说明"),
    knownLimitations: trimmedText(
      DL.knownLimitationsMin,
      DL.knownLimitationsMax,
      "已知限制",
    ),
    runInstructions: trimmedText(
      DL.runInstructionsMin,
      DL.runInstructionsMax,
      "部署/运行说明",
    ),
    acceptanceResults: z
      .array(acceptanceResultItemSchema, {
        error: "验收结果必须为数组",
      })
      .min(1, "至少需要填写一项验收结果")
      .max(DL.acceptanceResultMax, `验收结果最多 ${DL.acceptanceResultMax} 项`),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.demoUrl && !value.releaseUrl) {
      ctx.addIssue({
        code: "custom",
        path: ["demoUrl"],
        message: "演示链接（demoUrl）与发布地址（releaseUrl）至少填写一个",
      });
    }
    const seen = new Set<number>();
    value.acceptanceResults.forEach((item, index) => {
      if (seen.has(item.criterionIndex)) {
        ctx.addIssue({
          code: "custom",
          path: ["acceptanceResults", index, "criterionIndex"],
          message: "验收标准序号不能重复",
        });
      }
      seen.add(item.criterionIndex);
      if (!item.passed && !item.note) {
        ctx.addIssue({
          code: "custom",
          path: ["acceptanceResults", index, "note"],
          message: "未通过的验收标准必须填写说明",
        });
      }
    });
  });

export type DeliveryInput = z.infer<typeof deliveryInputSchema>;

export const buildUpdateCreateSchema = z
  .object({
    statusLabel: trimmedOptional(1, DL.updateStatusLabelMax, "进度标签"),
    body: trimmedText(DL.updateBodyMin, DL.updateBodyMax, "进度内容"),
  })
  .strict();

export type BuildUpdateCreateInput = z.infer<typeof buildUpdateCreateSchema>;
