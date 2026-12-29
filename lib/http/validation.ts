import type { ZodType } from "zod";

import { AppError } from "@/lib/http/errors";

export function validationError(error: {
  issues: Array<{ path: PropertyKey[]; message: string; code?: string }>;
}): AppError {
  const fields: Record<string, string[]> = {};
  const pushMessage = (key: string, message: string) => {
    const messages = fields[key] ?? [];
    messages.push(message);
    fields[key] = messages;
  };

  for (const issue of error.issues) {
    // 2026-12-30 M2: map strict-mode unknown keys (e.g. status/visibility on PATCH)
    // to explicit field errors instead of a generic _form entry.
    if (issue.code === "unrecognized_keys") {
      const keys = (issue as { keys?: unknown }).keys;
      if (Array.isArray(keys)) {
        for (const unknownKey of keys) {
          const key = String(unknownKey);
          pushMessage(key, `不支持字段「${key}」`);
        }
        continue;
      }
    }
    const key =
      issue.path.length > 0
        ? issue.path.map((part) => String(part)).join(".")
        : "_form";
    pushMessage(key, issue.message);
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
