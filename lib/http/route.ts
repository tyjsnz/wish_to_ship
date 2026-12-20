import { NextResponse } from "next/server";

import { AppError, serializeError } from "@/lib/http/errors";
import { REQUEST_ID_HEADER, resolveRequestId } from "@/lib/http/request-id";
import { logger } from "@/lib/observability/logger";

type ApiHandler = (
  request: Request,
  context: { requestId: string },
) => Promise<Response> | Response;

export function withApiHandler(handler: ApiHandler) {
  return async (request: Request): Promise<Response> => {
    const requestId = resolveRequestId(request.headers.get(REQUEST_ID_HEADER));

    try {
      const response = await handler(request, { requestId });
      response.headers.set(REQUEST_ID_HEADER, requestId);
      return response;
    } catch (error) {
      const result = serializeError(error, requestId);
      const errorName = error instanceof Error ? error.name : "UnknownError";
      const errorCode = error instanceof AppError ? error.code : undefined;

      logger.error("api_request_failed", {
        requestId,
        path: new URL(request.url).pathname,
        status: result.status,
        errorName,
        errorCode,
      });

      return NextResponse.json(result.body, {
        status: result.status,
        headers: {
          [REQUEST_ID_HEADER]: requestId,
          "cache-control": "no-store",
        },
      });
    }
  };
}
