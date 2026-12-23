import { NextRequest, NextResponse } from "next/server";
import {
  ProductionBatchStatus,
  ScopeType,
  SubmissionStatus,
} from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import {
  BatchEligibilityError,
  validateBatchEligibility,
} from "@/lib/exports/packager";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const createBatchSchema = z.object({
  name: z.string().trim().min(2).max(120),
  academicYearId: z.string().min(1),
  submissionIds: z.array(z.string().min(1)).min(1),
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
      CAPABILITIES.STUDENT_VIEW,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: institution.manufacturerId,
        clientId: institution.clientId,
        institutionId: institution.id,
      },
      {
        entityType: "production_batch",
        entityId: institution.id,
        action: "batch.list",
      }
    );

    const [batches, eligibleSubmissions, exportJobs] = await Promise.all([
      db.productionBatch.findMany({
        where: { institutionId: institution.id },
        orderBy: { createdAt: "desc" },
        include: {
          academicYear: { select: { id: true, name: true } },
          _count: { select: { items: true, exportJobs: true } },
        },
      }),
      db.submission.findMany({
        where: {
          institutionId: institution.id,
          status: SubmissionStatus.MANUFACTURER_APPROVED,
          batchItem: null,
        },
        orderBy: { updatedAt: "desc" },
        include: {
          student: {
            select: { id: true, fullName: true, admissionNumber: true },
          },
          revisions: {
            orderBy: { revisionNumber: "desc" },
            take: 1,
            select: { id: true, revisionNumber: true, answers: true },
          },
        },
      }),
      db.exportJob.findMany({
        where: { institutionId: institution.id },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          batch: { select: { id: true, name: true } },
        },
      }),
    ]);

    return NextResponse.json({ batches, eligibleSubmissions, exportJobs });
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
    const body = createBatchSchema.parse(await req.json());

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
      CAPABILITIES.EXPORT_CREATE,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: institution.manufacturerId,
        clientId: institution.clientId,
        institutionId: institution.id,
      },
      {
        entityType: "production_batch",
        entityId: institution.id,
        action: "batch.create",
      }
    );

    const academicYear = await db.academicYear.findFirst({
      where: { id: body.academicYearId, institutionId: institution.id },
    });
    if (!academicYear) {
      return NextResponse.json(
        { error: "Academic year not found for this institution" },
        { status: 400 }
      );
    }

    const uniqueIds = Array.from(new Set(body.submissionIds));
    const submissions = await db.submission.findMany({
      where: {
        id: { in: uniqueIds },
        institutionId: institution.id,
      },
      include: {
        batchItem: { select: { id: true } },
        revisions: { orderBy: { revisionNumber: "desc" }, take: 1 },
      },
    });

    if (submissions.length !== uniqueIds.length) {
      return NextResponse.json(
        { error: "One or more submissions were not found in this institution." },
        { status: 404 }
      );
    }

    try {
      validateBatchEligibility(
        submissions.map((s) => ({
          id: s.id,
          status: s.status,
          alreadyBatched: Boolean(s.batchItem),
        }))
      );
    } catch (err) {
      if (err instanceof BatchEligibilityError) {
        return NextResponse.json({ error: err.message }, { status: 409 });
      }
      throw err;
    }

    const batch = await db.$transaction(async (tx) => {
      const created = await tx.productionBatch.create({
        data: {
          institutionId: institution.id,
          academicYearId: academicYear.id,
          name: body.name,
          status: ProductionBatchStatus.LOCKED,
          createdByUserId: auth!.userId,
          items: {
            createMany: {
              data: submissions.map((s) => ({
                submissionId: s.id,
                approvedRevisionId: s.revisions[0]!.id,
                studentId: s.studentId,
              })),
            },
          },
        },
        include: { _count: { select: { items: true } } },
      });

      await tx.submission.updateMany({
        where: { id: { in: uniqueIds } },
        data: { status: SubmissionStatus.PRODUCTION_LOCKED },
      });

      return created;
    });

    await recordAuditEvent({
      actorUserId: auth!.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "production_batch",
      entityId: batch.id,
      action: "batch.created",
      metadata: {
        name: batch.name,
        itemCount: uniqueIds.length,
        academicYearId: academicYear.id,
      },
    });

    return NextResponse.json({ batch }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
