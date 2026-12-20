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

const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  APP_URL: httpUrl,
  DATABASE_URL: postgresUrl,
  AUTH_SECRET: z.string().min(32).optional(),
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
