import { NextRequest, NextResponse } from "next/server";
import { ScopeType } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { handleApiError } from "@/lib/http";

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
        entityType: "import_batch",
        entityId: institution.id,
        action: "import.list",
      }
    );

    const [batches, profiles] = await Promise.all([
      db.importBatch.findMany({
        where: { institutionId: institution.id },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      db.importProfile.findMany({
        where: { institutionId: institution.id },
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json({ batches, profiles });
  } catch (err) {
    return handleApiError(err);
  }
}

