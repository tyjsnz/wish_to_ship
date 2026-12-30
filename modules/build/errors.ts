import { AppError } from "@/lib/http/errors";

// 2026-12-31 M4 (ADR-0006 §4): build application / project domain errors.

export function buildActionForbidden(): AppError {
  return new AppError({
    code: "BUILD_ACTION_FORBIDDEN",
    status: 403,
    message: "你的身份不能执行此建造承接操作。",
  });
}

export function applicationNotFound(): AppError {
  return new AppError({
    code: "APPLICATION_NOT_FOUND",
    status: 404,
    message: "承接申请不存在或你无权访问。",
  });
}

export function applicationDuplicate(): AppError {
  return new AppError({
    code: "APPLICATION_DUPLICATE",
    status: 409,
    message: "你已经对该 Brief 提交过承接申请。",
  });
}

export function applicationNotPending(): AppError {
  return new AppError({
    code: "APPLICATION_NOT_PENDING",
    status: 409,
    message: "该承接申请已被处理，不能重复决定。",
  });
}

export function projectNotFound(): AppError {
  return new AppError({
    code: "PROJECT_NOT_FOUND",
    status: 404,
    message: "建造项目不存在或你无权访问。",
  });
}
