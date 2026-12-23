import { NextRequest, NextResponse } from "next/server";
import { ScopeType, UserStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/crypto";
import { verifyTotpCode } from "@/lib/auth/totp";
import { createUserSession, setSessionCookie } from "@/lib/auth/session";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const loginSchema = z.object({
  email: z.string().email().transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1),
  totpCode: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = loginSchema.parse(await req.json());
    const userAgent = req.headers.get("user-agent");
    const ipAddress = req.headers.get("x-forwarded-for") ?? "local";

    const user = await db.user.findUnique({
      where: { email: body.email },
      include: { memberships: { where: { isActive: true } } },
    });

    if (!user || !user.passwordHash) {
      await db.loginEvent.create({
        data: {
          userId: user?.id ?? null,
          emailAttempted: body.email,
          success: false,
          reason: "INVALID_CREDENTIALS",
          userAgent,
          ipAddress,
        },
      });
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      await db.loginEvent.create({
        data: {
          userId: user.id,
          emailAttempted: body.email,
          success: false,
          reason: `USER_${user.status}`,
          userAgent,
          ipAddress,
        },
      });
      return NextResponse.json(
        { error: "Account is not active" },
        { status: 403 }
      );
    }

    const valid = await verifyPassword(body.password, user.passwordHash);
    if (!valid) {
      await db.loginEvent.create({
        data: {
          userId: user.id,
          emailAttempted: body.email,
          success: false,
          reason: "INVALID_PASSWORD",
          userAgent,
          ipAddress,
        },
      });
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    if (user.mfaEnabled && user.mfaSecret) {
      if (!body.totpCode) {
        return NextResponse.json({ mfaRequired: true });
      }
      if (!verifyTotpCode(user.mfaSecret, body.totpCode)) {
        await db.loginEvent.create({
          data: {
            userId: user.id,
            emailAttempted: body.email,
            success: false,
            reason: "INVALID_MFA_CODE",
            userAgent,
            ipAddress,
          },
        });
        return NextResponse.json(
          { error: "Invalid MFA authenticator code", mfaRequired: true },
          { status: 401 }
        );
      }
    }

    const { token, expiresAt, sessionId } = await createUserSession(user.id, {
      userAgent,
      ipAddress,
    });
    await setSessionCookie(token, expiresAt);

    await db.loginEvent.create({
      data: {
        userId: user.id,
        emailAttempted: body.email,
        success: true,
        userAgent,
        ipAddress,
      },
    });

    await recordAuditEvent({
      actorUserId: user.id,
      scopeType: ScopeType.GLOBAL,
      entityType: "session",
      entityId: sessionId,
      action: "auth.login",
    });

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        memberships: user.memberships,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

