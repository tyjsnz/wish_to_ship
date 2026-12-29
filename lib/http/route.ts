import { NextResponse } from "next/server";

import { AppError, serializeError } from "@/lib/http/errors";
import { assertSameOriginForUnsafeRequest } from "@/lib/http/csrf";
import { REQUEST_ID_HEADER, resolveRequestId } from "@/lib/http/request-id";
import { logger } from "@/lib/observability/logger";

type RouteParams = Record<string, string>;

type ApiHandler<P extends RouteParams = RouteParams> = (
  request: Request,
  context: { requestId: string; params: P },
) => Promise<Response> | Response;

type RouteContext<P extends RouteParams> = {
  params?: P | Promise<P>;
};

const SENSITIVE_PATH_SEGMENTS = [
  /(\/workspace-invitations\/)[^/]+(\/accept(?:\/?$|\?))/, // API token paths
];

export function safeLogPath(pathname: string): string {
  return SENSITIVE_PATH_SEGMENTS.reduce(
    (current, pattern) => current.replace(pattern, "$1[REDACTED]$2"),
    pathname,
  );
}

export function withApiHandler<P extends RouteParams = RouteParams>(
  handler: ApiHandler<P>,
) {
  return async (
    request: Request,
    routeContext?: RouteContext<P>,
  ): Promise<Response> => {
    const requestId = resolveRequestId(request.headers.get(REQUEST_ID_HEADER));

    try {
      // State-changing JSON endpoints are cookie-authenticated. Require a
      // same-origin browser context and JSON media type; Auth.js handles CSRF
      // for its own sign-in/sign-out endpoints.
      assertSameOriginForUnsafeRequest(request);
      const params = routeContext?.params
        ? await routeContext.params
        : ({} as P);
      const response = await handler(request, { requestId, params });
      response.headers.set(REQUEST_ID_HEADER, requestId);
      if (!response.headers.has("cache-control")) {
        response.headers.set("cache-control", "no-store");
      }
      return response;
    } catch (error) {
      const result = serializeError(error, requestId);
      const errorName = error instanceof Error ? error.name : "UnknownError";
      const errorCode = error instanceof AppError ? error.code : undefined;

      logger.error("api_request_failed", {
        requestId,
        path: safeLogPath(new URL(request.url).pathname),
        status: result.status,
        errorName,
        errorCode,
      });

      return NextResponse.json(result.body, {
        status: result.status,
        headers: {
          [REQUEST_ID_HEADER]: requestId,
          "cache-control": "no-store",
          // 2026-12-30 M2: surface safe AppError headers such as Retry-After.
          ...(error instanceof AppError ? error.headers : undefined),
        },
      });
    }
  };
}
