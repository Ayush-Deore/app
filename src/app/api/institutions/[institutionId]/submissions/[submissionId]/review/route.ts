import { NextRequest, NextResponse } from "next/server";
import {
  ApprovalDecision,
  ApprovalStage,
  ScopeType,
  SubmissionLinkType,
} from "@prisma/client";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { generateOpaqueToken, hashToken } from "@/lib/auth/crypto";
import {
  resolveSubmissionTransition,
  WorkflowTransitionError,
} from "@/lib/submissions/workflow";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const reviewSchema = z.object({
  decision: z.nativeEnum(ApprovalDecision),
  comments: z.string().trim().max(500).optional().nullable(),
  flaggedFields: z.array(z.string().min(1)).default([]),
  expiresInDays: z.number().int().min(1).max(90).default(14),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ institutionId: string; submissionId: string }> }
) {
  try {
    const auth = await getCurrentAuth();
    const { institutionId, submissionId } = await context.params;
    const body = reviewSchema.parse(await req.json());

    const institution = await db.institution.findUnique({
      where: { id: institutionId },
    });
    if (!institution) {
      return NextResponse.json(
        { error: "Institution not found" },
        { status: 404 }
      );
    }

    const requiredCap =
      body.decision === ApprovalDecision.APPROVE ||
      body.decision === ApprovalDecision.REJECT
        ? CAPABILITIES.SUBMISSION_APPROVE_SCHOOL
        : CAPABILITIES.SUBMISSION_REVIEW;

    await requireAuthorizedScope(
      auth,
      requiredCap,
      {
        scopeType: ScopeType.INSTITUTION,
        manufacturerId: institution.manufacturerId,
        clientId: institution.clientId,
        institutionId: institution.id,
      },
      {
        entityType: "submission",
        entityId: submissionId,
        action: `submission.school_${body.decision.toLowerCase()}`,
      }
    );

    const submission = await db.submission.findFirst({
      where: { id: submissionId, institutionId: institution.id },
      include: {
        revisions: { orderBy: { revisionNumber: "desc" }, take: 1 },
      },
    });
    if (!submission || !submission.revisions[0]) {
      return NextResponse.json(
        { error: "Submission not found" },
        { status: 404 }
      );
    }

    let transition;
    try {
      transition = resolveSubmissionTransition(
        submission.status,
        ApprovalStage.SCHOOL,
        body.decision
      );
    } catch (err) {
      if (err instanceof WorkflowTransitionError) {
        return NextResponse.json({ error: err.message }, { status: 409 });
      }
      throw err;
    }

    if (
      body.decision === ApprovalDecision.REQUEST_CORRECTION &&
      !body.comments?.trim()
    ) {
      return NextResponse.json(
        { error: "Please include a correction reason for the parent." },
        { status: 400 }
      );
    }

    const latestRevision = submission.revisions[0];
    let rawCorrectionToken: string | null = null;
    let correctionExpiresAt: Date | null = null;

    const updated = await db.$transaction(async (tx) => {
      const nextSub = await tx.submission.update({
        where: { id: submission.id },
        data: { status: transition.nextStatus },
      });

      const event = await tx.approvalEvent.create({
        data: {
          institutionId: institution.id,
          submissionId: submission.id,
          revisionId: latestRevision.id,
          actorUserId: auth!.userId,
          stage: ApprovalStage.SCHOOL,
          decision: body.decision,
          comments: body.comments ?? null,
          flaggedFields: body.flaggedFields,
        },
      });

      if (transition.shouldIssueCorrectionLink) {
        rawCorrectionToken = generateOpaqueToken(32);
        correctionExpiresAt = new Date(
          Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000
        );
        await tx.submissionLink.create({
          data: {
            institutionId: institution.id,
            assignmentVersionId: submission.assignmentVersionId,
            studentId: submission.studentId,
            correctionSubmissionId: submission.id,
            linkType: SubmissionLinkType.INDIVIDUAL,
            tokenHash: hashToken(rawCorrectionToken),
            label: `Correction Request (rev ${latestRevision.revisionNumber})`,
            expiresAt: correctionExpiresAt,
            maxSubmissions: 1,
            createdByUserId: auth!.userId,
          },
        });
      }

      return { submission: nextSub, event };
    });

    let correction: { submitUrl: string; qrSvg: string; expiresAt: string } | null =
      null;
    if (rawCorrectionToken && correctionExpiresAt) {
      const submitUrl = `${req.nextUrl.origin}/submit/${rawCorrectionToken}`;
      const qrSvg = await QRCode.toString(submitUrl, {
        type: "svg",
        margin: 1,
        width: 200,
      });
      correction = {
        submitUrl,
        qrSvg,
        expiresAt: (correctionExpiresAt as Date).toISOString(),
      };
    }

    await recordAuditEvent({
      actorUserId: auth!.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "submission",
      entityId: submission.id,
      action: `submission.school_${body.decision.toLowerCase()}`,
      metadata: {
        fromStatus: submission.status,
        toStatus: transition.nextStatus,
        revisionNumber: latestRevision.revisionNumber,
        flaggedFields: body.flaggedFields,
      },
    });

    return NextResponse.json({
      submission: updated.submission,
      event: updated.event,
      correctionLink: correction,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
