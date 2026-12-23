import { NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { AuthorizationError } from "@/lib/auth/authorize";
import { buildTotpUri, generateTotpSecret } from "@/lib/auth/totp";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

export async function POST() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) throw new AuthorizationError("Authentication required", 401);

    const secret = generateTotpSecret();
    await db.user.update({
      where: { id: auth.userId },
      data: { mfaSecret: secret, mfaEnabled: false },
    });

    const otpauthUri = buildTotpUri(auth.email, secret);
    const qrSvg = await QRCode.toString(otpauthUri, {
      type: "svg",
      margin: 1,
      width: 200,
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      scopeType: ScopeType.GLOBAL,
      entityType: "user",
      entityId: auth.userId,
      action: "auth.mfa_setup_initiated",
    });

    return NextResponse.json({ secret, otpauthUri, qrSvg });
  } catch (err) {
    return handleApiError(err);
  }
}
