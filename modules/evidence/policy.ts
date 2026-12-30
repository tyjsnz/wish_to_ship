// 2026-12-31 M3 (ADR-0005 §2.3): pure evidence visibility & verification permission rules.

export interface EvidencePolicySubject {
  consentScope: string;
  actorUserId: string;
}

export type EvidenceAccessContext =
  | { kind: "private_reader"; actorUserId: string; isManager: boolean }
  | { kind: "public_moderator"; actorUserId: string };

/**
 * Private readers (canViewPrivateWish) see public + workspace evidence, and see private
 * evidence only when they authored it or canManageWish.
 * Pure public Moderator governance on a public Wish sees ONLY public scope evidence.
 */
export function canViewEvidence(
  evidence: EvidencePolicySubject,
  context: EvidenceAccessContext,
): boolean {
  if (context.kind === "public_moderator") {
    return evidence.consentScope === "public";
  }
  if (
    evidence.consentScope === "public" ||
    evidence.consentScope === "workspace"
  ) {
    return true;
  }
  if (evidence.consentScope === "private") {
    return context.isManager || evidence.actorUserId === context.actorUserId;
  }
  return false;
}

/**
 * Verification requires viewing the evidence first, then being canManageWish or
 * a platform Moderator acting on public-scope evidence of a public Wish.
 */
export function buildEvidenceAccessContext(
  governance: {
    accessKind: "private" | "public_moderator";
    isManager: boolean;
  },
  actorUserId: string,
): EvidenceAccessContext {
  return governance.accessKind === "public_moderator"
    ? { kind: "public_moderator", actorUserId }
    : { kind: "private_reader", actorUserId, isManager: governance.isManager };
}

export function canVerifyEvidence(
  evidence: EvidencePolicySubject,
  context: EvidenceAccessContext,
): boolean {
  if (!canViewEvidence(evidence, context)) return false;
  if (context.kind === "public_moderator") {
    return evidence.consentScope === "public";
  }
  return context.isManager;
}
