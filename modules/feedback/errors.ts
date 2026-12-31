import { AppError } from "@/lib/http/errors";

// 2026-12-31 M5 (ADR-0007 §2): tester authorization, feedback and adoption errors.

export function testerUserNotFound(): AppError {
  return new AppError({
    code: "TESTER_USER_NOT_FOUND",
    status: 404,
    message: "要授权的用户不存在。",
  });
}

export function testerNotFound(): AppError {
  return new AppError({
    code: "TESTER_NOT_FOUND",
    status: 404,
    message: "测试者授权记录不存在或无权访问。",
  });
}

export function testerAlreadyAuthorized(): AppError {
  return new AppError({
    code: "TESTER_ALREADY_AUTHORIZED",
    status: 409,
    message: "该用户已经是此需求的有效授权测试者。",
  });
}

export function feedbackNotFound(): AppError {
  return new AppError({
    code: "FEEDBACK_NOT_FOUND",
    status: 404,
    message: "试用反馈不存在或你无权访问。",
  });
}

export function feedbackDuplicate(): AppError {
  return new AppError({
    code: "FEEDBACK_DUPLICATE",
    status: 409,
    message: "你已经对该交付提交过有效反馈；如需修改，请先撤回原反馈。",
  });
}

export function shippedCaseNotFound(): AppError {
  return new AppError({
    code: "SHIPPED_CASE_NOT_FOUND",
    status: 404,
    message: "公开案例不存在或尚未达到已采用状态。",
  });
}

export function adoptionNotReady(details: {
  policyVersion: string;
  missingRequirements: string[];
}): AppError {
  return new AppError({
    code: "ADOPTION_NOT_READY",
    status: 409,
    message:
      "当前需求尚未满足转为「已采用」（adopted）的条件：需要至少一条来自原始需求者或授权测试者的有效正向试用反馈。",
    details: { ...details },
  });
}
