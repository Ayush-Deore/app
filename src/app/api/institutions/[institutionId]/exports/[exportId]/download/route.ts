import { NextRequest, NextResponse } from "next/server";
import { ExportJobStatus, ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { privateStorage } from "@/lib/storage/privateStorage";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ institutionId: string; exportId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { institutionId, exportId } = await context.params;
    const fileType = req.nextUrl.searchParams.get("file") ?? "workbook";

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
        entityId: exportId,
        action: `export.download_${fileType}`,
      }
    );

    const job = await db.exportJob.findFirst({
      where: { id: exportId, institutionId: institution.id },
    });
    if (!job || job.status !== ExportJobStatus.COMPLETED) {
      return NextResponse.json(
        { error: "Completed export not found" },
        { status: 404 }
      );
    }

    let storageKey: string | null = null;
    let contentType = "application/octet-stream";
    let fileName = `export-${job.id}`;

    if (fileType === "workbook") {
      storageKey = job.workbookKey;
      contentType =
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      fileName = `production-${job.id}.xlsx`;
    } else if (fileType === "photos") {
      storageKey = job.photoZipKey;
      contentType = "application/zip";
      fileName = `photos-${job.id}.zip`;
    } else if (fileType === "manifest") {
      storageKey = job.manifestKey;
      contentType = "text/csv; charset=utf-8";
      fileName = `manifest-${job.id}.csv`;
    } else {
      return NextResponse.json(
        { error: "Invalid file query parameter. Use workbook, photos, or manifest." },
        { status: 400 }
      );
    }

    if (!storageKey) {
      return NextResponse.json(
        { error: "Requested export artifact is unavailable" },
        { status: 404 }
      );
    }

    const bytes = await privateStorage.getObject(storageKey);

    await recordAuditEvent({
      actorUserId: auth!.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "export_job",
      entityId: job.id,
      action: "export.downloaded",
      metadata: { fileType },
    });

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
