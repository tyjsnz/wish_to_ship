import { absoluteUrl } from "@/lib/config/site";

import { EMAIL_OUTBOX_SUBJECT_MAX_LENGTH } from "./constants";

// 2027-01-01 M6 (ADR-0008 §1.1): fixed plain-text notification email templates.
// Content is limited to the server-generated in-app notification text plus an
// in-app link. Never include feedback bodies, private workspace data or emails.

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface NotificationEmailInput {
  title: string;
  body: string;
  targetType?: string | null;
  targetId?: string | null;
}

export interface NotificationEmailContent {
  subject: string;
  text: string;
}

export function notificationTargetPath(
  targetType: string | null | undefined,
  targetId: string | null | undefined,
): string | null {
  if (!targetId || !UUID_PATTERN.test(targetId)) return null;
  if (targetType === "wish") return `/wishes/edit/${targetId}`;
  if (targetType === "delivery") return `/feedback/${targetId}`;
  if (targetType === "build_project") return `/builds/${targetId}`;
  return null;
}

export function truncateSubject(subject: string): string {
  const normalized = subject.replace(/\s+/g, " ").trim();
  if (normalized.length <= EMAIL_OUTBOX_SUBJECT_MAX_LENGTH) return normalized;
  return `${normalized.slice(0, EMAIL_OUTBOX_SUBJECT_MAX_LENGTH - 1)}…`;
}

export function buildNotificationEmailContent(
  input: NotificationEmailInput,
  env: Record<string, string | undefined> = process.env,
): NotificationEmailContent {
  const subject = truncateSubject(`[Wish to Ship] ${input.title.trim()}`);
  const path =
    notificationTargetPath(input.targetType, input.targetId) ??
    "/notifications";
  const link = absoluteUrl(path, env);
  const text = [
    input.body.trim(),
    "",
    `查看站内详情：${link}`,
    "",
    "这是系统自动发送的通知邮件，请勿直接回复。",
  ].join("\n");

  return {
    subject: subject.length > 0 ? subject : "[Wish to Ship] 通知",
    text: text.slice(0, 5000),
  };
}
