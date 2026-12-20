import type { ZodType } from "zod";

import { AppError } from "@/lib/http/errors";
import { parseInput } from "@/lib/http/validation";

const MAX_JSON_BYTES = 64 * 1024;

export async function readJsonBody(request: Request): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BYTES) {
    throw new AppError({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
      message: "请求内容过大。",
    });
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_JSON_BYTES) {
    throw new AppError({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
      message: "请求内容过大。",
    });
  }
  if (!text.trim()) {
    return {};
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError({
      code: "INVALID_JSON",
      status: 400,
      message: "请求正文不是有效的 JSON。",
    });
  }
}

export async function readValidatedJson<T>(
  request: Request,
  schema: ZodType<T>,
): Promise<T> {
  return parseInput(schema, await readJsonBody(request));
}
