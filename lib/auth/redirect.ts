export function safeRelativeCallbackUrl(
  value: string | null | undefined,
  fallback = "/workspaces",
): string {
  if (!value) {
    return fallback;
  }
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    value.includes("\r") ||
    value.includes("\n")
  ) {
    return fallback;
  }
  return value;
}
