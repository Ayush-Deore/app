import { NextRequest, NextResponse } from "next/server";
import { ScopeType, SubmissionLinkStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ institutionId: string; linkId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { institutionId, linkId } = await context.params;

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
        entityId: linkId,
        action: "submission_link.revoke",
      }
    );

    const existing = await db.submissionLink.findFirst({
      where: { id: linkId, institutionId: institution.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Link not found" }, { status: 404 });
    }

    const updated = await db.submissionLink.update({
      where: { id: existing.id },
      data: {
        status: SubmissionLinkStatus.REVOKED,
        revokedAt: existing.revokedAt ?? new Date(),
      },
      select: {
        id: true,
        status: true,
        revokedAt: true,
      },
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "submission_link",
      entityId: updated.id,
      action: "submission_link.revoked",
    });

    return NextResponse.json({ link: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

