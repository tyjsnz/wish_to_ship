import type { ZodType } from "zod";

import { AppError } from "@/lib/http/errors";

export function validationError(error: {
  issues: Array<{ path: PropertyKey[]; message: string }>;
}): AppError {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key =
      issue.path.length > 0
        ? issue.path.map((part) => String(part)).join(".")
        : "_form";
    const messages = fields[key] ?? [];
    messages.push(issue.message);
    fields[key] = messages;
  }
  return new AppError({
    code: "VALIDATION_ERROR",
    status: 400,
    message: "提交的内容有误，请检查后重试。",
    details: { fields },
  });
}

export function parseInput<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw validationError(result.error);
  }
  return result.data;
}
