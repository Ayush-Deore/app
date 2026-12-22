import { NextRequest, NextResponse } from "next/server";
import { Prisma, ScopeType, TemplateVersionStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import {
  AuthorizationError,
  requireAuthorizedScope,
} from "@/lib/auth/authorize";
import { formFieldsArraySchema } from "@/lib/forms/schema";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const createTemplateSchema = z.object({
  manufacturerId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().nullable(),
  fields: formFieldsArraySchema,
});

export async function GET(req: NextRequest) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) throw new AuthorizationError("Authentication required", 401);

    const publishedOnly =
      req.nextUrl.searchParams.get("publishedOnly") === "true";

    const hasGlobal = auth.memberships.some(
      (m) => m.scopeType === ScopeType.GLOBAL && m.isActive
    );
    const mfgIds = auth.memberships
      .map((m) => m.manufacturerId)
      .filter((id): id is string => Boolean(id));

    const templates = await db.formTemplate.findMany({
      where: hasGlobal ? undefined : { manufacturerId: { in: mfgIds } },
      orderBy: { createdAt: "desc" },
      include: {
        manufacturer: { select: { id: true, name: true, code: true } },
        versions: {
          where: publishedOnly
            ? { status: TemplateVersionStatus.PUBLISHED }
            : undefined,
          orderBy: { versionNumber: "desc" },
        },
      },
    });

    return NextResponse.json({ templates });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getCurrentAuth();
    const body = createTemplateSchema.parse(await req.json());

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.FORM_PUBLISH,
      {
        scopeType: ScopeType.MANUFACTURER,
        manufacturerId: body.manufacturerId,
      },
      { entityType: "form_template", action: "form_template.create" }
    );

    const template = await db.formTemplate.create({
      data: {
        manufacturerId: body.manufacturerId,
        name: body.name,
        description: body.description ?? null,
        versions: {
          create: {
            versionNumber: 1,
            status: TemplateVersionStatus.DRAFT,
            fields: body.fields as unknown as Prisma.InputJsonValue,
          },
        },
      },
      include: { versions: true },
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.MANUFACTURER,
      scopeId: body.manufacturerId,
      entityType: "form_template",
      entityId: template.id,
      action: "form_template.created",
      metadata: { name: template.name },
    });

    return NextResponse.json({ template }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

