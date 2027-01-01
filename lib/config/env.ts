import { z } from "zod";

const httpUrl = z
  .string()
  .url("必须是有效的 URL")
  .refine((value) => {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, "仅允许 http/https URL");

const postgresUrl = z
  .string()
  .min(1, "DATABASE_URL 不能为空")
  .refine((value) => {
    try {
      return ["postgres:", "postgresql:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, "必须是 PostgreSQL 连接 URL");

const optionalNonEmpty = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    schema.optional(),
  );

const serverEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    APP_URL: httpUrl,
    AUTH_URL: optionalNonEmpty(httpUrl),
    DATABASE_URL: postgresUrl,
    AUTH_SECRET: z.string().min(32, "AUTH_SECRET 至少需要 32 个字符"),
    EMAIL_PROVIDER: optionalNonEmpty(z.enum(["file", "resend"])),
    EMAIL_PROVIDER_API_KEY: optionalNonEmpty(z.string().min(1)),
    EMAIL_FROM: optionalNonEmpty(z.string().min(3)),
    EMAIL_CAPTURE_DIR: optionalNonEmpty(z.string().min(1)),
    ALLOW_LOCAL_EMAIL_CAPTURE: optionalNonEmpty(z.enum(["true", "false"])),
    EMAIL_WORKER_TOKEN: optionalNonEmpty(z.string().min(16)),
  })
  .superRefine((value, context) => {
    if (
      value.NODE_ENV === "production" &&
      value.AUTH_SECRET.startsWith("replace-with-")
    ) {
      context.addIssue({
        code: "custom",
        path: ["AUTH_SECRET"],
        message: "生产环境不能使用模板中的占位 AUTH_SECRET",
      });
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | undefined;

/**
 * Validate server-only configuration lazily. Reading it at module import time
 * would make an unrelated page build depend on a live database URL.
 */
export function getServerEnv(
  source: Record<string, string | undefined> = process.env,
): ServerEnv {
  if (source === process.env && cachedEnv) {
    return cachedEnv;
  }

  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues
      .map((issue) => issue.path.join(".") || "environment")
      .join(", ");
    throw new Error(`Invalid server environment configuration: ${fields}`);
  }

  if (source === process.env) {
    cachedEnv = result.data;
  }
  return result.data;
}

export function resetServerEnvCacheForTests() {
  cachedEnv = undefined;
}
