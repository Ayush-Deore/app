import { NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { AuthorizationError } from "@/lib/auth/authorize";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

export async function POST() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) throw new AuthorizationError("Authentication required", 401);

    await db.user.update({
      where: { id: auth.userId },
      data: { mfaEnabled: false, mfaSecret: null },
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      scopeType: ScopeType.GLOBAL,
      entityType: "user",
      entityId: auth.userId,
      action: "auth.mfa_disabled",
    });

    return NextResponse.json({ ok: true, mfaEnabled: false });
  } catch (err) {
    return handleApiError(err);
  }
}
