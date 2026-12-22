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

const createInstitutionSchema = z.object({
  clientId: z.string().min(1),
  name: z.string().min(2).max(150),
  code: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) throw new AuthorizationError("Authentication required", 401);

    const clientIdFilter = req.nextUrl.searchParams.get("clientId");
    if (clientIdFilter) {
      const client = await db.client.findUnique({
        where: { id: clientIdFilter },
      });
      if (!client) {
        return NextResponse.json({ institutions: [] });
      }
      await requireAuthorizedScope(
        auth,
        CAPABILITIES.INSTITUTION_VIEW,
        {
          scopeType: ScopeType.CLIENT,
          manufacturerId: client.manufacturerId,
          clientId: client.id,
        },
        { entityType: "institution", action: "institution.list" }
      );
    }

    const hasGlobal = auth.memberships.some(
      (m) => m.scopeType === ScopeType.GLOBAL && m.isActive
    );
    const mfgIds = auth.memberships
      .filter((m) => m.scopeType === ScopeType.MANUFACTURER && m.manufacturerId)
      .map((m) => m.manufacturerId as string);
    const clientIds = auth.memberships
      .filter((m) => m.scopeType === ScopeType.CLIENT && m.clientId)
      .map((m) => m.clientId as string);
    const instIds = auth.memberships
      .filter((m) => m.scopeType === ScopeType.INSTITUTION && m.institutionId)
      .map((m) => m.institutionId as string);

    const institutions = await db.institution.findMany({
      where: {
        ...(clientIdFilter ? { clientId: clientIdFilter } : {}),
        ...(hasGlobal
          ? {}
          : {
              OR: [
                ...(mfgIds.length ? [{ manufacturerId: { in: mfgIds } }] : []),
                ...(clientIds.length ? [{ clientId: { in: clientIds } }] : []),
                ...(instIds.length ? [{ id: { in: instIds } }] : []),
              ],
            }),
      },
      orderBy: { createdAt: "desc" },
      include: {
        client: { select: { id: true, name: true, code: true } },
        _count: { select: { academicYears: true } },
      },
    });

    return NextResponse.json({ institutions });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getCurrentAuth();
    const body = createInstitutionSchema.parse(await req.json());

    const client = await db.client.findUnique({
      where: { id: body.clientId },
    });
    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.INSTITUTION_MANAGE,
      {
        scopeType: ScopeType.CLIENT,
        manufacturerId: client.manufacturerId,
        clientId: client.id,
      },
      { entityType: "institution", action: "institution.create" }
    );

    const institution = await db.institution.create({
      data: {
        manufacturerId: client.manufacturerId,
        clientId: client.id,
        name: body.name,
        code: body.code.toUpperCase(),
      },
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "institution",
      entityId: institution.id,
      action: "institution.created",
      metadata: { code: institution.code, clientId: client.id },
    });

    return NextResponse.json({ institution }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

