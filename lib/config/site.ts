export const FALLBACK_APP_URL = "http://localhost:3000";

/**
 * Resolve the public application origin without throwing during build or in
 * isolated unit tests. Full server configuration is still validated in
 * lib/config/env.ts when the app handles requests.
 */
export function getAppUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const raw = env.APP_URL?.trim();
  if (!raw) return FALLBACK_APP_URL;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return FALLBACK_APP_URL;
    }
    return raw.replace(/\/+$/, "");
  } catch {
    return FALLBACK_APP_URL;
  }
}

export function absoluteUrl(
  path: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getAppUrl(env)}${normalizedPath}`;
}
