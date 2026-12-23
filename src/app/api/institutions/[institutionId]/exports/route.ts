import { NextRequest, NextResponse } from "next/server";
import {
  ExportJobStatus,
  Prisma,
  ProductionBatchStatus,
  ScopeType,
} from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import type { FormFieldDefinition } from "@/lib/forms/schema";
import {
  buildExportColumns,
  ExportPhotoEntry,
  ExportRecordInput,
  packageProductionExport,
} from "@/lib/exports/packager";
import { privateStorage } from "@/lib/storage/privateStorage";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const createExportSchema = z.object({
  batchId: z.string().min(1),
  columnOrder: z.array(z.string().min(1)).optional(),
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
        entityType: "export_job",
        entityId: institution.id,
        action: "export.list",
      }
    );

    const jobs = await db.exportJob.findMany({
      where: { institutionId: institution.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { batch: { select: { id: true, name: true } } },
    });

    return NextResponse.json({ exportJobs: jobs });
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
    const body = createExportSchema.parse(await req.json());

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
        entityType: "export_job",
        entityId: body.batchId,
        action: "export.create",
      }
    );

    const batch = await db.productionBatch.findFirst({
      where: { id: body.batchId, institutionId: institution.id },
      include: {
        items: {
          include: {
            student: {
              include: {
                enrollments: {
                  take: 1,
                  orderBy: { createdAt: "desc" },
                },
              },
            },
            submission: {
              include: {
                assignmentVersion: { select: { effectiveFields: true } },
                revisions: {
                  include: { mediaAssets: true },
                },
              },
            },
          },
        },
      },
    });

    if (!batch) {
      return NextResponse.json(
        { error: "Production batch not found" },
        { status: 404 }
      );
    }

    const job = await db.exportJob.create({
      data: {
        institutionId: institution.id,
        batchId: batch.id,
        requestedByUserId: auth!.userId,
        status: ExportJobStatus.RUNNING,
        columnOrder: body.columnOrder
          ? (body.columnOrder as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        filters: { batchId: batch.id } as Prisma.InputJsonValue,
      },
    });

    try {
      const mergedFields: FormFieldDefinition[] = [];
      const seenKeys = new Set<string>();
      for (const item of batch.items) {
        const fields = item.submission.assignmentVersion
          .effectiveFields as unknown as FormFieldDefinition[];
        for (const f of fields) {
          if (!seenKeys.has(f.key)) {
            seenKeys.add(f.key);
            mergedFields.push(f);
          }
        }
      }

      const columns = buildExportColumns(mergedFields, body.columnOrder);
      const records: ExportRecordInput[] = [];

      for (const item of batch.items) {
        const approvedRev =
          item.submission.revisions.find(
            (r) => r.id === item.approvedRevisionId
          ) ?? item.submission.revisions[0];
        if (!approvedRev) continue;

        const photos: ExportPhotoEntry[] = [];
        for (const asset of approvedRev.mediaAssets) {
          const bytes = await privateStorage.getObject(asset.storageKey);
          photos.push({
            fieldKey: asset.fieldKey,
            mimeType: asset.mimeType,
            bytes,
          });
        }

        const enrollment = item.student?.enrollments[0] ?? null;
        records.push({
          submissionId: item.submission.id,
          revisionNumber: approvedRev.revisionNumber,
          status: item.submission.status,
          studentId: item.student?.id ?? item.studentId ?? null,
          admissionNumber: item.student?.admissionNumber ?? null,
          fullName: item.student?.fullName ?? null,
          className: enrollment?.className ?? null,
          divisionName: enrollment?.divisionName ?? null,
          answers: approvedRev.answers as Record<string, unknown>,
          photos,
        });
      }

      const packaged = await packageProductionExport({
        batchName: batch.name,
        columns,
        records,
      });

      const basePrefix = `exports/${institution.id}/${job.id}`;
      const workbookKey = `${basePrefix}/production.xlsx`;
      const photoZipKey = `${basePrefix}/photos.zip`;
      const manifestKey = `${basePrefix}/manifest.csv`;

      await Promise.all([
        privateStorage.putObject(workbookKey, packaged.workbookBuffer),
        privateStorage.putObject(photoZipKey, packaged.photoZipBuffer),
        privateStorage.putObject(
          manifestKey,
          Buffer.from(packaged.manifestCsv, "utf-8")
        ),
      ]);

      const completed = await db.$transaction(async (tx) => {
        const updatedJob = await tx.exportJob.update({
          where: { id: job.id },
          data: {
            status: ExportJobStatus.COMPLETED,
            rowCount: packaged.rowCount,
            photoCount: packaged.photoCount,
            workbookKey,
            photoZipKey,
            manifestKey,
            completedAt: new Date(),
          },
        });
        await tx.productionBatch.update({
          where: { id: batch.id },
          data: { status: ProductionBatchStatus.EXPORTED },
        });
        return updatedJob;
      });

      await recordAuditEvent({
        actorUserId: auth!.userId,
        scopeType: ScopeType.INSTITUTION,
        scopeId: institution.id,
        entityType: "export_job",
        entityId: completed.id,
        action: "export.completed",
        metadata: {
          batchId: batch.id,
          rowCount: packaged.rowCount,
          photoCount: packaged.photoCount,
        },
      });

      return NextResponse.json({ exportJob: completed }, { status: 201 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Export failed";
      await db.exportJob.update({
        where: { id: job.id },
        data: { status: ExportJobStatus.FAILED, errorMessage: msg },
      });
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
