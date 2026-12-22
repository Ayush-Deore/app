import { NextRequest, NextResponse } from "next/server";
import { ScopeType, SubmissionLinkType } from "@prisma/client";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentAuth } from "@/lib/auth/session";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { requireAuthorizedScope } from "@/lib/auth/authorize";
import { generateOpaqueToken, hashToken } from "@/lib/auth/crypto";
import { recordAuditEvent } from "@/lib/audit";
import { handleApiError } from "@/lib/http";

const createLinkSchema = z.object({
  assignmentVersionId: z.string().min(1),
  linkType: z.nativeEnum(SubmissionLinkType),
  studentId: z.string().optional().nullable(),
  label: z.string().trim().min(2).max(120),
  expiresInDays: z.number().int().min(1).max(365).default(30),
  maxSubmissions: z.number().int().min(1).max(5000).optional(),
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
        entityType: "submission_link",
        entityId: institution.id,
        action: "submission_link.list",
      }
    );

    const links = await db.submissionLink.findMany({
      where: { institutionId: institution.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        linkType: true,
        label: true,
        status: true,
        expiresAt: true,
        revokedAt: true,
        maxSubmissions: true,
        submissionCount: true,
        createdAt: true,
        student: {
          select: { id: true, fullName: true, admissionNumber: true },
        },
        assignmentVersion: {
          select: {
            id: true,
            versionNumber: true,
            assignment: { select: { id: true, name: true } },
            templateVersion: {
              select: {
                versionNumber: true,
                template: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ links });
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
        entityId: institution.id,
        action: "submission_link.create",
      }
    );

    const body = createLinkSchema.parse(await req.json());

    const assignmentVersion = await db.formAssignmentVersion.findFirst({
      where: {
        id: body.assignmentVersionId,
        assignment: { institutionId: institution.id },
      },
      include: { assignment: true },
    });
    if (!assignmentVersion) {
      return NextResponse.json(
        { error: "Form assignment version not found for this institution" },
        { status: 404 }
      );
    }

    let boundStudentId: string | null = null;
    if (body.linkType === SubmissionLinkType.INDIVIDUAL) {
      if (!body.studentId) {
        return NextResponse.json(
          { error: "studentId is required for INDIVIDUAL links" },
          { status: 400 }
        );
      }
      const student = await db.student.findFirst({
        where: { id: body.studentId, institutionId: institution.id },
      });
      if (!student) {
        return NextResponse.json(
          { error: "Student not found in this institution" },
          { status: 404 }
        );
      }
      boundStudentId = student.id;
    }

    const defaultCap =
      body.linkType === SubmissionLinkType.INDIVIDUAL ? 1 : 500;
    const maxSubmissions = body.maxSubmissions ?? defaultCap;

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(
      Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000
    );

    const link = await db.submissionLink.create({
      data: {
        institutionId: institution.id,
        assignmentVersionId: assignmentVersion.id,
        studentId: boundStudentId,
        linkType: body.linkType,
        tokenHash,
        label: body.label,
        expiresAt,
        maxSubmissions,
        createdByUserId: auth?.userId,
      },
      select: {
        id: true,
        linkType: true,
        label: true,
        status: true,
        expiresAt: true,
        maxSubmissions: true,
        submissionCount: true,
        createdAt: true,
      },
    });

    const origin = req.nextUrl.origin;
    const submitUrl = `${origin}/submit/${rawToken}`;
    const qrSvg = await QRCode.toString(submitUrl, {
      type: "svg",
      margin: 1,
      width: 240,
    });

    await recordAuditEvent({
      actorUserId: auth?.userId,
      scopeType: ScopeType.INSTITUTION,
      scopeId: institution.id,
      entityType: "submission_link",
      entityId: link.id,
      action: "submission_link.created",
      metadata: {
        linkType: link.linkType,
        assignmentVersionId: assignmentVersion.id,
        maxSubmissions: link.maxSubmissions,
      },
    });

    return NextResponse.json(
      {
        link,
        token: rawToken,
        submitUrl,
        qrSvg,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

