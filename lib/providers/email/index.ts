import path from "node:path";

import { getServerEnv, type ServerEnv } from "@/lib/config/env";

import { LocalCaptureEmailProvider } from "./local-capture";
import { ResendEmailProvider } from "./resend";
import type { EmailProvider } from "./types";

export const DEFAULT_EMAIL_FROM = "Wish to Ship <no-reply@example.invalid>";

export function emailFrom(env: ServerEnv = getServerEnv()): string {
  return env.EMAIL_FROM ?? DEFAULT_EMAIL_FROM;
}

export function createEmailProvider(
  env: ServerEnv = getServerEnv(),
): EmailProvider {
  const provider =
    env.EMAIL_PROVIDER ?? (env.NODE_ENV === "production" ? undefined : "file");

  if (provider === "file") {
    if (
      env.NODE_ENV === "production" &&
      env.ALLOW_LOCAL_EMAIL_CAPTURE !== "true"
    ) {
      throw new Error(
        "EMAIL_PROVIDER=file requires explicit ALLOW_LOCAL_EMAIL_CAPTURE=true for production-mode test servers.",
      );
    }
    const directory =
      env.EMAIL_CAPTURE_DIR ?? path.join(process.cwd(), ".tmp", "mail");
    return new LocalCaptureEmailProvider(directory);
  }

  if (provider === "resend") {
    if (!env.EMAIL_PROVIDER_API_KEY) {
      throw new Error(
        "EMAIL_PROVIDER_API_KEY is required when EMAIL_PROVIDER=resend.",
      );
    }
    return new ResendEmailProvider(env.EMAIL_PROVIDER_API_KEY, emailFrom(env));
  }

  throw new Error(
    "EMAIL_PROVIDER must be configured to send authentication or invitation mail.",
  );
}

export function getEmailProvider(): EmailProvider {
  return createEmailProvider();
}

export type { CapturedEmail } from "./local-capture";
export type { EmailKind, EmailMessage, EmailProvider } from "./types";
