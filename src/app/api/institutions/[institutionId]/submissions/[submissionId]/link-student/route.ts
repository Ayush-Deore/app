import { NextRequest, NextResponse } from "next/server";
import { ChangeSourceType, ScopeType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const linkStudentSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("EXISTING"),
    studentId: z.string().min(1),
  }),
  z.object({
    mode: z.literal("CREATE_NEW"),
    fullName: z.string().trim().min(2).max(150),
    admissionNumber: z.string().trim().min(1).max(60).optional().nullable(),
    guardianName: z.string().trim().max(150).optional().nullable(),
    guardianPhone: z.string().trim().max(30).optional().nullable(),
    guardianEmail: z.string().email().optional().nullable(),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ institutionId: string; submissionId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { institutionId, submissionId } = await context.params;
    const body = linkStudentSchema.parse(await req.json());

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
        entityType: "submission",
        entityId: submissionId,
        action: "submission.link_student",
      }
    );

    const submission = await db.submission.findFirst({
      where: { id: submissionId, institutionId: institution.id },
    });
    if (!submission) {
      return NextResponse.json(
        { error: "Submission not found" },
        { status: 404 }
      );
    }

    const result = await db.$transaction(async (tx) => {
      let targetStudentId: string;

      if (body.mode === "EXISTING") {
        const student = await tx.student.findFirst({
          where: { id: body.studentId, institutionId: institution.id },
        });
        if (!student) {
          throw new Error("STUDENT_NOT_FOUND");
        }
        targetStudentId = student.id;
      } else {
        const created = await tx.student.create({
          data: {
            institutionId: institution.id,
            fullName: body.fullName,
            admissionNumber: body.admissionNumber ?? null,
            guardianName: body.guardianName ?? null,
            guardianPhone: body.guardianPhone ?? null,
            guardianEmail: body.guardianEmail ?? null,
            sourceSystem: "GROUP_SUBMISSION_VERIFIED",
          },
        });
        await tx.studentFieldChange.create({
          data: {
            institutionId: institution.id,
            studentId: created.id,
            fieldName: "fullName",
            oldValue: null,
            newValue: created.fullName,
            sourceType: ChangeSourceType.SUBMISSION,
            actorUserId: auth!.userId,
          },
        });
        targetStudentId = created.id;
      }

      const updatedSub = await tx.submission.update({
        where: { id: submission.id },
        data: { studentId: targetStudentId },
        include: {
          student: {
            select: { id: true, fullName: true, admissionNumber: true },
          },
        },
      });
      return updatedSub;
    });

    await recordAuditEvent({
      actorUserId: auth!.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "submission",
      entityId: submission.id,
      action: "submission.student_linked",
      metadata: {
        mode: body.mode,
        studentId: result.studentId,
      },
    });

    return NextResponse.json({ submission: result });
  } catch (err) {
    if (err instanceof Error && err.message === "STUDENT_NOT_FOUND") {
      return NextResponse.json(
        { error: "Student not found in this institution" },
        { status: 404 }
      );
    }
    return handleApiError(err);
  }
}
