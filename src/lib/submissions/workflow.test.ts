import { describe, expect, it } from "vitest";
import {
  ApprovalDecision,
  ApprovalStage,
  SubmissionStatus,
} from "@prisma/client";
import {
  canAcceptCorrectionResubmission,
  resolveSubmissionTransition,
  WorkflowTransitionError,
} from "@/lib/submissions/workflow";

describe("submission review workflow state machine (Slice 5)", () => {
  it("moves SUBMITTED -> SCHOOL_REVIEW -> MANUFACTURER_REVIEW on school approval", () => {
    const start = resolveSubmissionTransition(
      SubmissionStatus.SUBMITTED,
      ApprovalStage.SCHOOL,
      ApprovalDecision.START_REVIEW
    );
    expect(start.nextStatus).toBe(SubmissionStatus.SCHOOL_REVIEW);

    const approve = resolveSubmissionTransition(
      start.nextStatus,
      ApprovalStage.SCHOOL,
      ApprovalDecision.APPROVE
    );
    expect(approve.nextStatus).toBe(SubmissionStatus.MANUFACTURER_REVIEW);
    expect(approve.shouldIssueCorrectionLink).toBe(false);
  });

  it("issues a correction link when school requests parent correction", () => {
    const res = resolveSubmissionTransition(
      SubmissionStatus.SCHOOL_REVIEW,
      ApprovalStage.SCHOOL,
      ApprovalDecision.REQUEST_CORRECTION
    );
    expect(res.nextStatus).toBe(SubmissionStatus.CORRECTION_REQUESTED);
    expect(res.shouldIssueCorrectionLink).toBe(true);
    expect(canAcceptCorrectionResubmission(res.nextStatus)).toBe(true);
    expect(canAcceptCorrectionResubmission(SubmissionStatus.SCHOOL_APPROVED)).toBe(false);
  });

  it("returns manufacturer correction requests to SCHOOL_REVIEW only (no direct parent link)", () => {
    const res = resolveSubmissionTransition(
      SubmissionStatus.MANUFACTURER_REVIEW,
      ApprovalStage.MANUFACTURER,
      ApprovalDecision.REQUEST_CORRECTION
    );
    expect(res.nextStatus).toBe(SubmissionStatus.SCHOOL_REVIEW);
    expect(res.shouldIssueCorrectionLink).toBe(false);
  });

  it("blocks invalid stage transitions and locked submissions", () => {
    expect(() =>
      resolveSubmissionTransition(
        SubmissionStatus.SUBMITTED,
        ApprovalStage.MANUFACTURER,
        ApprovalDecision.APPROVE
      )
    ).toThrow(WorkflowTransitionError);

    expect(() =>
      resolveSubmissionTransition(
        SubmissionStatus.PRODUCTION_LOCKED,
        ApprovalStage.SCHOOL,
        ApprovalDecision.REQUEST_CORRECTION
      )
    ).toThrow(WorkflowTransitionError);
  });
});
