// 2027-01-01 C-14 (ADR-0009 §1.5): data retention periods in whole days.
// The privacy policy quotes these values and the retention cleanup worker
// deletes rows older than them, so both stay consistent from one constant.

export const MS_PER_DAY = 86_400_000;

export const RETENTION_DAYS = {
  notifications: 90,
  emailOutbox: 30,
  idempotencyKeys: 30,
  rateLimitCounters: 1,
  auditLogs: 730,
} as const;

export type RetentionTableKey = keyof typeof RETENTION_DAYS;

export function retentionCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * MS_PER_DAY);
}
