import { NextRequest, NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { handleApiError } from "@/lib/http";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ institutionId: string; submissionId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { institutionId, submissionId } = await context.params;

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
        entityType: "submission",
        entityId: submissionId,
        action: "submission.view",
      }
    );

    const submission = await db.submission.findFirst({
      where: { id: submissionId, institutionId: institution.id },
      include: {
        student: {
          select: {
            id: true,
            fullName: true,
            admissionNumber: true,
            guardianPhone: true,
            guardianEmail: true,
          },
        },
        link: {
          select: { id: true, label: true, linkType: true },
        },
        templateVersion: {
          select: {
            id: true,
            versionNumber: true,
            template: { select: { name: true } },
          },
        },
        assignmentVersion: {
          select: {
            id: true,
            versionNumber: true,
            effectiveFields: true,
            assignment: { select: { name: true } },
          },
        },
        revisions: {
          orderBy: { revisionNumber: "desc" },
          include: {
            mediaAssets: {
              select: {
                id: true,
                fieldKey: true,
                mimeType: true,
                sizeBytes: true,
                originalName: true,
              },
            },
          },
        },
      },
    });

    if (!submission) {
      return NextResponse.json(
        { error: "Submission not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ submission });
  } catch (err) {
    return handleApiError(err);
  }
}

