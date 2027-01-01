import { z } from "zod";

// 2027-01-01 C-14 (ADR-0009 §1.4): strict body for self-service account deletion.
// The email must match the signed-in account (checked case-insensitively by the service).
export const accountDeleteInputSchema = z
  .object({
    confirmEmail: z
      .string()
      .trim()
      .min(3, "请输入当前登录邮箱。")
      .max(320, "邮箱不能超过 320 个字符。")
      .pipe(z.email("请输入有效的邮箱地址。")),
  })
  .strict();

export type AccountDeleteInput = z.infer<typeof accountDeleteInputSchema>;
