import { z } from "zod";

import { OCCURRENCE_FREQUENCIES } from "@/modules/wish/constants";
import {
  EVIDENCE_CONSENT_SCOPES,
  EVIDENCE_LIMITS,
  EVIDENCE_VERIFICATION_STATUSES,
} from "./constants";

// 2026-12-31 M3 (ADR-0005 §2.1): strict per-type payload schemas and strict top-level inputs.

const trimmedRequired = (min: number, max: number, label: string) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z
      .string()
      .min(min, `${label}至少需要 ${min} 个字符`)
      .max(max, `${label}不能超过 ${max} 个字符`),
  );

const optionalText = (max: number, label: string) =>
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

/** Only http:// and https:// URLs; explicitly checks URL.protocol as well as prefix. */
export const httpUrlSchema = z
  .string()
  .trim()
  .min(8, "链接长度不足")
  .max(EVIDENCE_LIMITS.urlMaxLength, "链接长度超出上限")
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

const optionalHttpUrl = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  httpUrlSchema.optional(),
);

const L = EVIDENCE_LIMITS;

export const problemFrequencyPayloadSchema = z
  .object({
    frequency: z.enum(OCCURRENCE_FREQUENCIES).optional(),
    note: optionalText(L.noteMax, "补充说明"),
  })
  .strict();

export const sampleOfferPayloadSchema = z
  .object({
    sampleUrl: optionalHttpUrl,
    licenseNote: optionalText(L.shortNoteMax, "许可说明"),
    desensitized: z.boolean().optional(),
    note: optionalText(L.noteMax, "补充说明"),
  })
  .strict();

export const interviewOptInPayloadSchema = z
  .object({
    availabilityNote: optionalText(L.shortNoteMax, "可访谈时间说明"),
    contactNote: optionalText(L.shortNoteMax, "联系备注"),
    note: optionalText(L.noteMax, "补充说明"),
  })
  .strict();

export const trialOptInPayloadSchema = z
  .object({
    availabilityNote: optionalText(L.shortNoteMax, "可试用时间说明"),
    environmentNote: optionalText(L.shortNoteMax, "试用环境说明"),
    note: optionalText(L.noteMax, "补充说明"),
  })
  .strict();

export const workflowDataPayloadSchema = z
  .object({
    dataUrl: optionalHttpUrl,
    metricNote: optionalText(L.noteMax, "指标说明"),
    sampleSizeNote: optionalText(L.shortNoteMax, "样本量说明"),
    note: optionalText(L.noteMax, "补充说明"),
  })
  .strict();

export const paymentIntentPayloadSchema = z
  .object({
    budgetNote: optionalText(L.budgetNoteMax, "预算说明"),
    currencyNote: optionalText(L.currencyNoteMax, "币种说明"),
    triggerNote: optionalText(L.shortNoteMax, "付费触发条件"),
    note: optionalText(L.noteMax, "补充说明"),
  })
  .strict();

export const alternativeDissatisfactionPayloadSchema = z
  .object({
    alternativeName: optionalText(200, "替代方案名称"),
    painPoint: optionalText(L.noteMax, "不满点说明"),
    referenceUrl: optionalHttpUrl,
  })
  .strict();

export const otherPayloadSchema = z
  .object({
    referenceUrl: optionalHttpUrl,
    note: optionalText(L.noteMax, "补充说明"),
  })
  .strict();

const baseEvidenceFields = {
  summary: trimmedRequired(L.summaryMin, L.summaryMax, "证据摘要"),
  sourceLabel: trimmedRequired(L.sourceLabelMin, L.sourceLabelMax, "来源说明"),
  consentScope: z.enum(EVIDENCE_CONSENT_SCOPES).default("private"),
};

export const evidenceCreateSchema = z.discriminatedUnion("evidenceType", [
  z
    .object({
      evidenceType: z.literal("problem_frequency"),
      ...baseEvidenceFields,
      payload: problemFrequencyPayloadSchema.default({}),
    })
    .strict(),
  z
    .object({
      evidenceType: z.literal("sample_offer"),
      ...baseEvidenceFields,
      payload: sampleOfferPayloadSchema.default({}),
    })
    .strict(),
  z
    .object({
      evidenceType: z.literal("interview_opt_in"),
      ...baseEvidenceFields,
      payload: interviewOptInPayloadSchema.default({}),
    })
    .strict(),
  z
    .object({
      evidenceType: z.literal("trial_opt_in"),
      ...baseEvidenceFields,
      payload: trialOptInPayloadSchema.default({}),
    })
    .strict(),
  z
    .object({
      evidenceType: z.literal("workflow_data"),
      ...baseEvidenceFields,
      payload: workflowDataPayloadSchema.default({}),
    })
    .strict(),
  z
    .object({
      evidenceType: z.literal("payment_intent"),
      ...baseEvidenceFields,
      payload: paymentIntentPayloadSchema.default({}),
    })
    .strict(),
  z
    .object({
      evidenceType: z.literal("alternative_dissatisfaction"),
      ...baseEvidenceFields,
      payload: alternativeDissatisfactionPayloadSchema.default({}),
    })
    .strict(),
  z
    .object({
      evidenceType: z.literal("other"),
      ...baseEvidenceFields,
      payload: otherPayloadSchema.default({}),
    })
    .strict(),
]);

export const evidenceVerificationInputSchema = z
  .object({
    decision: z.enum(EVIDENCE_VERIFICATION_STATUSES, {
      error: "请选择有效的核验结论",
    }),
    reason: optionalText(L.reasonMax, "核验原因"),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.decision === "rejected" && !value.reason) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "驳回证据时必须填写驳回原因",
      });
    }
  });

export type EvidenceCreateInput = z.infer<typeof evidenceCreateSchema>;
export type EvidenceVerificationInput = z.infer<
  typeof evidenceVerificationInputSchema
>;
