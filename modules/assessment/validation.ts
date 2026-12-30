import { z } from "zod";

import {
  ASSESSMENT_RATINGS,
  ASSESSMENT_RECOMMENDATIONS,
  EVIDENCE_INSUFFICIENT_MARKER,
} from "./constants";

// 2026-12-31 M3 (ADR-0005 §5): strict five-dimension assessment input (no total score).

const trimmedRequired = (min: number, max: number, label: string) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z
      .string()
      .min(min, `${label}至少需要 ${min} 个字符`)
      .max(max, `${label}不能超过 ${max} 个字符`),
  );

export const assessmentDimensionSchema = z
  .object({
    rating: z.enum(ASSESSMENT_RATINGS, { error: "请选择有效的维度评级" }),
    rationale: trimmedRequired(2, 2000, "维度理由"),
    evidenceRefs: z
      .array(z.string().uuid("证据引用 ID 格式不正确"), {
        error: "证据引用必须为 ID 数组",
      })
      .max(50, "单维度最多引用 50 条证据")
      .transform((refs) => [...new Set(refs)]),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.evidenceRefs.length === 0 &&
      !value.rationale.includes(EVIDENCE_INSUFFICIENT_MARKER)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["rationale"],
        message: `未引用证据时，理由中必须包含“${EVIDENCE_INSUFFICIENT_MARKER}”说明`,
      });
    }
  });

const paymentIntentNoteSchema = z.preprocess((value) => {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  return value;
}, z.string().max(2000, "付费意愿备注不能超过 2000 个字符").nullable());

export const assessmentCreateSchema = z
  .object({
    problemStrength: assessmentDimensionSchema,
    evidenceQuality: assessmentDimensionSchema,
    solutionGap: assessmentDimensionSchema,
    mvpFeasibility: assessmentDimensionSchema,
    sustainability: assessmentDimensionSchema,
    recommendation: z.enum(ASSESSMENT_RECOMMENDATIONS, {
      error: "请选择有效的评估建议",
    }),
    overallRationale: trimmedRequired(5, 5000, "总体理由"),
    paymentIntentNote: paymentIntentNoteSchema.default(null),
  })
  .strict();

export type AssessmentCreateInput = z.infer<typeof assessmentCreateSchema>;
