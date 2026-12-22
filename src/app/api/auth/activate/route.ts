import { NextRequest, NextResponse } from "next/server";
import { ScopeType, UserStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword, hashToken } from "@/lib/auth/crypto";
import { revokeAllUserSessions } from "@/lib/auth/session";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const activateSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8).max(128),
});

export async function POST(req: NextRequest) {
  try {
    const body = activateSchema.parse(await req.json());
    const tokenHash = hashToken(body.token);
    const now = new Date();

    const record = await db.invitationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.usedAt !== null || record.expiresAt <= now) {
      return NextResponse.json(
        { error: "Invalid or expired token" },
        { status: 400 }
      );
    }

    if (record.user.status === UserStatus.SUSPENDED) {
      return NextResponse.json(
        { error: "Account is suspended" },
        { status: 403 }
      );
    }

    const passwordHash = await hashPassword(body.password);

    await db.$transaction([
      db.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          status: UserStatus.ACTIVE,
          activatedAt: record.user.activatedAt ?? now,
        },
      }),
      db.invitationToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      }),
    ]);

    if (record.purpose === "PASSWORD_RESET") {
      await revokeAllUserSessions(record.userId);
    }

    await recordAuditEvent({
      actorUserId: record.userId,
      scopeType: ScopeType.GLOBAL,
      entityType: "user",
      entityId: record.userId,
      action:
        record.purpose === "PASSWORD_RESET"
          ? "auth.password_reset"
          : "auth.account_activated",
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

