// 2027-01-01 M6 (ADR-0008 §1.1): notification email outbox constants.

export const EMAIL_OUTBOX_MAX_ATTEMPTS = 5;
export const EMAIL_OUTBOX_BATCH_LIMIT = 20;
export const EMAIL_OUTBOX_MAX_BATCH_LIMIT = 100;
export const EMAIL_OUTBOX_BASE_DELAY_MS = 60 * 1000;
export const EMAIL_OUTBOX_MAX_DELAY_MS = 60 * 60 * 1000;
export const EMAIL_OUTBOX_ERROR_MAX_LENGTH = 300;
export const EMAIL_OUTBOX_SUBJECT_MAX_LENGTH = 200;
export const EMAIL_OUTBOX_RATE_LIMIT_RETENTION_MS = 24 * 60 * 60 * 1000;

export const NOTIFICATION_EMAIL_EVENT_TYPES = [
  "delivery_submitted",
  "delivery_accepted",
  "delivery_changes_requested",
  "feedback_submitted",
  "wish_adopted",
  "tester_authorized",
] as const;
