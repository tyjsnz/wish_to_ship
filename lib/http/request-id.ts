export const REQUEST_ID_HEADER = "x-request-id";

const SAFE_REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/;

/**
 * Accept a safe correlation ID from an upstream proxy when present; otherwise
 * generate one. Unsafe values are never echoed into headers or logs.
 */
export function resolveRequestId(candidate: string | null | undefined): string {
  if (candidate && SAFE_REQUEST_ID.test(candidate)) {
    return candidate;
  }
  return crypto.randomUUID();
}
