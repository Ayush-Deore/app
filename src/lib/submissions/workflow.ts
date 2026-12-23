import {
  ApprovalDecision,
  ApprovalStage,
  SubmissionStatus,
} from "@prisma/client";

export class WorkflowTransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkflowTransitionError";
  }
}

export interface TransitionResult {
  nextStatus: SubmissionStatus;
  shouldIssueCorrectionLink: boolean;
}

/**
 * Explicit server-side state machine enforcing the confirmed PRD workflow:
 * - School reviews SUBMITTED -> SCHOOL_REVIEW -> CORRECTION_REQUESTED (with parent link) | MANUFACTURER_REVIEW | REJECTED
 * - Manufacturer reviews MANUFACTURER_REVIEW -> MANUFACTURER_APPROVED | SCHOOL_REVIEW (return to school ONLY; school can then forward to parents)
 */
export function resolveSubmissionTransition(
  currentStatus: SubmissionStatus,
  stage: ApprovalStage,
  decision: ApprovalDecision
): TransitionResult {
  if (currentStatus === SubmissionStatus.PRODUCTION_LOCKED) {
    throw new WorkflowTransitionError(
      "Submission is locked for production and cannot be modified."
    );
  }

  if (stage === ApprovalStage.SCHOOL) {
    if (decision === ApprovalDecision.START_REVIEW) {
      if (currentStatus !== SubmissionStatus.SUBMITTED) {
        throw new WorkflowTransitionError(
          `Cannot start school review from status ${currentStatus}.`
        );
      }
      return {
        nextStatus: SubmissionStatus.SCHOOL_REVIEW,
        shouldIssueCorrectionLink: false,
      };
    }

    if (decision === ApprovalDecision.REQUEST_CORRECTION) {
      if (
        currentStatus !== SubmissionStatus.SUBMITTED &&
        currentStatus !== SubmissionStatus.SCHOOL_REVIEW
      ) {
        throw new WorkflowTransitionError(
          `Cannot request parent correction from status ${currentStatus}.`
        );
      }
      return {
        nextStatus: SubmissionStatus.CORRECTION_REQUESTED,
        shouldIssueCorrectionLink: true,
      };
    }

    if (decision === ApprovalDecision.APPROVE) {
      if (
        currentStatus !== SubmissionStatus.SUBMITTED &&
        currentStatus !== SubmissionStatus.SCHOOL_REVIEW
      ) {
        throw new WorkflowTransitionError(
          `Cannot approve for manufacturer review from status ${currentStatus}.`
        );
      }
      return {
        nextStatus: SubmissionStatus.MANUFACTURER_REVIEW,
        shouldIssueCorrectionLink: false,
      };
    }

    if (decision === ApprovalDecision.REJECT) {
      if (
        currentStatus !== SubmissionStatus.SUBMITTED &&
        currentStatus !== SubmissionStatus.SCHOOL_REVIEW
      ) {
        throw new WorkflowTransitionError(
          `Cannot reject from status ${currentStatus}.`
        );
      }
      return {
        nextStatus: SubmissionStatus.REJECTED,
        shouldIssueCorrectionLink: false,
      };
    }
  }

  if (stage === ApprovalStage.MANUFACTURER) {
    if (currentStatus !== SubmissionStatus.MANUFACTURER_REVIEW) {
      throw new WorkflowTransitionError(
        `Manufacturer review requires MANUFACTURER_REVIEW status (got ${currentStatus}).`
      );
    }

    if (decision === ApprovalDecision.APPROVE) {
      return {
        nextStatus: SubmissionStatus.MANUFACTURER_APPROVED,
        shouldIssueCorrectionLink: false,
      };
    }

    // Confirmed decision: manufacturer returns to SCHOOL only (never directly to parents)
    if (decision === ApprovalDecision.REQUEST_CORRECTION) {
      return {
        nextStatus: SubmissionStatus.SCHOOL_REVIEW,
        shouldIssueCorrectionLink: false,
      };
    }

    if (decision === ApprovalDecision.REJECT) {
      return {
        nextStatus: SubmissionStatus.REJECTED,
        shouldIssueCorrectionLink: false,
      };
    }
  }

  throw new WorkflowTransitionError(
    `Invalid transition: ${currentStatus} via ${stage}:${decision}`
  );
}

export function canAcceptCorrectionResubmission(
  status: SubmissionStatus
): boolean {
  return status === SubmissionStatus.CORRECTION_REQUESTED;
}
