import { NextRequest, NextResponse } from "next/server";
import { ScopeType, UserStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth, revokeAllUserSessions } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const updateStatusSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { userId } = await context.params;
    const body = updateStatusSchema.parse(await req.json());

    const targetUser = await db.user.findUnique({
      where: { id: userId },
      include: { memberships: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const primaryMembership = targetUser.memberships[0];
    await requireAuthorizedScope(
      auth,
      CAPABILITIES.ADMIN_MANAGE,
      primaryMembership
        ? {
            scopeType: primaryMembership.scopeType,
            manufacturerId: primaryMembership.manufacturerId,
            clientId: primaryMembership.clientId,
            institutionId: primaryMembership.institutionId,
          }
        : { scopeType: ScopeType.GLOBAL },
      {
        entityType: "user",
        entityId: targetUser.id,
        action: `admin.status_${body.status.toLowerCase()}`,
      }
    );

    if (auth?.userId === targetUser.id && body.status === "SUSPENDED") {
      return NextResponse.json(
        { error: "Cannot suspend your own active account" },
        { status: 400 }
      );
    }

    const updated = await db.user.update({
      where: { id: targetUser.id },
      data: {
        status:
          body.status === "SUSPENDED"
            ? UserStatus.SUSPENDED
            : UserStatus.ACTIVE,
        suspendedAt: body.status === "SUSPENDED" ? new Date() : null,
      },
      select: {
        id: true,
        email: true,
        name: true,
        status: true,
        suspendedAt: true,
      },
    });

    let revokedSessions = 0;
    if (body.status === "SUSPENDED") {
      revokedSessions = await revokeAllUserSessions(targetUser.id);
    }

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: primaryMembership?.scopeType ?? ScopeType.GLOBAL,
      scopeId:
        primaryMembership?.institutionId ??
        primaryMembership?.clientId ??
        primaryMembership?.manufacturerId ??
        null,
      entityType: "user",
      entityId: targetUser.id,
      action:
        body.status === "SUSPENDED" ? "admin.suspended" : "admin.reactivated",
      metadata: { revokedSessions },
    });

    return NextResponse.json({ admin: updated, revokedSessions });
  } catch (err) {
    return handleApiError(err);
  }
}

