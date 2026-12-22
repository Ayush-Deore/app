import { describe, expect, it } from "vitest";
import { SubmissionLinkStatus, SubmissionLinkType } from "@prisma/client";
import {
  buildSafePrefillAnswers,
  evaluateSubmissionLinkEligibility,
} from "@/lib/submissions/links";
import {
  MAX_PHOTO_BYTES,
  MediaValidationError,
  sanitizeOriginalFileName,
  validateUploadedPhoto,
} from "@/lib/submissions/media";

const FUTURE = new Date(Date.now() + 24 * 60 * 60 * 1000);
const PAST = new Date(Date.now() - 24 * 60 * 60 * 1000);

describe("submission link eligibility (Scenario #12)", () => {
  it("allows an active, unexpired link under its submission cap", () => {
    const res = evaluateSubmissionLinkEligibility({
      status: SubmissionLinkStatus.ACTIVE,
      revokedAt: null,
      expiresAt: FUTURE,
      maxSubmissions: 1,
      submissionCount: 0,
    });
    expect(res.allowed).toBe(true);
  });

  it("blocks revoked, expired, and exhausted links", () => {
    const revoked = evaluateSubmissionLinkEligibility({
      status: SubmissionLinkStatus.ACTIVE,
      revokedAt: new Date(),
      expiresAt: FUTURE,
      maxSubmissions: 5,
      submissionCount: 0,
    });
    expect(revoked.allowed).toBe(false);
    if (!revoked.allowed) expect(revoked.reason).toBe("REVOKED");

    const expired = evaluateSubmissionLinkEligibility({
      status: SubmissionLinkStatus.ACTIVE,
      revokedAt: null,
      expiresAt: PAST,
      maxSubmissions: 5,
      submissionCount: 0,
    });
    expect(expired.allowed).toBe(false);
    if (!expired.allowed) expect(expired.reason).toBe("EXPIRED");

    const exhausted = evaluateSubmissionLinkEligibility({
      status: SubmissionLinkStatus.ACTIVE,
      revokedAt: null,
      expiresAt: FUTURE,
      maxSubmissions: 1,
      submissionCount: 1,
    });
    expect(exhausted.allowed).toBe(false);
    if (!exhausted.allowed) expect(exhausted.reason).toBe("EXHAUSTED");
  });
});

describe("public prefill scoping (Scenarios #3 & #4)", () => {
  const student = {
    admissionNumber: "ADM-101",
    fullName: "Aarav Sharma",
    dateOfBirth: new Date("2014-05-12T00:00:00.000Z"),
    gender: "M",
    guardianName: "Raj Sharma",
    guardianPhone: "9999999999",
    guardianEmail: "raj@example.com",
    bloodGroup: "O+",
    address: "123 Synthetic Street",
  };

  it("returns empty prefill for GROUP links", () => {
    expect(buildSafePrefillAnswers(SubmissionLinkType.GROUP, student)).toEqual(
      {}
    );
  });

  it("returns only the bound student fields for INDIVIDUAL links", () => {
    const prefill = buildSafePrefillAnswers(
      SubmissionLinkType.INDIVIDUAL,
      student
    );
    expect(prefill.fullName).toBe("Aarav Sharma");
    expect(prefill.admissionNumber).toBe("ADM-101");
    expect(prefill.dateOfBirth).toBe("2014-05-12");
  });
});

describe("private photo validation", () => {
  const jpegHeader = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]);
  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);
  const webpHeader = Buffer.from("RIFF\x24\x00\x00\x00WEBP", "binary");

  it("accepts real JPEG, PNG, and WebP headers under size limit", () => {
    expect(validateUploadedPhoto(jpegHeader, "image/jpeg").extension).toBe(
      "jpg"
    );
    expect(validateUploadedPhoto(pngHeader, "image/png").extension).toBe("png");
    expect(validateUploadedPhoto(webpHeader, "image/webp").extension).toBe(
      "webp"
    );
  });

  it("rejects spoofed content, mismatched MIME, and oversized files", () => {
    const fakeJpeg = Buffer.from("not-really-an-image-payload");
    expect(() => validateUploadedPhoto(fakeJpeg, "image/jpeg")).toThrow(
      MediaValidationError
    );
    expect(() => validateUploadedPhoto(pngHeader, "image/jpeg")).toThrow(
      MediaValidationError
    );
    const tooBig = Buffer.alloc(MAX_PHOTO_BYTES + 1);
    tooBig[0] = 0xff;
    tooBig[1] = 0xd8;
    tooBig[2] = 0xff;
    expect(() => validateUploadedPhoto(tooBig, "image/jpeg")).toThrow(
      MediaValidationError
    );
  });

  it("sanitizes client filenames", () => {
    expect(sanitizeOriginalFileName("../../evil/photo (1).jpg")).toBe(
      "photo__1_.jpg"
    );
  });
});

