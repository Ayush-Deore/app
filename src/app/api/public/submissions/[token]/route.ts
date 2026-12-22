import { NextRequest, NextResponse } from "next/server";
import {
  Prisma,
  ScopeType,
  SubmissionLinkStatus,
  SubmissionStatus,
} from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/auth/crypto";
import {
  FormFieldDefinition,
  validateFormAnswers,
} from "@/lib/forms/schema";
import {
  buildSafePrefillAnswers,
  evaluateSubmissionLinkEligibility,
} from "@/lib/submissions/links";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const submitPayloadSchema = z.object({
  answers: z.record(z.unknown()),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const tokenHash = hashToken(token);

    const link = await db.submissionLink.findUnique({
      where: { tokenHash },
      include: {
        institution: { select: { id: true, name: true, code: true } },
        student: {
          select: {
            admissionNumber: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
            guardianName: true,
            guardianPhone: true,
            guardianEmail: true,
            bloodGroup: true,
            address: true,
          },
        },
        assignmentVersion: {
          include: {
            assignment: { select: { name: true } },
            templateVersion: {
              select: {
                id: true,
                versionNumber: true,
                template: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    if (!link) {
      return NextResponse.json(
        { error: "Submission link is invalid." },
        { status: 404 }
      );
    }

    const eligibility = evaluateSubmissionLinkEligibility(link);
    if (!eligibility.allowed) {
      return NextResponse.json(
        { error: eligibility.message, reason: eligibility.reason },
        { status: eligibility.status }
      );
    }

    const effectiveFields = link.assignmentVersion
      .effectiveFields as unknown as FormFieldDefinition[];
    const prefillAnswers = buildSafePrefillAnswers(link.linkType, link.student);

    return NextResponse.json({
      link: {
        label: link.label,
        linkType: link.linkType,
        expiresAt: link.expiresAt,
      },
      institution: link.institution,
      form: {
        assignmentName: link.assignmentVersion.assignment.name,
        assignmentVersionNumber: link.assignmentVersion.versionNumber,
        templateName: link.assignmentVersion.templateVersion.template.name,
        templateVersionNumber:
          link.assignmentVersion.templateVersion.versionNumber,
        fields: effectiveFields,
      },
      prefillAnswers,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const tokenHash = hashToken(token);
    const body = submitPayloadSchema.parse(await req.json());

    const link = await db.submissionLink.findUnique({
      where: { tokenHash },
      include: {
        assignmentVersion: {
          include: { templateVersion: true },
        },
      },
    });

    if (!link) {
      return NextResponse.json(
        { error: "Submission link is invalid." },
        { status: 404 }
      );
    }

    const eligibility = evaluateSubmissionLinkEligibility(link);
    if (!eligibility.allowed) {
      return NextResponse.json(
        { error: eligibility.message, reason: eligibility.reason },
        { status: eligibility.status }
      );
    }

    const effectiveFields = link.assignmentVersion
      .effectiveFields as unknown as FormFieldDefinition[];
    const validation = validateFormAnswers(effectiveFields, body.answers);
    if (!validation.valid) {
      return NextResponse.json(
        { error: "Please fix form validation errors.", fieldErrors: validation.errors },
        { status: 400 }
      );
    }

    // Verify any referenced image field mediaIds belong to this institution & link
    const imageFieldKeys = effectiveFields
      .filter((f) => f.visible && f.type === "image")
      .map((f) => f.key);
    const referencedMediaIds = imageFieldKeys
      .map((key) => body.answers[key])
      .filter((val): val is string => typeof val === "string" && val.length > 0);

    if (referencedMediaIds.length > 0) {
      const assets = await db.mediaAsset.findMany({
        where: {
          id: { in: referencedMediaIds },
          institutionId: link.institutionId,
          uploadedViaLinkId: link.id,
          submissionRevisionId: null,
        },
        select: { id: true },
      });
      if (assets.length !== new Set(referencedMediaIds).size) {
        return NextResponse.json(
          { error: "One or more uploaded photos are invalid or already used." },
          { status: 400 }
        );
      }
    }

    const result = await db.$transaction(async (tx) => {
      const freshLink = await tx.submissionLink.findUnique({
        where: { id: link.id },
      });
      if (!freshLink) {
        throw new Error("Link missing");
      }
      const recheck = evaluateSubmissionLinkEligibility(freshLink);
      if (!recheck.allowed) {
        return { error: recheck.message, status: recheck.status } as const;
      }

      const submission = await tx.submission.create({
        data: {
          institutionId: freshLink.institutionId,
          assignmentVersionId: freshLink.assignmentVersionId,
          templateVersionId: link.assignmentVersion.templateVersionId,
          linkId: freshLink.id,
          studentId: freshLink.studentId,
          status: SubmissionStatus.SUBMITTED,
          currentRevisionNumber: 1,
          revisions: {
            create: {
              revisionNumber: 1,
              answers: body.answers as Prisma.InputJsonValue,
              submittedViaLinkId: freshLink.id,
            },
          },
        },
        include: { revisions: true },
      });

      const revision = submission.revisions[0];
      if (referencedMediaIds.length > 0 && revision) {
        await tx.mediaAsset.updateMany({
          where: {
            id: { in: referencedMediaIds },
            institutionId: freshLink.institutionId,
            uploadedViaLinkId: freshLink.id,
          },
          data: { submissionRevisionId: revision.id },
        });
      }

      const nextCount = freshLink.submissionCount + 1;
      await tx.submissionLink.update({
        where: { id: freshLink.id },
        data: {
          submissionCount: nextCount,
          status:
            nextCount >= freshLink.maxSubmissions
              ? SubmissionLinkStatus.EXHAUSTED
              : freshLink.status,
        },
      });

      return { submission, revision } as const;
    });

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    await recordAuditEvent({
      scopeType: ScopeType.INSTITUTION,
      scopeId: link.institutionId,
      entityType: "submission",
      entityId: result.submission.id,
      action: "submission.created",
      metadata: {
        linkId: link.id,
        linkType: link.linkType,
        templateVersionId: link.assignmentVersion.templateVersionId,
        assignmentVersionId: link.assignmentVersionId,
        revisionNumber: 1,
      },
    });

    return NextResponse.json(
      {
        submissionId: result.submission.id,
        revisionNumber: 1,
        submittedAt: result.revision?.createdAt,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

