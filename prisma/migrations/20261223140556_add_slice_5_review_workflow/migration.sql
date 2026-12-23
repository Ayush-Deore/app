-- CreateEnum
CREATE TYPE "ApprovalStage" AS ENUM ('SCHOOL', 'MANUFACTURER');

-- CreateEnum
CREATE TYPE "ApprovalDecision" AS ENUM ('START_REVIEW', 'REQUEST_CORRECTION', 'APPROVE', 'REJECT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SubmissionStatus" ADD VALUE 'SCHOOL_REVIEW';
ALTER TYPE "SubmissionStatus" ADD VALUE 'CORRECTION_REQUESTED';
ALTER TYPE "SubmissionStatus" ADD VALUE 'SCHOOL_APPROVED';
ALTER TYPE "SubmissionStatus" ADD VALUE 'MANUFACTURER_REVIEW';
ALTER TYPE "SubmissionStatus" ADD VALUE 'MANUFACTURER_APPROVED';
ALTER TYPE "SubmissionStatus" ADD VALUE 'REJECTED';
ALTER TYPE "SubmissionStatus" ADD VALUE 'PRODUCTION_LOCKED';

-- AlterTable
ALTER TABLE "SubmissionLink" ADD COLUMN     "correctionSubmissionId" TEXT;

-- CreateTable
CREATE TABLE "ApprovalEvent" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "stage" "ApprovalStage" NOT NULL,
    "decision" "ApprovalDecision" NOT NULL,
    "comments" TEXT,
    "flaggedFields" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApprovalEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ApprovalEvent_institutionId_submissionId_createdAt_idx" ON "ApprovalEvent"("institutionId", "submissionId", "createdAt");

-- CreateIndex
CREATE INDEX "SubmissionLink_correctionSubmissionId_idx" ON "SubmissionLink"("correctionSubmissionId");

-- AddForeignKey
ALTER TABLE "SubmissionLink" ADD CONSTRAINT "SubmissionLink_correctionSubmissionId_fkey" FOREIGN KEY ("correctionSubmissionId") REFERENCES "Submission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalEvent" ADD CONSTRAINT "ApprovalEvent_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
