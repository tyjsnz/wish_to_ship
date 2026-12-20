export function formatUtcDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "未知日期"
    : date.toISOString().slice(0, 10);
}
