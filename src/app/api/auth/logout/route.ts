import { NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import {
  clearSessionCookie,
  getCurrentAuth,
  revokeSessionById,
} from "@/lib/auth/session";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

export async function POST() {
  try {
    const auth = await getCurrentAuth();
    if (auth) {
      await revokeSessionById(auth.sessionId);
      await recordAuditEvent({
        actorUserId: auth.userId,
        scopeType: ScopeType.GLOBAL,
        entityType: "session",
        entityId: auth.sessionId,
        action: "auth.logout",
      });
    }
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

