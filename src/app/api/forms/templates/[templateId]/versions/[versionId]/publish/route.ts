import { NextRequest, NextResponse } from "next/server";
import { ScopeType, TemplateVersionStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ templateId: string; versionId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { templateId, versionId } = await context.params;

    const version = await db.formTemplateVersion.findFirst({
      where: { id: versionId, templateId },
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
        action: "form_template.publish",
      }
    );

    if (version.status !== TemplateVersionStatus.DRAFT) {
      return NextResponse.json(
        { error: "Only DRAFT versions can be published" },
        { status: 409 }
      );
    }

    const published = await db.formTemplateVersion.update({
      where: { id: version.id },
      data: {
        status: TemplateVersionStatus.PUBLISHED,
        publishedAt: new Date(),
        publishedByUserId: auth?.userId,
      },
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.MANUFACTURER,
      scopeId: version.template.manufacturerId,
      entityType: "form_template_version",
      entityId: published.id,
      action: "form_template_version.published",
      metadata: {
        templateId: version.templateId,
        versionNumber: published.versionNumber,
      },
    });

    return NextResponse.json({ version: published });
  } catch (err) {
    return handleApiError(err);
  }
}

