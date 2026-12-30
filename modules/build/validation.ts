import { z } from "zod";

import { BUILD_LIMITS } from "./constants";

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
