import type { Prisma } from "@/lib/generated/prisma/client";

export type AuditEntityType =
  | "workspace"
  | "workspace_membership"
  | "workspace_invitation"
  | "wish" // 2026-12-30 M2
  | "evidence" // 2026-12-31 M3
  | "opportunity_assessment" // 2026-12-31 M3
  | "brief" // 2026-12-31 M4
  | "build_application" // 2026-12-31 M4
  | "build_project" // 2026-12-31 M4
  | "wish_tester_authorization" // 2026-12-31 M5
  | "delivery" // 2026-12-31 M5
  | "adoption_feedback" // 2026-12-31 M5
  | "account"; // 2027-01-01 C-14 (data export / self-service anonymization)

export interface AuditEvent {
  actorUserId: string | null;
  workspaceId: string | null;
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  changeSummary: Prisma.InputJsonValue;
  requestId?: string;
}

export async function writeAudit(
  tx: Prisma.TransactionClient,
  event: AuditEvent,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorUserId: event.actorUserId,
      workspaceId: event.workspaceId,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      changeSummary: event.changeSummary,
      requestId: event.requestId ?? null,
    },
  });
}
