import { describe, expect, it } from "vitest";
import { SubmissionLinkStatus, SubmissionLinkType } from "@prisma/client";
import {
  buildSafePrefillAnswers,
  evaluateSubmissionLinkEligibility,
} from "@/lib/submissions/links";
import {
  buildGeneratedLinksCsv,
  parseContactRowsForLinks,
} from "@/lib/submissions/bulkLinks";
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

  it("rejects spoofed content, mismatched MIME, and files over 2 MB", () => {
    expect(MAX_PHOTO_BYTES).toBe(2 * 1024 * 1024);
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

describe("bulk contact-CSV unique link helpers (Slice 4a)", () => {
  it("accepts rows with name + at least one contact and rejects missing contact/name", () => {
    const result = parseContactRowsForLinks(
      [
        {
          rowNumber: 2,
          raw: { Name: "Aarav Sharma", Phone: "9999999999", Email: "" },
        },
        {
          rowNumber: 3,
          raw: { Name: "Diya Patel", Phone: "", Email: "diya@example.com" },
        },
        {
          rowNumber: 4,
          raw: { Name: "No Contact", Phone: "", Email: "" },
        },
        {
          rowNumber: 5,
          raw: { Name: "", Phone: "8888888888", Email: "bad-email" },
        },
      ],
      {
        fullName: "Name",
        guardianPhone: "Phone",
        guardianEmail: "Email",
      }
    );
    expect(result.validRows).toHaveLength(2);
    expect(result.invalidRows).toHaveLength(2);
  });

  it("builds downloadable generated-links CSV with submit URLs", () => {
    const csv = buildGeneratedLinksCsv([
      {
        studentId: "stu-1",
        fullName: "Sharma, Aarav",
        admissionNumber: "ADM-1",
        contactPhone: "9999999999",
        contactEmail: "raj@example.com",
        submitUrl: "http://localhost:3000/submit/tok123",
        expiresAt: "2027-01-21T00:00:00.000Z",
      },
    ]);
    expect(csv).toContain("student_id,full_name,admission_number,contact_phone,contact_email,submit_url,expires_at");
    expect(csv).toContain('"Sharma, Aarav"');
    expect(csv).toContain("http://localhost:3000/submit/tok123");
  });
});

