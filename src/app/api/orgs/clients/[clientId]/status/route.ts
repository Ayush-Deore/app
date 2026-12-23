import { NextRequest, NextResponse } from "next/server";
import { OrgStatus, ScopeType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const statusSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ clientId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { clientId } = await context.params;
    const body = statusSchema.parse(await req.json());

    const client = await db.client.findUnique({ where: { id: clientId } });
    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.CLIENT_MANAGE,
      {
        scopeType: ScopeType.MANUFACTURER,
        manufacturerId: client.manufacturerId,
      },
      {
        entityType: "client",
        entityId: client.id,
        action: `client.status_${body.status.toLowerCase()}`,
      }
    );

    const updated = await db.client.update({
      where: { id: client.id },
      data: {
        status:
          body.status === "SUSPENDED" ? OrgStatus.SUSPENDED : OrgStatus.ACTIVE,
      },
    });

    await recordAuditEvent({
      actorUserId: auth!.userId,
      scopeType: ScopeType.CLIENT,
      scopeId: client.id,
      entityType: "client",
      entityId: client.id,
      action:
        body.status === "SUSPENDED" ? "client.suspended" : "client.reactivated",
    });

    return NextResponse.json({ client: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
