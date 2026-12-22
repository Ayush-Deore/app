import { NextRequest, NextResponse } from "next/server";
import { ReconciliationStatus, ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { buildImportErrorsCsv } from "@/lib/imports/reconcile";
import { handleApiError } from "@/lib/http";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ institutionId: string; batchId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { institutionId, batchId } = await context.params;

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
        entityType: "import_batch",
        entityId: batchId,
        action: "import.download_errors",
      }
    );

    const invalidRows = await db.importRow.findMany({
      where: {
        batchId,
        batch: { institutionId: institution.id },
        reconciliationStatus: ReconciliationStatus.INVALID,
      },
      orderBy: { rowNumber: "asc" },
    });

    const csv = buildImportErrorsCsv(
      invalidRows.map((r) => ({
        rowNumber: r.rowNumber,
        validationErrors: r.validationErrors,
        rawData: (r.rawData as Record<string, string>) ?? {},
      }))
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="import-errors-${batchId}.csv"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

