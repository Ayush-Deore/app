import { NextRequest, NextResponse } from "next/server";
import { Prisma, ScopeType, TemplateVersionStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import {
  applyClientOverrides,
  clientFieldOverrideSchema,
  FormFieldDefinition,
  FormLockViolationError,
} from "@/lib/forms/schema";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const assignFormSchema = z.object({
  assignmentId: z.string().optional().nullable(),
  name: z.string().trim().min(2).max(120),
  templateVersionId: z.string().min(1),
  academicYearId: z.string().optional().nullable(),
  className: z.string().trim().max(60).optional().nullable(),
  divisionName: z.string().trim().max(60).optional().nullable(),
  overrides: z.array(clientFieldOverrideSchema).default([]),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ institutionId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { institutionId } = await context.params;

    const institution = await db.institution.findUnique({
      where: { id: institutionId },
    });
    if (!institution) {
      return NextResponse.json(
        { error: "Institution not found" },
        { status: 404 }
      );
    }

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.INSTITUTION_VIEW,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: institution.manufacturerId,
        clientId: institution.clientId,
        institutionId: institution.id,
      },
      {
        entityType: "form_assignment",
        entityId: institution.id,
        action: "form_assignment.list",
      }
    );

    const assignments = await db.formAssignment.findMany({
      where: { institutionId: institution.id },
      orderBy: { createdAt: "desc" },
      include: {
        academicYear: { select: { id: true, name: true } },
        versions: {
          orderBy: { versionNumber: "desc" },
          include: {
            templateVersion: {
              include: {
                template: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ assignments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ institutionId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { institutionId } = await context.params;

    const institution = await db.institution.findUnique({
      where: { id: institutionId },
    });
    if (!institution) {
      return NextResponse.json(
        { error: "Institution not found" },
        { status: 404 }
      );
    }

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.ACADEMIC_MANAGE,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: institution.manufacturerId,
        clientId: institution.clientId,
        institutionId: institution.id,
      },
      {
        entityType: "form_assignment",
        entityId: institution.id,
        action: "form_assignment.create",
      }
    );

    const body = assignFormSchema.parse(await req.json());

    if (body.academicYearId) {
      const year = await db.academicYear.findFirst({
        where: { id: body.academicYearId, institutionId: institution.id },
      });
      if (!year) {
        return NextResponse.json(
          { error: "Academic year does not belong to this institution" },
          { status: 400 }
        );
      }
    }

    const templateVersion = await db.formTemplateVersion.findUnique({
      where: { id: body.templateVersionId },
      include: { template: true },
    });
    if (
      !templateVersion ||
      templateVersion.template.manufacturerId !== institution.manufacturerId
    ) {
      return NextResponse.json(
        { error: "Template version not found for this manufacturer" },
        { status: 404 }
      );
    }
    if (templateVersion.status !== TemplateVersionStatus.PUBLISHED) {
      return NextResponse.json(
        { error: "Only PUBLISHED template versions can be assigned" },
        { status: 400 }
      );
    }

    let effectiveFields: FormFieldDefinition[];
    try {
      effectiveFields = applyClientOverrides(
        templateVersion.fields as unknown as FormFieldDefinition[],
        body.overrides
      );
    } catch (err) {
      if (err instanceof FormLockViolationError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    const assignment = await db.$transaction(async (tx) => {
      if (body.assignmentId) {
        const existing = await tx.formAssignment.findFirst({
          where: { id: body.assignmentId, institutionId: institution.id },
          include: {
            versions: { orderBy: { versionNumber: "desc" }, take: 1 },
          },
        });
        if (!existing) {
          throw new Error("Assignment not found");
        }
        const nextNum = (existing.versions[0]?.versionNumber ?? 0) + 1;
        await tx.formAssignmentVersion.updateMany({
          where: { assignmentId: existing.id, isActive: true },
          data: { isActive: false },
        });
        await tx.formAssignmentVersion.create({
          data: {
            assignmentId: existing.id,
            templateVersionId: templateVersion.id,
            versionNumber: nextNum,
            clientOverrides: body.overrides as unknown as Prisma.InputJsonValue,
            effectiveFields: effectiveFields as unknown as Prisma.InputJsonValue,
            createdByUserId: auth?.userId,
          },
        });
        return tx.formAssignment.findUnique({
          where: { id: existing.id },
          include: { versions: { orderBy: { versionNumber: "desc" } } },
        });
      }

      return tx.formAssignment.create({
        data: {
          institutionId: institution.id,
          academicYearId: body.academicYearId ?? null,
          className: body.className ?? null,
          divisionName: body.divisionName ?? null,
          name: body.name,
          versions: {
            create: {
              templateVersionId: templateVersion.id,
              versionNumber: 1,
              clientOverrides: body.overrides as unknown as Prisma.InputJsonValue,
              effectiveFields:
                effectiveFields as unknown as Prisma.InputJsonValue,
              createdByUserId: auth?.userId,
            },
          },
        },
        include: { versions: true },
      });
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "form_assignment",
      entityId: assignment?.id ?? null,
      action: "form_assignment.configured",
      metadata: {
        templateVersionId: templateVersion.id,
        templateVersionNumber: templateVersion.versionNumber,
      },
    });

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

