import { SubmissionLinkStatus, SubmissionLinkType } from "@prisma/client";

export interface LinkEligibilityInput {
  status: SubmissionLinkStatus;
  revokedAt: Date | null;
  expiresAt: Date;
  maxSubmissions: number;
  submissionCount: number;
}

export type LinkEligibilityResult =
  | { allowed: true }
  | { allowed: false; reason: "REVOKED" | "EXPIRED" | "EXHAUSTED"; status: number; message: string };

export function evaluateSubmissionLinkEligibility(
  link: LinkEligibilityInput,
  now: Date = new Date()
): LinkEligibilityResult {
  if (link.revokedAt !== null || link.status === SubmissionLinkStatus.REVOKED) {
    return {
      allowed: false,
      reason: "REVOKED",
      status: 410,
      message: "This submission link has been revoked.",
    };
  }
  if (link.expiresAt <= now || link.status === SubmissionLinkStatus.EXPIRED) {
    return {
      allowed: false,
      reason: "EXPIRED",
      status: 410,
      message: "This submission link has expired.",
    };
  }
  if (
    link.submissionCount >= link.maxSubmissions ||
    link.status === SubmissionLinkStatus.EXHAUSTED
  ) {
    return {
      allowed: false,
      reason: "EXHAUSTED",
      status: 409,
      message: "This submission link has reached its submission limit.",
    };
  }
  return { allowed: true };
}

export interface StudentPrefillSource {
  admissionNumber: string | null;
  fullName: string;
  dateOfBirth: Date | null;
  gender: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianEmail: string | null;
  bloodGroup: string | null;
  address: string | null;
}

/**
 * Produces strictly scoped prefill answers for INDIVIDUAL links only.
 * GROUP links always return an empty object (no student record leakage).
 */
export function buildSafePrefillAnswers(
  linkType: SubmissionLinkType,
  student: StudentPrefillSource | null
): Record<string, string> {
  if (linkType !== SubmissionLinkType.INDIVIDUAL || !student) {
    return {};
  }

  const prefill: Record<string, string> = {
    fullName: student.fullName,
  };
  if (student.admissionNumber) prefill.admissionNumber = student.admissionNumber;
  if (student.dateOfBirth) {
    prefill.dateOfBirth = student.dateOfBirth.toISOString().slice(0, 10);
  }
  if (student.gender) prefill.gender = student.gender;
  if (student.guardianName) prefill.guardianName = student.guardianName;
  if (student.guardianPhone) prefill.guardianPhone = student.guardianPhone;
  if (student.guardianEmail) prefill.guardianEmail = student.guardianEmail;
  if (student.bloodGroup) prefill.bloodGroup = student.bloodGroup;
  if (student.address) prefill.address = student.address;

  return prefill;
}

