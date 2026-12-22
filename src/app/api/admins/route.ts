import { NextRequest, NextResponse } from "next/server";
import { RoleKey, ScopeType, UserStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import {
  AuthorizationError,
  requireAuthorizedScope,
} from "@/lib/auth/authorize";
import { generateOpaqueToken, hashToken } from "@/lib/auth/crypto";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const inviteAdminSchema = z.object({
  email: z.string().email().transform((v) => v.trim().toLowerCase()),
  name: z.string().min(2).max(120),
  role: z.nativeEnum(RoleKey),
  scopeType: z.nativeEnum(ScopeType),
  manufacturerId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
  institutionId: z.string().optional().nullable(),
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
    const instIds = auth.memberships
      .filter((m) => m.scopeType === ScopeType.INSTITUTION && m.institutionId)
      .map((m) => m.institutionId as string);

    const users = await db.user.findMany({
      where: hasGlobal
        ? undefined
        : {
            memberships: {
              some: {
                OR: [
                  ...(mfgIds.length
                    ? [{ manufacturerId: { in: mfgIds } }]
                    : []),
                  ...(clientIds.length ? [{ clientId: { in: clientIds } }] : []),
                  ...(instIds.length
                    ? [{ institutionId: { in: instIds } }]
                    : []),
                ],
              },
            },
          },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        name: true,
        status: true,
        mfaEnabled: true,
        invitedAt: true,
        activatedAt: true,
        suspendedAt: true,
        memberships: {
          include: {
            client: { select: { id: true, name: true } },
            institution: { select: { id: true, name: true } },
          },
        },
      },
    });

    return NextResponse.json({ admins: users });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getCurrentAuth();
    const body = inviteAdminSchema.parse(await req.json());

    let manufacturerId = body.manufacturerId ?? null;
    let clientId = body.clientId ?? null;
    const institutionId = body.institutionId ?? null;

    if (body.scopeType === ScopeType.INSTITUTION) {
      if (!institutionId) {
        return NextResponse.json(
          { error: "institutionId is required for INSTITUTION scope" },
          { status: 400 }
        );
      }
      const inst = await db.institution.findUnique({
        where: { id: institutionId },
      });
      if (!inst) {
        return NextResponse.json(
          { error: "Institution not found" },
          { status: 404 }
        );
      }
      manufacturerId = inst.manufacturerId;
      clientId = inst.clientId;
    } else if (body.scopeType === ScopeType.CLIENT) {
      if (!clientId) {
        return NextResponse.json(
          { error: "clientId is required for CLIENT scope" },
          { status: 400 }
        );
      }
      const client = await db.client.findUnique({ where: { id: clientId } });
      if (!client) {
        return NextResponse.json(
          { error: "Client not found" },
          { status: 404 }
        );
      }
      manufacturerId = client.manufacturerId;
    }

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.ADMIN_MANAGE,
      {
        scopeType: body.scopeType,
        manufacturerId,
        clientId,
        institutionId,
      },
      { entityType: "admin_membership", action: "admin.invite" }
    );

    const existing = await db.user.findUnique({ where: { email: body.email } });
    if (existing) {
      return NextResponse.json(
        { error: "User with this email already exists" },
        { status: 409 }
      );
    }

    const activationToken = generateOpaqueToken(32);
    const tokenHash = hashToken(activationToken);
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

    const user = await db.user.create({
      data: {
        email: body.email,
        name: body.name,
        status: UserStatus.INVITED,
        memberships: {
          create: {
            role: body.role,
            scopeType: body.scopeType,
            manufacturerId,
            clientId,
            institutionId,
            capabilities: [],
          },
        },
        invitationTokens: {
          create: {
            tokenHash,
            purpose: "ACTIVATION",
            expiresAt,
          },
        },
      },
      include: { memberships: true },
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: body.scopeType,
      scopeId: institutionId ?? clientId ?? manufacturerId,
      entityType: "user",
      entityId: user.id,
      action: "admin.invited",
      metadata: { role: body.role, scopeType: body.scopeType },
    });

    return NextResponse.json(
      {
        admin: {
          id: user.id,
          email: user.email,
          name: user.name,
          status: user.status,
          memberships: user.memberships,
        },
        activationToken:
          process.env.NODE_ENV !== "production" ? activationToken : undefined,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

