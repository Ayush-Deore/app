import { NextRequest, NextResponse } from "next/server";
import {
  ScopeType,
  SubmissionLinkStatus,
  SubmissionLinkType,
} from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { generateOpaqueToken, hashToken } from "@/lib/auth/crypto";
import {
  detectColumnMapping,
  parseSpreadsheetBuffer,
} from "@/lib/imports/parser";
import {
  buildGeneratedLinksCsv,
  GeneratedLinkCsvRow,
  parseContactRowsForLinks,
} from "@/lib/submissions/bulkLinks";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const existingRosterSchema = z.object({
  assignmentVersionId: z.string().min(1),
  expiresInDays: z.number().int().min(1).max(365).default(30),
  academicYearId: z.string().optional().nullable(),
});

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
        entityType: "submission_link",
        entityId: institution.id,
        action: "submission_link.bulk_create",
      }
    );

    const contentType = req.headers.get("content-type") ?? "";
    const origin = req.nextUrl.origin;

    // Mode 2: Existing roster students -> generate unique individual links
    if (contentType.includes("application/json")) {
      const body = existingRosterSchema.parse(await req.json());
      const assignmentVersion = await db.formAssignmentVersion.findFirst({
        where: {
          id: body.assignmentVersionId,
          assignment: { institutionId: institution.id },
        },
      });
      if (!assignmentVersion) {
        return NextResponse.json(
          { error: "Form assignment version not found for this institution" },
          { status: 404 }
        );
      }

      const students = await db.student.findMany({
        where: {
          institutionId: institution.id,
          ...(body.academicYearId
            ? {
                enrollments: {
                  some: { academicYearId: body.academicYearId },
                },
              }
            : {}),
          submissionLinks: {
            none: {
              assignmentVersionId: assignmentVersion.id,
              status: SubmissionLinkStatus.ACTIVE,
              revokedAt: null,
            },
          },
        },
        orderBy: { fullName: "asc" },
        take: 1000,
      });

      const expiresAt = new Date(
        Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000
      );
      const csvRows: GeneratedLinkCsvRow[] = [];

      await db.$transaction(async (tx) => {
        for (const s of students) {
          const rawToken = generateOpaqueToken(32);
          await tx.submissionLink.create({
            data: {
              institutionId: institution.id,
              assignmentVersionId: assignmentVersion.id,
              studentId: s.id,
              linkType: SubmissionLinkType.INDIVIDUAL,
              tokenHash: hashToken(rawToken),
              label: `Roster: ${s.fullName}`,
              expiresAt,
              maxSubmissions: 1,
              createdByUserId: auth?.userId,
            },
          });
          csvRows.push({
            studentId: s.id,
            fullName: s.fullName,
            admissionNumber: s.admissionNumber,
            contactPhone: s.guardianPhone,
            contactEmail: s.guardianEmail,
            submitUrl: `${origin}/submit/${rawToken}`,
            expiresAt: expiresAt.toISOString(),
          });
        }
      });

      await recordAuditEvent({
        actorUserId: auth?.userId,
        scopeType: ScopeType.INSTITUTION,
        scopeId: institution.id,
        entityType: "submission_link",
        entityId: assignmentVersion.id,
        action: "submission_link.bulk_roster_created",
        metadata: { count: csvRows.length },
      });

      return NextResponse.json(
        {
          mode: "EXISTING_ROSTER",
          createdCount: csvRows.length,
          invalidRows: [],
          linksCsv: buildGeneratedLinksCsv(csvRows),
        },
        { status: 201 }
      );
    }

    // Mode 1: Lightweight contact CSV/XLSX -> create/match students + unique individual links
    const formData = await req.formData();
    const file = formData.get("file");
    const assignmentVersionId = String(formData.get("assignmentVersionId") ?? "");
    const expiresInDays = Math.min(
      365,
      Math.max(1, Number(formData.get("expiresInDays") ?? 30) || 30)
    );

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "A .csv or .xlsx contact file is required." },
        { status: 400 }
      );
    }

    const assignmentVersion = await db.formAssignmentVersion.findFirst({
      where: {
        id: assignmentVersionId,
        assignment: { institutionId: institution.id },
      },
    });
    if (!assignmentVersion) {
      return NextResponse.json(
        { error: "Form assignment version not found for this institution" },
        { status: 404 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = await parseSpreadsheetBuffer(buffer, file.name);
    if (parsed.rows.length === 0) {
      return NextResponse.json(
        { error: "Contact file contains no rows." },
        { status: 400 }
      );
    }

    const mapping = detectColumnMapping(parsed.headers);
    const { validRows, invalidRows } = parseContactRowsForLinks(
      parsed.rows,
      mapping
    );

    if (validRows.length === 0) {
      return NextResponse.json(
        {
          error:
            "No valid rows found. Include columns for student name and phone or email.",
          invalidRows,
        },
        { status: 400 }
      );
    }

    const expiresAt = new Date(
      Date.now() + expiresInDays * 24 * 60 * 60 * 1000
    );
    const csvRows: GeneratedLinkCsvRow[] = [];

    await db.$transaction(async (tx) => {
      for (const row of validRows) {
        let student = row.admissionNumber
          ? await tx.student.findUnique({
              where: {
                institutionId_admissionNumber: {
                  institutionId: institution.id,
                  admissionNumber: row.admissionNumber,
                },
              },
            })
          : null;

        if (!student) {
          student = await tx.student.create({
            data: {
              institutionId: institution.id,
              admissionNumber: row.admissionNumber,
              fullName: row.fullName,
              guardianPhone: row.guardianPhone,
              guardianEmail: row.guardianEmail,
              sourceSystem: "CONTACT_LIST_IMPORT",
            },
          });
        }

        const rawToken = generateOpaqueToken(32);
        await tx.submissionLink.create({
          data: {
            institutionId: institution.id,
            assignmentVersionId: assignmentVersion.id,
            studentId: student.id,
            linkType: SubmissionLinkType.INDIVIDUAL,
            tokenHash: hashToken(rawToken),
            label: `Contact: ${student.fullName}`,
            expiresAt,
            maxSubmissions: 1,
            createdByUserId: auth?.userId,
          },
        });

        csvRows.push({
          studentId: student.id,
          fullName: student.fullName,
          admissionNumber: student.admissionNumber,
          contactPhone: row.guardianPhone ?? student.guardianPhone,
          contactEmail: row.guardianEmail ?? student.guardianEmail,
          submitUrl: `${origin}/submit/${rawToken}`,
          expiresAt: expiresAt.toISOString(),
        });
      }
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "submission_link",
      entityId: assignmentVersion.id,
      action: "submission_link.bulk_contact_created",
      metadata: {
        fileName: file.name,
        createdCount: csvRows.length,
        invalidCount: invalidRows.length,
      },
    });

    return NextResponse.json(
      {
        mode: "CONTACT_CSV",
        createdCount: csvRows.length,
        invalidRows,
        linksCsv: buildGeneratedLinksCsv(csvRows),
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

