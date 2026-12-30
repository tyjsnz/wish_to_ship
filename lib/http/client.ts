export interface ApiClientErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: {
      fields?: Record<string, string[]>;
      [key: string]: unknown;
    };
  };
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly fields: Record<string, string[]>;
  // 2026-12-31 M3: expose non-field error details (e.g. ReadinessPolicy missingConditions).
  readonly details: Record<string, unknown>;

  constructor(status: number, body: ApiClientErrorBody) {
    super(body.error.message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = body.error.code;
    this.requestId = body.error.requestId;
    this.fields = body.error.details?.fields ?? {};
    this.details = body.error.details ?? {};
  }
}

export async function readApiResponse<T>(response: Response): Promise<T> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const candidate = payload as Partial<ApiClientErrorBody> | null;
    if (
      candidate?.error &&
      typeof candidate.error.code === "string" &&
      typeof candidate.error.message === "string" &&
      typeof candidate.error.requestId === "string"
    ) {
      throw new ApiClientError(
        response.status,
        candidate as ApiClientErrorBody,
      );
    }
    throw new Error("请求失败，请稍后重试。");
  }

  return payload as T;
}

export async function apiRequest<T>(
  url: string,
  options: {
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    headers?: Record<string, string>; // 2026-12-30 M2: e.g. Idempotency-Key
  },
): Promise<T> {
  const response = await fetch(url, {
    method: options.method,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      ...(options.method === "GET"
        ? {}
        : { "Content-Type": "application/json" }),
      ...options.headers,
    },
    ...(options.method === "GET"
      ? {}
      : { body: JSON.stringify(options.body ?? {}) }),
  });
  return readApiResponse<T>(response);
}

export function messageFromClientError(
  error: unknown,
  fallback = "操作失败，请稍后重试。",
): string {
  if (error instanceof ApiClientError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}
