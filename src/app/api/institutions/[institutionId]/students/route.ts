import { NextRequest, NextResponse } from "next/server";
import { ChangeSourceType, ScopeType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const createStudentSchema = z.object({
  admissionNumber: z.string().trim().min(1).max(60).optional().nullable(),
  fullName: z.string().trim().min(2).max(150),
  dateOfBirth: z.string().optional().nullable(),
  gender: z.string().trim().max(30).optional().nullable(),
  guardianName: z.string().trim().max(150).optional().nullable(),
  guardianPhone: z.string().trim().max(30).optional().nullable(),
  guardianEmail: z.string().email().optional().nullable(),
  bloodGroup: z.string().trim().max(10).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  academicYearId: z.string().optional().nullable(),
  className: z.string().trim().max(60).optional().nullable(),
  divisionName: z.string().trim().max(60).optional().nullable(),
  sectionName: z.string().trim().max(60).optional().nullable(),
  rollNumber: z.string().trim().max(30).optional().nullable(),
});

export async function GET(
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
      CAPABILITIES.STUDENT_VIEW,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: institution.manufacturerId,
        clientId: institution.clientId,
        institutionId: institution.id,
      },
      {
        entityType: "student",
        entityId: institution.id,
        action: "student.list",
      }
    );

    const search = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    const academicYearId = req.nextUrl.searchParams.get("academicYearId");

    const students = await db.student.findMany({
      where: {
        institutionId: institution.id,
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: "insensitive" } },
                { admissionNumber: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        enrollments: {
          where: academicYearId ? { academicYearId } : undefined,
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    return NextResponse.json({ students });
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
      CAPABILITIES.STUDENT_EDIT,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: institution.manufacturerId,
        clientId: institution.clientId,
        institutionId: institution.id,
      },
      {
        entityType: "student",
        entityId: institution.id,
        action: "student.create",
      }
    );

    const body = createStudentSchema.parse(await req.json());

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

    const student = await db.$transaction(async (tx) => {
      const created = await tx.student.create({
        data: {
          institutionId: institution.id,
          admissionNumber: body.admissionNumber ?? null,
          fullName: body.fullName,
          dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null,
          gender: body.gender ?? null,
          guardianName: body.guardianName ?? null,
          guardianPhone: body.guardianPhone ?? null,
          guardianEmail: body.guardianEmail ?? null,
          bloodGroup: body.bloodGroup ?? null,
          address: body.address ?? null,
          sourceSystem: "MANUAL",
        },
      });

      if (body.academicYearId) {
        await tx.enrollment.create({
          data: {
            institutionId: institution.id,
            studentId: created.id,
            academicYearId: body.academicYearId,
            className: body.className ?? null,
            divisionName: body.divisionName ?? null,
            sectionName: body.sectionName ?? null,
            rollNumber: body.rollNumber ?? null,
          },
        });
      }

      await tx.studentFieldChange.create({
        data: {
          institutionId: institution.id,
          studentId: created.id,
          fieldName: "fullName",
          oldValue: null,
          newValue: created.fullName,
          sourceType: ChangeSourceType.MANUAL,
          actorUserId: auth?.userId,
        },
      });

      return created;
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "student",
      entityId: student.id,
      action: "student.created",
    });

    return NextResponse.json({ student }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

