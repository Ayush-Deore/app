import { NextRequest, NextResponse } from "next/server";
import { ScopeType, SubmissionStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES, hasCapability } from "@/lib/auth/capabilities";
import { AuthorizationError } from "@/lib/auth/authorize";
import { handleApiError } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) throw new AuthorizationError("Authentication required", 401);

    const eligibleMemberships = auth.memberships.filter((m) =>
      hasCapability(
        m.role,
        m.capabilities,
        CAPABILITIES.SUBMISSION_APPROVE_MANUFACTURER
      )
    );
    if (eligibleMemberships.length === 0) {
      throw new AuthorizationError(
        "Missing submission.approve_manufacturer capability",
        403
      );
    }

    const hasGlobal = eligibleMemberships.some(
      (m) => m.scopeType === ScopeType.GLOBAL
    );
    const mfgIds = eligibleMemberships
      .map((m) => m.manufacturerId)
      .filter((id): id is string => Boolean(id));

    const institutionIdFilter = req.nextUrl.searchParams.get("institutionId");
    const statusParam = req.nextUrl.searchParams.get("status");
    const allowedStatuses: SubmissionStatus[] = [
      SubmissionStatus.MANUFACTURER_REVIEW,
      SubmissionStatus.MANUFACTURER_APPROVED,
      SubmissionStatus.PRODUCTION_LOCKED,
      SubmissionStatus.SCHOOL_REVIEW,
      SubmissionStatus.REJECTED,
    ];
    const statusFilter =
      statusParam && allowedStatuses.includes(statusParam as SubmissionStatus)
        ? (statusParam as SubmissionStatus)
        : SubmissionStatus.MANUFACTURER_REVIEW;

    const submissions = await db.submission.findMany({
      where: {
        status: statusFilter,
        ...(institutionIdFilter ? { institutionId: institutionIdFilter } : {}),
        ...(hasGlobal
          ? {}
          : {
              institution: { manufacturerId: { in: mfgIds } },
            }),
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: {
        institution: {
          select: {
            id: true,
            name: true,
            code: true,
            client: { select: { id: true, name: true } },
          },
        },
        student: {
          select: { id: true, fullName: true, admissionNumber: true },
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
          take: 1,
          include: {
            mediaAssets: {
              select: {
                id: true,
                fieldKey: true,
                mimeType: true,
                sizeBytes: true,
              },
            },
          },
        },
        approvalEvents: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });

    return NextResponse.json({ submissions });
  } catch (err) {
    return handleApiError(err);
  }
}
