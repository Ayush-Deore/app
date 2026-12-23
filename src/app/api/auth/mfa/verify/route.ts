import { NextRequest, NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { AuthorizationError } from "@/lib/auth/authorize";
import { verifyTotpCode } from "@/lib/auth/totp";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const verifySchema = z.object({
  code: z.string().trim().min(6).max(8),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) throw new AuthorizationError("Authentication required", 401);

    const body = verifySchema.parse(await req.json());
    const user = await db.user.findUnique({ where: { id: auth.userId } });
    if (!user || !user.mfaSecret) {
      return NextResponse.json(
        { error: "MFA setup has not been initiated." },
        { status: 400 }
      );
    }

    if (!verifyTotpCode(user.mfaSecret, body.code)) {
      return NextResponse.json(
        { error: "Invalid authenticator code." },
        { status: 400 }
      );
    }

    await db.user.update({
      where: { id: user.id },
      data: { mfaEnabled: true },
    });

    await recordAuditEvent({
      actorUserId: user.id,
      scopeType: ScopeType.GLOBAL,
      entityType: "user",
      entityId: user.id,
      action: "auth.mfa_enabled",
    });

    return NextResponse.json({ ok: true, mfaEnabled: true });
  } catch (err) {
    return handleApiError(err);
  }
}
