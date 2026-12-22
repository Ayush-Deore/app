import { NextRequest, NextResponse } from "next/server";
import {
  ChangeSourceType,
  ImportBatchStatus,
  ReconciliationStatus,
  ScopeType,
} from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { NormalizedStudentRow } from "@/lib/imports/reconcile";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const commitSchema = z.object({
  resolutionPolicy: z
    .enum(["SKIP_VERIFIED", "OVERWRITE_CONFLICTS"])
    .default("SKIP_VERIFIED"),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ institutionId: string; batchId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { institutionId, batchId } = await context.params;
    const body = commitSchema.parse(await req.json().catch(() => ({})));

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
      CAPABILITIES.STUDENT_IMPORT,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: institution.manufacturerId,
        clientId: institution.clientId,
        institutionId: institution.id,
      },
      {
        entityType: "import_batch",
        entityId: batchId,
        action: "import.commit",
      }
    );

    const batch = await db.importBatch.findFirst({
      where: { id: batchId, institutionId: institution.id },
      include: { rows: { orderBy: { rowNumber: "asc" } } },
    });
    if (!batch) {
      return NextResponse.json(
        { error: "Import batch not found" },
        { status: 404 }
      );
    }
    if (batch.status === ImportBatchStatus.COMMITTED) {
      return NextResponse.json(
        { error: "Import batch is already committed" },
        { status: 409 }
      );
    }

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    await db.$transaction(async (tx) => {
      for (const row of batch.rows) {
        if (
          row.reconciliationStatus === ReconciliationStatus.INVALID ||
          row.reconciliationStatus === ReconciliationStatus.UNCHANGED ||
          !row.normalizedData
        ) {
          skippedCount++;
          continue;
        }

        if (
          row.reconciliationStatus === ReconciliationStatus.CONFLICT &&
          body.resolutionPolicy === "SKIP_VERIFIED"
        ) {
          await tx.importRow.update({
            where: { id: row.id },
            data: { appliedAction: "SKIPPED_VERIFIED_CONFLICT" },
          });
          skippedCount++;
          continue;
        }

        const data = row.normalizedData as unknown as NormalizedStudentRow;

        if (row.reconciliationStatus === ReconciliationStatus.VALID_NEW) {
          const student = await tx.student.create({
            data: {
              institutionId: institution.id,
              admissionNumber: data.admissionNumber,
              fullName: data.fullName,
              dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
              gender: data.gender,
              guardianName: data.guardianName,
              guardianPhone: data.guardianPhone,
              guardianEmail: data.guardianEmail,
              bloodGroup: data.bloodGroup,
              address: data.address,
              sourceSystem: `IMPORT_${batch.fileType}`,
            },
          });

          await tx.enrollment.create({
            data: {
              institutionId: institution.id,
              studentId: student.id,
              academicYearId: batch.academicYearId,
              className: data.className,
              divisionName: data.divisionName,
              sectionName: data.sectionName,
              rollNumber: data.rollNumber,
            },
          });

          await tx.studentFieldChange.create({
            data: {
              institutionId: institution.id,
              studentId: student.id,
              fieldName: "fullName",
              oldValue: null,
              newValue: data.fullName,
              sourceType: ChangeSourceType.IMPORT,
              importBatchId: batch.id,
              actorUserId: auth?.userId,
            },
          });

          await tx.importRow.update({
            where: { id: row.id },
            data: {
              matchedStudentId: student.id,
              appliedAction: "CREATED",
            },
          });
          createdCount++;
          continue;
        }

        if (row.matchedStudentId) {
          await tx.student.update({
            where: { id: row.matchedStudentId },
            data: {
              fullName: data.fullName,
              ...(data.dateOfBirth
                ? { dateOfBirth: new Date(data.dateOfBirth) }
                : {}),
              ...(data.gender ? { gender: data.gender } : {}),
              ...(data.guardianName ? { guardianName: data.guardianName } : {}),
              ...(data.guardianPhone
                ? { guardianPhone: data.guardianPhone }
                : {}),
              ...(data.guardianEmail
                ? { guardianEmail: data.guardianEmail }
                : {}),
              ...(data.bloodGroup ? { bloodGroup: data.bloodGroup } : {}),
              ...(data.address ? { address: data.address } : {}),
            },
          });

          await tx.enrollment.upsert({
            where: {
              studentId_academicYearId: {
                studentId: row.matchedStudentId,
                academicYearId: batch.academicYearId,
              },
            },
            update: {
              ...(data.className ? { className: data.className } : {}),
              ...(data.divisionName ? { divisionName: data.divisionName } : {}),
              ...(data.sectionName ? { sectionName: data.sectionName } : {}),
              ...(data.rollNumber ? { rollNumber: data.rollNumber } : {}),
            },
            create: {
              institutionId: institution.id,
              studentId: row.matchedStudentId,
              academicYearId: batch.academicYearId,
              className: data.className,
              divisionName: data.divisionName,
              sectionName: data.sectionName,
              rollNumber: data.rollNumber,
            },
          });

          await tx.studentFieldChange.create({
            data: {
              institutionId: institution.id,
              studentId: row.matchedStudentId,
              fieldName: "reconciliation_update",
              oldValue: null,
              newValue: JSON.stringify(row.diffSummary ?? []),
              sourceType: ChangeSourceType.IMPORT,
              importBatchId: batch.id,
              actorUserId: auth?.userId,
            },
          });

          await tx.importRow.update({
            where: { id: row.id },
            data: { appliedAction: "UPDATED" },
          });
          updatedCount++;
        }
      }

      await tx.importBatch.update({
        where: { id: batch.id },
        data: {
          status: ImportBatchStatus.COMMITTED,
          resolutionPolicy: body.resolutionPolicy,
          committedAt: new Date(),
        },
      });
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "import_batch",
      entityId: batch.id,
      action: "import.committed",
      metadata: {
        createdCount,
        updatedCount,
        skippedCount,
        resolutionPolicy: body.resolutionPolicy,
      },
    });

    return NextResponse.json({
      ok: true,
      batchId: batch.id,
      createdCount,
      updatedCount,
      skippedCount,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

