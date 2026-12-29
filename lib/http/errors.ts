export type ErrorDetails = Record<string, unknown>;

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: ErrorDetails;
  };
}

export interface SerializedError {
  status: number;
  body: ApiErrorBody;
  isUnexpected: boolean;
}

export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: ErrorDetails;
  // 2026-12-30 M2: optional response headers (e.g. Retry-After on 429).
  readonly headers?: Record<string, string>;

  constructor(options: {
    code: string;
    status: number;
    message: string;
    details?: ErrorDetails;
    headers?: Record<string, string>;
  }) {
    super(options.message);
    this.name = "AppError";
    this.code = options.code;
    this.status = options.status;
    this.details = options.details;
    this.headers = options.headers;
  }
}

const UNEXPECTED_ERROR_MESSAGE = "服务暂时不可用，请稍后重试。";

export function serializeError(
  error: unknown,
  requestId: string,
): SerializedError {
  if (error instanceof AppError) {
    return {
      status: error.status,
      isUnexpected: error.status >= 500,
      body: {
        error: {
          code: error.code,
          message: error.message,
          requestId,
          ...(error.details ? { details: error.details } : {}),
        },
      },
    };
  }

  return {
    status: 500,
    isUnexpected: true,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: UNEXPECTED_ERROR_MESSAGE,
        requestId,
      },
    },
  };
}
