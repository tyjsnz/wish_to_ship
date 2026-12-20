import { z } from "zod";

import { MEMBER_ROLES, INVITABLE_ROLES } from "@/modules/access/policy";
import { normalizeEmail } from "@/modules/auth/token";

const optionalText = (max: number) =>
  z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().max(max, `不能超过 ${max} 个字符`).optional(),
  );

export const workspaceSlugSchema = z
  .string()
  .trim()
  .min(2, "工作区标识至少需要 2 个字符")
  .max(49, "工作区标识不能超过 49 个字符")
  .regex(/^[a-z0-9][a-z0-9-]{1,48}$/, "仅允许小写字母、数字和连字符");

export const createWorkspaceInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "工作区名称至少需要 2 个字符")
    .max(80, "工作区名称不能超过 80 个字符"),
  slug: workspaceSlugSchema,
  description: optionalText(1000),
});

export const inviteMemberInputSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, "邮箱地址过长")
    .pipe(z.email("请输入有效的邮箱地址"))
    .transform(normalizeEmail),
  role: z.enum(INVITABLE_ROLES),
});

export const updateMemberRoleInputSchema = z.object({
  role: z.enum(MEMBER_ROLES),
  reason: optionalText(500),
});

export const memberActionInputSchema = z.object({
  reason: optionalText(500),
});

export const transferOwnershipInputSchema = z.object({
  userId: z.string().uuid("无效的成员 ID"),
  reason: optionalText(500),
});

export const uuidSchema = z.string().uuid("无效的资源 ID");
export const workspaceSlugParamSchema = workspaceSlugSchema;

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceInputSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberInputSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleInputSchema>;
export type TransferOwnershipInput = z.infer<
  typeof transferOwnershipInputSchema
>;
export type MemberActionInput = z.infer<typeof memberActionInputSchema>;
