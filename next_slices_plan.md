# Implementation Plan — Remaining MVP Slices (Slices 5–7)

> Builds on completed **Slices 1–4a** (Auth/RBAC/Org, Student Registry & Imports, Versioned Forms/Assignments, Links/QR/Public Portal/2 MB Private Photos, Stored Submissions Viewer).
>
> **Prerequisite before live DB testing:** Start Docker Desktop and apply pending schema migrations for Slices 3–4:
> `docker compose up -d` → `pnpm exec prisma migrate dev --name add_slice_3_4_forms_links_submissions`

---

## Slice 5 — Revisions, Correction Requests & School Review (Release 2c)
**PRD:** §5.2, §5.3, §6.6, Acceptance Scenarios **#5 & #6**.

### 1. Data Model (`prisma/schema.prisma`)
- Extend `SubmissionStatus` enum:
  `SUBMITTED` → `SCHOOL_REVIEW` → `CORRECTION_REQUESTED` | `SCHOOL_APPROVED` → `MANUFACTURER_REVIEW` → `MANUFACTURER_APPROVED` | `REJECTED` | `PRODUCTION_LOCKED`.
- Add `ApprovalEvent`: `id`, `institutionId`, `submissionId`, `revisionId`, `actorUserId`, `stage` (`SCHOOL` | `MANUFACTURER`), `decision` (`START_REVIEW` | `REQUEST_CORRECTION` | `APPROVE` | `REJECT`), `comments`, `flaggedFields` (`String[]`), `createdAt`.
- Add `correctionSubmissionId?` on `SubmissionLink` so correction requests issue a secure one-time resubmission link tied to the existing `Submission` (never mutating prior revisions).

### 2. Core State Machine & APIs
- `src/lib/submissions/workflow.ts`: explicit authorized transition matrix enforcing stage/capability (`SUBMISSION_REVIEW`, `SUBMISSION_APPROVE_SCHOOL`, `SUBMISSION_APPROVE_MANUFACTURER`).
- `POST /api/institutions/[institutionId]/submissions/[submissionId]/review`: school starts review, approves (`-> SCHOOL_APPROVED` / `MANUFACTURER_REVIEW`), or requests correction (`-> CORRECTION_REQUESTED` + creates one-time correction `SubmissionLink` + returns URL/QR once).
- `POST /api/institutions/[institutionId]/submissions/[submissionId]/link-student`: resolve unassociated `GROUP` submissions by linking to an existing canonical `Student` or explicitly creating a new `Student` (Scenario #3 — no silent merge).
- Update `POST /api/public/submissions/[token]`: when a link has `correctionSubmissionId`, create **immutable Revision #N+1** on that existing submission, retain prior revisions, reset status to `SUBMITTED`, and exhaust the correction link (Scenario #5).

### 3. UI
- Extend `/admin/institutions/[institutionId]/submissions` (`SubmissionsInboxWorkspace.tsx`) with:
  - Revision history switcher (inspect prior revisions vs. latest).
  - Link-to-student panel for unlinked `GROUP` submissions.
  - School review controls: Start Review, Request Correction (field checkboxes + reason → one-time resubmission link), and Approve for Manufacturer Review.

### 4. Verification
- Unit tests for state-machine transition rules, unauthorized stage transitions, and correction resubmission revision numbering.

---

## Slice 6 — Manufacturer Final Review, Production Batches & Exports (Release 3a)
**PRD:** §6.6, §6.7, Acceptance Scenarios **#7 & #8**.

### 1. Data Model (`prisma/schema.prisma`)
- `ProductionBatch`: `id`, `institutionId`, `academicYearId`, `name`, `status` (`OPEN` | `LOCKED` | `EXPORTED`), `createdByUserId`, timestamps.
- `ProductionBatchItem`: `id`, `batchId`, `submissionId` (unique per batch; prevents duplicate inclusion), `approvedRevisionId`, `studentId?`.
- `ExportJob`: `id`, `institutionId`, `batchId?`, `requestedByUserId`, `status` (`QUEUED` | `RUNNING` | `COMPLETED` | `FAILED`), `filters` (JSON), `workbookKey?`, `photoZipKey?`, `manifestKey?`, `errorMessage?`, `completedAt?`, timestamps.

### 2. APIs & Export Engine
- `src/lib/exports/packager.ts`: generates:
  - `.xlsx` workbook (`exceljs`) with configurable column order/mappings.
  - Private `.zip` photo package (using `archiver` or `jszip`) with stable student ID filenames and a `manifest.csv` linking workbook rows to image filenames.
- `GET /api/manufacturer/review-queue` & `POST /api/manufacturer/submissions/[submissionId]/review` (`SUBMISSION_APPROVE_MANUFACTURER`): approve reviewed revision (`-> MANUFACTURER_APPROVED`) or return for correction.
- `GET/POST /api/institutions/[institutionId]/batches`: create production batch from `MANUFACTURER_APPROVED` submissions only (locks them to `PRODUCTION_LOCKED`).
- `POST /api/institutions/[institutionId]/exports` & `GET /api/institutions/[institutionId]/exports/[exportId]/download`: generate private export files and serve via authorized short-lived/scoped download headers (`Cache-Control: private, no-store`).

### 3. UI
- `/admin/manufacturer/review`: cross-institution final review queue for manufacturer admins.
- `/admin/institutions/[institutionId]/batches`: batch builder, export trigger, status history, and authorized Excel/Photo ZIP downloads.

### 4. Verification
- Unit tests verifying only `MANUFACTURER_APPROVED` revisions enter batches, duplicate batch inclusion is blocked, and workbook rows match `manifest.csv` photo entries.

---

## Slice 7 — Operational Hardening, MFA & Load Verification (Release 3b)
**PRD:** §4, §6.8, §8, §10 (10k-record verification & 70k load-test plan).

### Scope
- Owner TOTP MFA enrollment & login challenge (`User.mfaEnabled`).
- Academic hierarchy management UI (`AcademicYear` / `SchoolClass` / `Division` / `Section`) inside `/admin`.
- Audit log viewer filter/search + cross-tenant `403` integration tests (Scenario #9 & #10).
- Synthetic 10,000-record import/export benchmark script + documented 70,000-record load-test plan.
- Production readiness checklist: backup/restore drill, S3 storage adapter, Redis/BullMQ background export worker, rate limiting for public `GROUP` links, and retention policy sign-off.

---

## Open §12 Decisions to Confirm Before Freezing Slices 5–6
1. **Manufacturer return policy (Slice 5/6):** Can manufacturer review return submissions *directly to parents*, or only back to the *school*?
2. **Export layout ownership (Slice 6):** Are Excel column layouts manufacturer-controlled only, or can clients customize them?
3. **Photo naming convention (Slice 6):** Confirm preferred filename inside the ZIP (default reversible assumption: `<studentId>.<ext>`, with optional `<admissionNumber>` fallback in `manifest.csv`).
