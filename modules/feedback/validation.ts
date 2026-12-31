import { z } from "zod";

import {
  CONTINUED_USE_INTENTS,
  FEEDBACK_LIMITS,
  SHIPPED_LIMITS,
} from "./constants";

// 2026-12-31 M5 (ADR-0007 §2): strict tester and feedback inputs. The server computes
// tester_basis / tester_authorization_id; clients can never self-assert authorization.

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function trimmedText(min: number, max: number, label: string) {
  return z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z
      .string()
      .min(min, `${label}至少需要 ${min} 个字符`)
      .max(max, `${label}不能超过 ${max} 个字符`),
  );
}

function trimmedOptional(min: number, max: number, label: string) {
  return z.preprocess(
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
}

export const testerGrantSchema = z
  .object({
    userId: z.string().trim().regex(UUID_PATTERN, "请选择要授权的已注册用户"),
    note: trimmedOptional(1, FEEDBACK_LIMITS.noteMax, "授权备注"),
  })
  .strict();

export type TesterGrantInput = z.infer<typeof testerGrantSchema>;

export const testerRevokeSchema = z
  .object({
    reason: trimmedOptional(1, FEEDBACK_LIMITS.revokeReasonMax, "撤回原因"),
  })
  .strict();

export type TesterRevokeInput = z.infer<typeof testerRevokeSchema>;

export const feedbackCreateSchema = z
  .object({
    triedProduct: z.boolean({ error: "请选择是否已完成试用" }),
    solvedCoreProblem: z.boolean({ error: "请选择是否解决了核心问题" }),
    continuedUseIntent: z.enum(CONTINUED_USE_INTENTS, {
      error: "请选择持续使用意愿",
    }),
    feedback: trimmedText(
      FEEDBACK_LIMITS.feedbackMin,
      FEEDBACK_LIMITS.feedbackMax,
      "试用反馈",
    ),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.solvedCoreProblem && !value.triedProduct) {
      ctx.addIssue({
        code: "custom",
        path: ["solvedCoreProblem"],
        message: "未完成试用时不能表示已解决核心问题",
      });
    }
  });

export type FeedbackCreateInput = z.infer<typeof feedbackCreateSchema>;

export const feedbackWithdrawSchema = z
  .object({
    reason: trimmedOptional(1, FEEDBACK_LIMITS.withdrawalReasonMax, "撤回原因"),
  })
  .strict();

export type FeedbackWithdrawInput = z.infer<typeof feedbackWithdrawSchema>;

export const shippedQuerySchema = z
  .object({
    page: z.coerce
      .number({ error: "页码必须为数字" })
      .int("页码必须为整数")
      .min(1, "页码最小为 1")
      .default(SHIPPED_LIMITS.defaultPage),
    limit: z.coerce
      .number({ error: "每页数量必须为数字" })
      .int("每页数量必须为整数")
      .min(1, "每页数量最小为 1")
      .max(SHIPPED_LIMITS.maxLimit, `每页数量最多 ${SHIPPED_LIMITS.maxLimit}`)
      .default(SHIPPED_LIMITS.defaultLimit),
  })
  .strict();

export type ShippedQuery = z.infer<typeof shippedQuerySchema>;
