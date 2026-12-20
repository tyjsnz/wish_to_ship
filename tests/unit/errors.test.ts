import { describe, expect, it } from "vitest";

import { AppError, serializeError } from "@/lib/http/errors";

describe("serializeError", () => {
  it("preserves an intentional error code, details, and request id", () => {
    const result = serializeError(
      new AppError({
        code: "CONFLICT",
        status: 409,
        message: "该状态不能继续转换。",
        details: { allowed: ["archived"] },
      }),
      "req-12345678",
    );

    expect(result.status).toBe(409);
    expect(result.isUnexpected).toBe(false);
    expect(result.body).toEqual({
      error: {
        code: "CONFLICT",
        message: "该状态不能继续转换。",
        requestId: "req-12345678",
        details: { allowed: ["archived"] },
      },
    });
  });

  it("hides messages and stacks from unexpected errors", () => {
    const result = serializeError(
      new Error(
        'connect failed for postgres://admin:secret@db "SELECT private_rows"',
      ),
      "req-abcdefgh",
    );

    expect(result.status).toBe(500);
    expect(result.isUnexpected).toBe(true);
    expect(result.body.error.code).toBe("INTERNAL_ERROR");
    expect(result.body.error.message).toBe("服务暂时不可用，请稍后重试。");
    expect(result.body.error.requestId).toBe("req-abcdefgh");
    expect(JSON.stringify(result.body)).not.toContain("secret");
    expect(JSON.stringify(result.body)).not.toContain("SELECT");
  });
});
