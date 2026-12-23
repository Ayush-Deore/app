import { NextRequest, NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { handleApiError } from "@/lib/http";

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
        entityType: "submission",
        entityId: institution.id,
        action: "submission.list",
      }
    );

    const statusFilter = req.nextUrl.searchParams.get("status");

    const submissions = await db.submission.findMany({
      where: {
        institutionId: institution.id,
        ...(statusFilter
          ? {
              status: statusFilter as
                | "SUBMITTED"
                | "SCHOOL_REVIEW"
                | "CORRECTION_REQUESTED"
                | "SCHOOL_APPROVED"
                | "MANUFACTURER_REVIEW"
                | "MANUFACTURER_APPROVED"
                | "REJECTED"
                | "PRODUCTION_LOCKED",
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        student: {
          select: { id: true, fullName: true, admissionNumber: true },
        },
        link: {
          select: { id: true, label: true, linkType: true },
        },
        templateVersion: {
          select: {
            versionNumber: true,
            template: { select: { name: true } },
          },
        },
        assignmentVersion: {
          select: {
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
        approvalEvents: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
    });

    return NextResponse.json({ submissions });
  } catch (err) {
    return handleApiError(err);
  }
}

