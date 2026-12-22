import { AuditOutcome, Prisma, ScopeType } from "@prisma/client";
import { db } from "@/lib/db";

export interface AuditInput {
  actorUserId?: string | null;
  scopeType: ScopeType;
  scopeId?: string | null;
  entityType: string;
  entityId?: string | null;
  action: string;
  outcome?: AuditOutcome;
  metadata?: Prisma.InputJsonValue;
}

export async function recordAuditEvent(input: AuditInput): Promise<void> {
  await db.auditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      scopeType: input.scopeType,
      scopeId: input.scopeId ?? null,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      action: input.action,
      outcome: input.outcome ?? AuditOutcome.SUCCESS,
      metadata: input.metadata,
    },
  });
}

