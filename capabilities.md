# Capabilities Log

> Tracks implemented product capabilities, server-side authorization grants, and verified boundaries. Update after each completed slice.

## Roles & Capability Matrix (`src/lib/auth/capabilities.ts`)
- **Hierarchy:** `GLOBAL > MANUFACTURER > CLIENT > INSTITUTION`
- **Roles:** `PLATFORM_OWNER`, `MANUFACTURER_ADMIN`, `INTERMEDIARY_CLIENT_ADMIN`, `INSTITUTION_ADMIN`, `Public Respondent` (token-scoped only; no account/browsing).
- **Implemented Capability Keys:** `client.{manage,view}`, `institution.{manage,view}`, `academic.manage`, `admin.{manage,view}`, `audit.view`, `student.{view,import,edit}`, `submission.{review,approve_school,approve_manufacturer}`, `form.publish`, `export.create`.
- **Enforcement:** `requireAuthorizedScope` checks active user + active DB session + active membership + capability + scope containment; denied attempts throw `403` and write `AuditOutcome.DENIED` to `AuditLog`.

## Implemented Capabilities
### Slice 1 — Operational Foundation (Migrated & Seeded)
- **Authentication & Session Lifecycle:** Password login (`scrypt`, `/api/auth/login`), invitation activation & password reset (SHA-256 hashed tokens, `/api/auth/activate`), logout, and immediate bulk session revocation on admin suspension (`/api/admins/[userId]/status`).
- **Organization Hierarchy:** `Manufacturer -> Client -> Institution -> AcademicYear -> SchoolClass -> Division -> Section` with scoped APIs (academic group UI pending).
- **Admin Audit Log:** Scoped read endpoint (`/api/audit`) for `audit.view` holders.

### Slice 2 — Student Registry & Excel/CSV Import (Migrated & Seeded)
- **Canonical Student Registry:** Stable `Student.id`, institution-scoped `admissionNumber`, separate `Enrollment` per `AcademicYear`, and `StudentFieldChange` provenance (`/api/institutions/[institutionId]/students`).
- **Import Parser & Reconciliation:** `.csv` and `.xlsx` (`exceljs`, externalized in `next.config.ts`) parsing, auto-detection of ERP column aliases, saved `ImportProfile` mappings, duplicate admission number detection within file, field-level diffing, verified-field `CONFLICT` flagging (`SKIP_VERIFIED` default), and downloadable row-level error CSVs (`/api/institutions/[institutionId]/imports/*`).

### Slice 3 — Versioned Form Templates & Assignments (Code Complete; Migration Pending Docker)
- **Master Form Builder:** Manufacturer users (`form.publish`) create templates with `text`, `number`, `date`, `dropdown`, `radio`, `checkbox`, `textarea`, and `image` fields (`src/lib/forms/schema.ts`, `/admin/forms`).
- **Immutable Numbered Versions:** Publishing a `FormTemplateVersion` freezes it (`PUBLISHED`); edits to published versions return `409 Conflict` and require creating a new draft version.
- **Locked Fields & Versioned Assignments:** `applyClientOverrides` enforces `manufacturerLocked` protections when creating `FormAssignmentVersion`s (`/api/institutions/[institutionId]/form-assignments`, `/admin/institutions/[institutionId]/forms`).
- **Answer Validator:** `validateFormAnswers` validates respondent answers against frozen `effectiveFields`.

### Slice 4 & 4a — Submission Links, QR Codes, Stored Submissions & Public Portal (Code Complete; Migration Pending Docker)
- **Dual-Mode Student Intake & Bulk Unique Links:**
  - *Mode 1 (Contact CSV/XLSX):* Upload student name + phone/email (`POST /api/institutions/[institutionId]/submission-links/bulk`, multipart) to create/match canonical students and generate unique SHA-256-hashed `INDIVIDUAL` links exported once as CSV.
  - *Mode 2 (Existing Full Roster):* Generate unique prefilled `INDIVIDUAL` links for all roster students without an active link (`POST .../submission-links/bulk`, JSON).
- **Token-Secured Links & QR Codes:** Create `INDIVIDUAL` (prefilled, default cap `1`) and `GROUP` (new-student registration, default cap `500`) links storing only SHA-256 `tokenHash`; raw URL and QR SVG returned once on creation (`/api/institutions/[institutionId]/submission-links`, `/admin/institutions/[institutionId]/links`).
- **Lifecycle Enforcement:** `evaluateSubmissionLinkEligibility` blocks `REVOKED`, `EXPIRED`, and `EXHAUSTED` links (`410`/`409`) and explicit revocation API (`/api/institutions/[institutionId]/submission-links/[linkId]/revoke`) writes `AuditLog`.
- **Mobile-First Public Portal:** `/submit/[token]` loads frozen `effectiveFields`, prefills only the bound student on `INDIVIDUAL` links (empty on `GROUP`), validates answers via `validateFormAnswers`, shows a review-before-submit screen, and transactionally records `Submission` + immutable `SubmissionRevision` #1 tied to exact `templateVersionId` and `assignmentVersionId`.
- **Stored Submissions Viewer:** Scoped list/detail APIs (`/api/institutions/[institutionId]/submissions{,/[submissionId]}`) and admin UI (`/admin/institutions/[institutionId]/submissions`) displaying immutable revision answers, version tags, and authorized private photo previews.
- **Private Photo Storage & Serving:** Magic-byte validation (JPEG/PNG/WebP, **max 2 MB** client + server), private filesystem adapter (`./storage/private`, outside `public/`), and authorized streaming at `/api/institutions/[institutionId]/media/[mediaId]` with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.

### Slice 5 — Revisions, Correction Requests & School Review (Code Complete; Stop `pnpm dev` to Run Prisma Generate/Migrate)
- **Explicit Workflow State Machine (`src/lib/submissions/workflow.ts`):** Enforces `SUBMITTED -> SCHOOL_REVIEW -> CORRECTION_REQUESTED | MANUFACTURER_REVIEW | REJECTED`, and manufacturer returns go to `SCHOOL_REVIEW` only (never directly to parents).
- **Correction Requests & Immutable Revisions:** School can flag fields and request corrections with a reason, generating a one-time correction `SubmissionLink` (`correctionSubmissionId`). Submitting that link creates immutable `SubmissionRevision` `#N+1` on the existing submission while preserving all prior revisions.
- **Unlinked Group Submissions:** School staff can explicitly create a canonical `Student` (or link an existing one) for unassociated `GROUP` submissions (`/api/institutions/[institutionId]/submissions/[submissionId]/link-student`).
- **Approval Audit Trail:** Records `ApprovalEvent` (actor, stage, decision, comments, flaggedFields, revisionId) plus `AuditLog` events.

### Slice 6 — Manufacturer Final Review, Production Batches & Exports (Code Complete; Migration Pending Docker)
- **Manufacturer Review Queue (`/admin/manufacturer/review`):** Cross-institution review queue (`submission.approve_manufacturer`) to `APPROVE` (`-> MANUFACTURER_APPROVED`), `REQUEST_CORRECTION` (returns to `SCHOOL_REVIEW` only), or `REJECT` with `ApprovalEvent` + `AuditLog`.
- **Production Batches (`/admin/institutions/[institutionId]/batches`):** Locks only unbatched `MANUFACTURER_APPROVED` submissions into a `ProductionBatch` (`-> PRODUCTION_LOCKED`); unique `ProductionBatchItem.submissionId` prevents duplicate inclusion.
- **Manufacturer-Controlled Exports (`src/lib/exports/packager.ts`):** Generates private `.xlsx` workbook (`exceljs`), `.zip` photo package (`jszip`, `<studentId>.<ext>` naming with `submissionId` fallback), and `manifest.csv` into `./storage/private/exports/...`, tracking `ExportJob` status and streaming authorized downloads (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`).

### Slice 7 — Hardening, MFA, Remaining P0 UIs & Readiness (Code Complete; Migration Pending Docker)
- **Owner/Admin TOTP MFA (`src/lib/auth/totp.ts`):** RFC 6238 TOTP setup QR + verification (`/api/auth/mfa/{setup,verify}`) and 2-step MFA challenge on `/api/auth/login` + `/login`.
- **Operations Overview & Client Lifecycle:** Scoped `GET /api/dashboard/metrics` (clients, institutions, students, submissions by status, photo storage bytes) with client/institution filters, plus client creation and suspend/reactivate (`/api/orgs/clients/[clientId]/status`).
- **Academic Hierarchy & UI Polish:** `/admin/institutions/[institutionId]/academic` UI for Academic Years, Classes, Divisions, and Sections; manual column-mapping override UI in `StudentImportWorkspace.tsx`; draft template field editor in `FormBuilderWorkspace.tsx`; audit outcome/action filters + `LoginEvent` history in `/admin`; inline Manufacturer Final Approval controls in `SubmissionsInboxWorkspace.tsx`.
- **10k Benchmark & Readiness Plan:** `pnpm benchmark:10k` (`scripts/benchmark-10k.ts`) verifies 10,000-record reconciliation and Excel/ZIP packaging; `docs/production_readiness.md` documents the 70,000-record load-test plan, S3/Redis/BullMQ cutover, backups, and DPDP compliance checklist.

## MVP Status
All 7 planned MVP slices (Releases 1–3) are implemented and passing `typecheck`, `test` (37/37), `lint`, `benchmark:10k`, and `build`. Post-MVP production cutover items are tracked in `docs/production_readiness.md`.
