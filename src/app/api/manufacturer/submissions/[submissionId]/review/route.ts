import { NextRequest, NextResponse } from "next/server";
import { ApprovalDecision, ApprovalStage, ScopeType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import {
  resolveSubmissionTransition,
  WorkflowTransitionError,
} from "@/lib/submissions/workflow";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const mfgReviewSchema = z.object({
  decision: z.enum(["APPROVE", "REQUEST_CORRECTION", "REJECT"]),
  comments: z.string().trim().max(500).optional().nullable(),
  flaggedFields: z.array(z.string().min(1)).default([]),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ submissionId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { submissionId } = await context.params;
    const body = mfgReviewSchema.parse(await req.json());

    const submission = await db.submission.findUnique({
      where: { id: submissionId },
      include: {
        institution: true,
        revisions: { orderBy: { revisionNumber: "desc" }, take: 1 },
      },
    });
    if (!submission || !submission.revisions[0]) {
      return NextResponse.json(
        { error: "Submission not found" },
        { status: 404 }
      );
    }

    await requireAuthorizedScope(
      auth,
      CAPABILITIES.SUBMISSION_APPROVE_MANUFACTURER,
      {
        scopeType: ScopeType.MANUFACTURER,
        manufacturerId: submission.institution.manufacturerId,
        clientId: submission.institution.clientId,
        institutionId: submission.institution.id,
      },
      {
        entityType: "submission",
        entityId: submission.id,
        action: `submission.manufacturer_${body.decision.toLowerCase()}`,
      }
    );

    const decisionEnum = body.decision as ApprovalDecision;
    if (
      decisionEnum === ApprovalDecision.REQUEST_CORRECTION &&
      !body.comments?.trim()
    ) {
      return NextResponse.json(
        { error: "Please provide a reason when returning to the school." },
        { status: 400 }
      );
    }

    let transition;
    try {
      transition = resolveSubmissionTransition(
        submission.status,
        ApprovalStage.MANUFACTURER,
        decisionEnum
      );
    } catch (err) {
      if (err instanceof WorkflowTransitionError) {
        return NextResponse.json({ error: err.message }, { status: 409 });
      }
      throw err;
    }

    const latestRevision = submission.revisions[0];
    const updated = await db.$transaction(async (tx) => {
      const nextSub = await tx.submission.update({
        where: { id: submission.id },
        data: { status: transition.nextStatus },
      });
      const event = await tx.approvalEvent.create({
        data: {
          institutionId: submission.institutionId,
          submissionId: submission.id,
          revisionId: latestRevision.id,
          actorUserId: auth!.userId,
          stage: ApprovalStage.MANUFACTURER,
          decision: decisionEnum,
          comments: body.comments ?? null,
          flaggedFields: body.flaggedFields,
        },
      });
      return { submission: nextSub, event };
    });

    await recordAuditEvent({
      actorUserId: auth!.userId,
      scopeType: ScopeType.MANUFACTURER,
      scopeId: submission.institution.manufacturerId,
      entityType: "submission",
      entityId: submission.id,
      action: `submission.manufacturer_${body.decision.toLowerCase()}`,
      metadata: {
        fromStatus: submission.status,
        toStatus: transition.nextStatus,
        revisionNumber: latestRevision.revisionNumber,
        returnedToSchoolOnly:
          decisionEnum === ApprovalDecision.REQUEST_CORRECTION,
      },
    });

    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
