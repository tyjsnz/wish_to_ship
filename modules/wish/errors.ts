import { AppError } from "@/lib/http/errors";

// 2026-12-30 M2: 统一的需求领域错误工厂（404 不泄漏资源存在性，403 仅用于已可见但角色不足）。

export function wishNotFound(): AppError {
  return new AppError({
    code: "WISH_NOT_FOUND",
    status: 404,
    message: "需求不存在或你无权访问。",
  });
}

export function wishActionForbidden(): AppError {
  return new AppError({
    code: "WISH_ACTION_FORBIDDEN",
    status: 403,
    message: "你的角色不能执行此需求操作。",
  });
}

export function publicConsentRequired(): AppError {
  return new AppError({
    code: "PUBLIC_CONSENT_REQUIRED",
    status: 400,
    message: "公开需求前请先阅读并确认公开授权说明。",
    details: {
      fields: {
        confirmPublicConsent: ["公开需求必须勾选确认公开授权"],
      },
    },
  });
}

export function wishAlreadyArchived(): AppError {
  return new AppError({
    code: "WISH_ALREADY_ARCHIVED",
    status: 409,
    message: "该需求已归档，不能重复执行此操作。",
  });
}

export function wishStateConflict(message?: string): AppError {
  return new AppError({
    code: "WISH_STATE_CONFLICT",
    status: 409,
    message: message ?? "当前需求状态不允许执行此操作。",
  });
}

export function idempotencyConflict(): AppError {
  return new AppError({
    code: "IDEMPOTENCY_CONFLICT",
    status: 409,
    message: "相同的 Idempotency-Key 已用于不同的请求内容，请更换后重试。",
  });
}

// 2026-12-31 M3: optional custom message for evidence submission rate limit (M2 default unchanged).
export function wishRateLimited(
  retryAfterSeconds: number,
  message = "创建需求过于频繁，请稍后再试。",
): AppError {
  const seconds = Math.max(1, Math.ceil(retryAfterSeconds));
  return new AppError({
    code: "RATE_LIMITED",
    status: 429,
    message,
    details: { retryAfterSeconds: seconds },
    headers: { "Retry-After": String(seconds) },
  });
}

// 2026-12-31 M3 (ADR-0005 §6): build_ready hard gate (AT-009 / AT-010).
export function buildReadinessBlocked(details: {
  policyVersion: string;
  missingConditions: string[];
  waivableMissingConditions: string[];
}): AppError {
  return new AppError({
    code: "BUILD_READINESS_BLOCKED",
    status: 409,
    message:
      "当前需求尚未满足进入待建造（build_ready）的条件，请查看缺失条件列表。",
    details: { ...details },
  });
}

export function idempotencyKeyInvalid(): AppError {
  return new AppError({
    code: "VALIDATION_ERROR",
    status: 400,
    message: "提交的内容有误，请检查后重试。",
    details: {
      fields: {
        "Idempotency-Key": ["Idempotency-Key 必须为 1 到 128 个非空白字符"],
      },
    },
  });
}
