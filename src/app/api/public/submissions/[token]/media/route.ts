import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/auth/crypto";
import { privateStorage } from "@/lib/storage/privateStorage";
import { evaluateSubmissionLinkEligibility } from "@/lib/submissions/links";
import {
  MediaValidationError,
  sanitizeOriginalFileName,
  validateUploadedPhoto,
} from "@/lib/submissions/media";
import { handleApiError } from "@/lib/http";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const tokenHash = hashToken(token);

    const link = await db.submissionLink.findUnique({ where: { tokenHash } });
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

    const formData = await req.formData();
    const file = formData.get("file");
    const fieldKey = String(formData.get("fieldKey") ?? "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "An image file is required." },
        { status: 400 }
      );
    }
    if (!fieldKey) {
      return NextResponse.json(
        { error: "fieldKey is required." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let validated;
    try {
      validated = validateUploadedPhoto(buffer, file.type);
    } catch (err) {
      if (err instanceof MediaValidationError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    const assetId = randomUUID();
    const storageKey = `${link.institutionId}/${assetId}.${validated.extension}`;
    await privateStorage.putObject(storageKey, buffer);

    const media = await db.mediaAsset.create({
      data: {
        institutionId: link.institutionId,
        uploadedViaLinkId: link.id,
        fieldKey,
        storageKey,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        originalName: sanitizeOriginalFileName(file.name),
        sha256: validated.sha256,
      },
      select: {
        id: true,
        fieldKey: true,
        mimeType: true,
        sizeBytes: true,
      },
    });

    return NextResponse.json({ media }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

