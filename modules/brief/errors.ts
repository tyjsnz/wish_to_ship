import { AppError } from "@/lib/http/errors";

// 2026-12-31 M4 (ADR-0006): Brief domain errors.

export function briefNotFound(): AppError {
  return new AppError({
    code: "BRIEF_NOT_FOUND",
    status: 404,
    message: "需求包（Brief）不存在或尚未创建。",
  });
}

export function briefStateConflict(message?: string): AppError {
  return new AppError({
    code: "BRIEF_STATE_CONFLICT",
    status: 409,
    message: message ?? "当前 Brief 或需求状态不允许执行此操作。",
  });
}

export function opportunityNotFound(): AppError {
  return new AppError({
    code: "OPPORTUNITY_NOT_FOUND",
    status: 404,
    message: "建造机会不存在或暂未公开。",
  });
}

export function opportunityNotOpen(message?: string): AppError {
  return new AppError({
    code: "OPPORTUNITY_NOT_OPEN",
    status: 409,
    message: message ?? "该建造机会当前不接受承接申请。",
  });
}
