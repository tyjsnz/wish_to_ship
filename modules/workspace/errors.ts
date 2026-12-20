import { AppError } from "@/lib/http/errors";

export function workspaceNotFound(): AppError {
  return new AppError({
    code: "WORKSPACE_NOT_FOUND",
    status: 404,
    message: "工作区不存在或你无权访问。",
  });
}

export function workspaceSlugTaken(): AppError {
  return new AppError({
    code: "WORKSPACE_SLUG_TAKEN",
    status: 409,
    message: "这个工作区标识已被使用。",
  });
}

export function workspaceActionForbidden(): AppError {
  return new AppError({
    code: "WORKSPACE_ACTION_FORBIDDEN",
    status: 403,
    message: "你的工作区角色不能执行此操作。",
  });
}

export function lastOwnerProtected(): AppError {
  return new AppError({
    code: "LAST_OWNER_PROTECTED",
    status: 409,
    message: "工作区必须保留一名 Owner；请先明确转移所有权。",
  });
}

export function memberNotFound(): AppError {
  return new AppError({
    code: "MEMBER_NOT_FOUND",
    status: 404,
    message: "工作区成员不存在。",
  });
}

export function roleUnchanged(): AppError {
  return new AppError({
    code: "ROLE_UNCHANGED",
    status: 409,
    message: "成员角色没有变化。",
  });
}

export function alreadyWorkspaceOwner(): AppError {
  return new AppError({
    code: "ALREADY_WORKSPACE_OWNER",
    status: 409,
    message: "该成员已经是 Owner。",
  });
}

export function alreadyWorkspaceMember(): AppError {
  return new AppError({
    code: "ALREADY_WORKSPACE_MEMBER",
    status: 409,
    message: "该邮箱已是工作区成员。",
  });
}

export function invitationNotFound(): AppError {
  return new AppError({
    code: "INVITATION_NOT_FOUND",
    status: 404,
    message: "邀请不存在或已失效。",
  });
}

export function invitationExpired(): AppError {
  return new AppError({
    code: "INVITATION_EXPIRED",
    status: 410,
    message: "这份邀请已过期，请联系工作区管理员重新邀请。",
  });
}

export function invitationNotPending(): AppError {
  return new AppError({
    code: "INVITATION_NOT_PENDING",
    status: 409,
    message: "这份邀请已处理，不能再次使用。",
  });
}

export function invitationAlreadyPending(): AppError {
  return new AppError({
    code: "INVITATION_ALREADY_PENDING",
    status: 409,
    message: "该邮箱已有待处理邀请。",
  });
}

export function invitationEmailMismatch(): AppError {
  return new AppError({
    code: "INVITATION_EMAIL_MISMATCH",
    status: 403,
    message: "当前登录邮箱与邀请邮箱不匹配。",
  });
}

export function invitationEmailDeliveryFailed(): AppError {
  return new AppError({
    code: "INVITATION_EMAIL_DELIVERY_FAILED",
    status: 502,
    message: "邀请已记录，但邮件暂时未能发送；请稍后撤销后重试。",
  });
}
