import { AppError } from "@/lib/http/errors";
import { wishRateLimited } from "@/modules/wish/errors";

// 2026-12-31 M3 (ADR-0005): evidence-specific error factories.

export function evidenceNotFound(): AppError {
  return new AppError({
    code: "EVIDENCE_NOT_FOUND",
    status: 404,
    message: "证据不存在或你无权访问该证据。",
  });
}

export function evidenceDuplicate(): AppError {
  return new AppError({
    code: "EVIDENCE_DUPLICATE",
    status: 409,
    message: "你已提交过该类型的意愿，请勿重复提交。",
  });
}

export function evidenceRateLimited(retryAfterSeconds: number): AppError {
  return wishRateLimited(retryAfterSeconds, "提交证据过于频繁，请稍后再试。");
}
