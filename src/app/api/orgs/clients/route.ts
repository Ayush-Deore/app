import { NextRequest, NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import {
  AuthorizationError,
  requireAuthorizedScope,
} from "@/lib/auth/authorize";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const createClientSchema = z.object({
  manufacturerId: z.string().min(1),
  name: z.string().min(2).max(120),
  code: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/),
});

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) throw new AuthorizationError("Authentication required", 401);

    const hasGlobal = auth.memberships.some(
      (m) => m.scopeType === ScopeType.GLOBAL && m.isActive
    );
    const mfgIds = auth.memberships
      .filter((m) => m.scopeType === ScopeType.MANUFACTURER && m.manufacturerId)
      .map((m) => m.manufacturerId as string);
    const clientIds = auth.memberships
      .filter((m) => m.scopeType === ScopeType.CLIENT && m.clientId)
      .map((m) => m.clientId as string);

    if (!hasGlobal && mfgIds.length === 0 && clientIds.length === 0) {
      return NextResponse.json({ clients: [] });
    }

    const clients = await db.client.findMany({
      where: hasGlobal
        ? undefined
        : {
            OR: [
              ...(mfgIds.length ? [{ manufacturerId: { in: mfgIds } }] : []),
              ...(clientIds.length ? [{ id: { in: clientIds } }] : []),
            ],
          },
      orderBy: { createdAt: "desc" },
      include: {
        manufacturer: { select: { id: true, name: true, code: true } },
        _count: { select: { institutions: true } },
      },
    });

    return NextResponse.json({ clients });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getCurrentAuth();
    const body = createClientSchema.parse(await req.json());

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.CLIENT_MANAGE,
      {
        scopeType: ScopeType.MANUFACTURER,
        manufacturerId: body.manufacturerId,
      },
      { entityType: "client", action: "client.create" }
    );

    const client = await db.client.create({
      data: {
        manufacturerId: body.manufacturerId,
        name: body.name,
        code: body.code.toUpperCase(),
      },
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.CLIENT,
      scopeId: client.id,
      entityType: "client",
      entityId: client.id,
      action: "client.created",
      metadata: { code: client.code },
    });

    return NextResponse.json({ client }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

