import { getServerEnv } from "@/lib/config/env";
import { AppError } from "@/lib/http/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const ALLOWED_FETCH_SITES = new Set(["same-origin", "none"]);

/**
 * Cookie-authenticated state changes must come from this application's origin.
 * JSON-only bodies also prevent simple cross-origin HTML form submissions.
 */
export function assertSameOriginForUnsafeRequest(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) {
    return;
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) {
    throw new AppError({
      code: "UNSUPPORTED_MEDIA_TYPE",
      status: 415,
      message: "请求必须使用 application/json。",
    });
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    throw new AppError({
      code: "CSRF_ORIGIN_REJECTED",
      status: 403,
      message: "无法验证请求来源。",
    });
  }

  let originValue: string;
  try {
    originValue = new URL(origin).origin;
  } catch {
    throw new AppError({
      code: "CSRF_ORIGIN_REJECTED",
      status: 403,
      message: "无法验证请求来源。",
    });
  }

  const allowedOrigins = new Set([
    new URL(getServerEnv().APP_URL).origin,
    new URL(request.url).origin,
  ]);
  if (!allowedOrigins.has(originValue)) {
    throw new AppError({
      code: "CSRF_ORIGIN_REJECTED",
      status: 403,
      message: "无法验证请求来源。",
    });
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && !ALLOWED_FETCH_SITES.has(fetchSite.toLowerCase())) {
    throw new AppError({
      code: "CSRF_ORIGIN_REJECTED",
      status: 403,
      message: "无法验证请求来源。",
    });
  }
}
