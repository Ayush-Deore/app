import { NextRequest, NextResponse } from "next/server";
import { Prisma, ScopeType, TemplateVersionStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { formFieldsArraySchema } from "@/lib/forms/schema";
import { handleApiError } from "@/lib/http";

const createVersionSchema = z.object({
  fields: formFieldsArraySchema.optional(),
});

const updateDraftSchema = z.object({
  versionId: z.string().min(1),
  fields: formFieldsArraySchema,
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ templateId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { templateId } = await context.params;
    const body = createVersionSchema.parse(await req.json().catch(() => ({})));

    const template = await db.formTemplate.findUnique({
      where: { id: templateId },
      include: {
        versions: { orderBy: { versionNumber: "desc" }, take: 1 },
      },
    });
    if (!template) {
      return NextResponse.json(
        { error: "Form template not found" },
        { status: 404 }
      );
    }

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.FORM_PUBLISH,
      {
        scopeType: ScopeType.MANUFACTURER,
        manufacturerId: template.manufacturerId,
      },
      {
        entityType: "form_template",
        entityId: template.id,
        action: "form_template.new_version",
      }
    );

    const latest = template.versions[0];
    const nextVersionNumber = (latest?.versionNumber ?? 0) + 1;
    const fields =
      body.fields ?? (latest?.fields as Prisma.InputJsonValue) ?? [];

    const version = await db.formTemplateVersion.create({
      data: {
        templateId: template.id,
        versionNumber: nextVersionNumber,
        status: TemplateVersionStatus.DRAFT,
        fields: fields as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({ version }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ templateId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { templateId } = await context.params;
    const body = updateDraftSchema.parse(await req.json());

    const version = await db.formTemplateVersion.findFirst({
      where: { id: body.versionId, templateId },
      include: { template: true },
    });
    if (!version) {
      return NextResponse.json(
        { error: "Template version not found" },
        { status: 404 }
      );
    }

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.FORM_PUBLISH,
      {
        scopeType: ScopeType.MANUFACTURER,
        manufacturerId: version.template.manufacturerId,
      },
      {
        entityType: "form_template_version",
        entityId: version.id,
        action: "form_template.update_draft",
      }
    );

    if (version.status !== TemplateVersionStatus.DRAFT) {
      return NextResponse.json(
        {
          error:
            "Published or archived template versions are immutable. Create a new version instead.",
        },
        { status: 409 }
      );
    }

    const updated = await db.formTemplateVersion.update({
      where: { id: version.id },
      data: { fields: body.fields as unknown as Prisma.InputJsonValue },
    });

    return NextResponse.json({ version: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

