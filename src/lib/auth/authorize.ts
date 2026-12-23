import { AuditOutcome, RoleKey, ScopeType } from "@prisma/client";
import { Capability, hasCapability } from "@/lib/auth/capabilities";
import { recordAuditEvent } from "@/lib/audit";

export interface MembershipSummary {
  id: string;
  role: RoleKey;
  scopeType: ScopeType;
  manufacturerId: string | null;
  clientId: string | null;
  institutionId: string | null;
  capabilities: string[];
  isActive: boolean;
}

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  sessionId: string;
  mfaEnabled?: boolean;
  memberships: MembershipSummary[];
}

export interface ScopeTarget {
  scopeType: ScopeType;
  manufacturerId?: string | null;
  clientId?: string | null;
  institutionId?: string | null;
}

/**
 * Checks whether a single active membership covers the requested target scope.
 * Hierarchy: GLOBAL > MANUFACTURER > CLIENT > INSTITUTION.
 */
export function doesMembershipCoverTarget(
  membership: MembershipSummary,
  target: ScopeTarget
): boolean {
  if (!membership.isActive) return false;

  if (membership.scopeType === ScopeType.GLOBAL) {
    return true;
  }

  if (membership.scopeType === ScopeType.MANUFACTURER) {
    if (!membership.manufacturerId) return false;
    if (target.scopeType === ScopeType.GLOBAL) return false;
    return target.manufacturerId === membership.manufacturerId;
  }

  if (membership.scopeType === ScopeType.CLIENT) {
    if (!membership.clientId) return false;
    if (
      target.scopeType !== ScopeType.CLIENT &&
      target.scopeType !== ScopeType.INSTITUTION
    ) {
      return false;
    }
    return target.clientId === membership.clientId;
  }

  if (membership.scopeType === ScopeType.INSTITUTION) {
    if (!membership.institutionId) return false;
    if (target.scopeType !== ScopeType.INSTITUTION) return false;
    return target.institutionId === membership.institutionId;
  }

  return false;
}

export function findAuthorizingMembership(
  memberships: readonly MembershipSummary[],
  capability: Capability,
  target: ScopeTarget
): MembershipSummary | null {
  for (const membership of memberships) {
    if (!hasCapability(membership.role, membership.capabilities, capability)) {
      continue;
    }
    if (doesMembershipCoverTarget(membership, target)) {
      return membership;
    }
  }
  return null;
}

export class AuthorizationError extends Error {
  readonly status: number;

  constructor(message = "Forbidden", status = 403) {
    super(message);
    this.name = "AuthorizationError";
    this.status = status;
  }
}

export async function requireAuthorizedScope(
  auth: AuthContext | null,
  capability: Capability,
  target: ScopeTarget,
  auditContext?: { entityType: string; entityId?: string | null; action: string }
): Promise<MembershipSummary> {
  if (!auth) {
    throw new AuthorizationError("Authentication required", 401);
  }

  const match = findAuthorizingMembership(auth.memberships, capability, target);
  if (!match) {
    const scopeId =
      target.institutionId ?? target.clientId ?? target.manufacturerId ?? null;
    await recordAuditEvent({
      actorUserId: auth.userId,
      scopeType: target.scopeType,
      scopeId,
      entityType: auditContext?.entityType ?? "authorization",
      entityId: auditContext?.entityId ?? scopeId,
      action: auditContext?.action ?? `denied.${capability}`,
      outcome: AuditOutcome.DENIED,
      metadata: {
        requiredCapability: capability,
        targetScopeType: target.scopeType,
      },
    });
    throw new AuthorizationError("Access denied for requested scope", 403);
  }

  return match;
}

