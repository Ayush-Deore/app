import { NextRequest, NextResponse } from "next/server";
import { Prisma, ReconciliationStatus, ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import {
  ColumnMapping,
  detectColumnMapping,
  parseSpreadsheetBuffer,
} from "@/lib/imports/parser";
import { reconcileImportRows } from "@/lib/imports/reconcile";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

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
      CAPABILITIES.STUDENT_IMPORT,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: institution.manufacturerId,
        clientId: institution.clientId,
        institutionId: institution.id,
      },
      {
        entityType: "import_batch",
        entityId: institution.id,
        action: "import.preview",
      }
    );

    const formData = await req.formData();
    const file = formData.get("file");
    const academicYearId = String(formData.get("academicYearId") ?? "");
    const mappingRaw = formData.get("mapping");
    const saveProfileName = formData.get("saveProfileName")
      ? String(formData.get("saveProfileName")).trim()
      : null;

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "A .csv or .xlsx file is required" },
        { status: 400 }
      );
    }

    const academicYear = await db.academicYear.findFirst({
      where: { id: academicYearId, institutionId: institution.id },
    });
    if (!academicYear) {
      return NextResponse.json(
        { error: "Valid academicYearId for this institution is required" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = await parseSpreadsheetBuffer(buffer, file.name);
    if (parsed.rows.length === 0) {
      return NextResponse.json(
        { error: "Spreadsheet contains no data rows" },
        { status: 400 }
      );
    }

    let mapping: ColumnMapping = detectColumnMapping(parsed.headers);
    if (typeof mappingRaw === "string" && mappingRaw.trim() !== "") {
      mapping = JSON.parse(mappingRaw) as ColumnMapping;
    }

    let importProfileId: string | null = null;
    if (saveProfileName) {
      const profile = await db.importProfile.upsert({
        where: {
          institutionId_name: {
            institutionId: institution.id,
            name: saveProfileName,
          },
        },
        update: { columnMapping: mapping as Prisma.InputJsonValue },
        create: {
          institutionId: institution.id,
          name: saveProfileName,
          columnMapping: mapping as Prisma.InputJsonValue,
          createdByUserId: auth?.userId,
        },
      });
      importProfileId = profile.id;
    }

    const existingStudents = await db.student.findMany({
      where: { institutionId: institution.id },
      include: {
        enrollments: {
          where: { academicYearId: academicYear.id },
          take: 1,
        },
      },
    });

    const reconciled = reconcileImportRows(
      parsed.rows,
      mapping,
      existingStudents.map((s) => ({
        id: s.id,
        admissionNumber: s.admissionNumber,
        fullName: s.fullName,
        dateOfBirth: s.dateOfBirth,
        gender: s.gender,
        guardianName: s.guardianName,
        guardianPhone: s.guardianPhone,
        guardianEmail: s.guardianEmail,
        bloodGroup: s.bloodGroup,
        address: s.address,
        isVerified: s.isVerified,
        verifiedFields: s.verifiedFields,
        enrollment: s.enrollments[0]
          ? {
              className: s.enrollments[0].className,
              divisionName: s.enrollments[0].divisionName,
              sectionName: s.enrollments[0].sectionName,
              rollNumber: s.enrollments[0].rollNumber,
            }
          : null,
      }))
    );

    const additionCount = reconciled.filter(
      (r) => r.reconciliationStatus === ReconciliationStatus.VALID_NEW
    ).length;
    const unchangedCount = reconciled.filter(
      (r) => r.reconciliationStatus === ReconciliationStatus.UNCHANGED
    ).length;
    const changedCount = reconciled.filter(
      (r) => r.reconciliationStatus === ReconciliationStatus.CHANGED
    ).length;
    const conflictCount = reconciled.filter(
      (r) => r.reconciliationStatus === ReconciliationStatus.CONFLICT
    ).length;
    const invalidRows = reconciled.filter(
      (r) => r.reconciliationStatus === ReconciliationStatus.INVALID
    ).length;

    const batch = await db.importBatch.create({
      data: {
        institutionId: institution.id,
        academicYearId: academicYear.id,
        importProfileId,
        fileName: file.name,
        fileType: parsed.fileType,
        totalRows: reconciled.length,
        validRows: reconciled.length - invalidRows,
        invalidRows,
        additionCount,
        unchangedCount,
        changedCount,
        conflictCount,
        columnMapping: mapping as Prisma.InputJsonValue,
        uploadedByUserId: auth?.userId,
        rows: {
          createMany: {
            data: reconciled.map((r) => ({
              rowNumber: r.rowNumber,
              rawData: r.rawData as Prisma.InputJsonValue,
              normalizedData: r.normalizedData
                ? (r.normalizedData as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              validationErrors: r.validationErrors,
              reconciliationStatus: r.reconciliationStatus,
              matchedStudentId: r.matchedStudentId,
              diffSummary:
                r.diffSummary as unknown as Prisma.InputJsonValue,
            })),
          },
        },
      },
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "import_batch",
      entityId: batch.id,
      action: "import.previewed",
      metadata: {
        fileName: file.name,
        totalRows: batch.totalRows,
        invalidRows: batch.invalidRows,
      },
    });

    return NextResponse.json({
      batch,
      headers: parsed.headers,
      mapping,
      previewRows: reconciled.slice(0, 50),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

