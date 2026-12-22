import { NextRequest, NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const academicMutationSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("academic_year"),
    name: z.string().min(2).max(50),
    isCurrent: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("class"),
    academicYearId: z.string().min(1),
    name: z.string().min(1).max(60),
    sortOrder: z.number().int().optional(),
  }),
  z.object({
    kind: z.literal("division"),
    classId: z.string().min(1),
    name: z.string().min(1).max(60),
  }),
  z.object({
    kind: z.literal("section"),
    divisionId: z.string().min(1),
    name: z.string().min(1).max(60),
  }),
]);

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
        entityType: "institution",
        entityId: institution.id,
        action: "academic.view",
      }
    );

    const academicYears = await db.academicYear.findMany({
      where: { institutionId: institution.id },
      orderBy: [{ isCurrent: "desc" }, { name: "desc" }],
      include: {
        classes: {
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          include: {
            divisions: {
              orderBy: { name: "asc" },
              include: {
                sections: { orderBy: { name: "asc" } },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ institution, academicYears });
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
        entityType: "institution",
        entityId: institution.id,
        action: "academic.mutate",
      }
    );

    const body = academicMutationSchema.parse(await req.json());

    if (body.kind === "academic_year") {
      const year = await db.academicYear.create({
        data: {
          institutionId: institution.id,
          name: body.name,
          isCurrent: body.isCurrent ?? false,
        },
      });
      await recordAuditEvent({
        actorUserId: auth?.userId,
        scopeType: ScopeType.INSTITUTION,
        scopeId: institution.id,
        entityType: "academic_year",
        entityId: year.id,
        action: "academic_year.created",
      });
      return NextResponse.json({ academicYear: year }, { status: 201 });
    }

    if (body.kind === "class") {
      const year = await db.academicYear.findFirst({
        where: { id: body.academicYearId, institutionId: institution.id },
      });
      if (!year) {
        return NextResponse.json(
          { error: "Academic year does not belong to this institution" },
          { status: 400 }
        );
      }
      const schoolClass = await db.schoolClass.create({
        data: {
          institutionId: institution.id,
          academicYearId: year.id,
          name: body.name,
          sortOrder: body.sortOrder ?? 0,
        },
      });
      return NextResponse.json({ schoolClass }, { status: 201 });
    }

    if (body.kind === "division") {
      const schoolClass = await db.schoolClass.findFirst({
        where: { id: body.classId, institutionId: institution.id },
      });
      if (!schoolClass) {
        return NextResponse.json(
          { error: "Class does not belong to this institution" },
          { status: 400 }
        );
      }
      const division = await db.division.create({
        data: {
          institutionId: institution.id,
          classId: schoolClass.id,
          name: body.name,
        },
      });
      return NextResponse.json({ division }, { status: 201 });
    }

    const division = await db.division.findFirst({
      where: { id: body.divisionId, institutionId: institution.id },
    });
    if (!division) {
      return NextResponse.json(
        { error: "Division does not belong to this institution" },
        { status: 400 }
      );
    }
    const section = await db.section.create({
      data: {
        institutionId: institution.id,
        divisionId: division.id,
        name: body.name,
      },
    });
    return NextResponse.json({ section }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

