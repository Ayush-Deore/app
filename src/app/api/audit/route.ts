import { NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES, hasCapability } from "@/lib/auth/capabilities";
import { AuthorizationError } from "@/lib/auth/authorize";
import { handleApiError } from "@/lib/http";

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) throw new AuthorizationError("Authentication required", 401);

    const canView = auth.memberships.some((m) =>
      hasCapability(m.role, m.capabilities, CAPABILITIES.AUDIT_VIEW)
    );
    if (!canView) {
      throw new AuthorizationError("Missing audit.view capability", 403);
    }

    const hasGlobal = auth.memberships.some(
      (m) => m.scopeType === ScopeType.GLOBAL && m.isActive
    );
    const scopeIds = auth.memberships
      .flatMap((m) => [m.manufacturerId, m.clientId, m.institutionId])
      .filter((id): id is string => Boolean(id));

    const events = await db.auditLog.findMany({
      where: hasGlobal ? undefined : { scopeId: { in: scopeIds } },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        actor: { select: { id: true, email: true, name: true } },
      },
    });

    return NextResponse.json({ events });
  } catch (err) {
    return handleApiError(err);
  }
}

