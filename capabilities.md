# Capabilities Log

> Tracks implemented product capabilities, server-side authorization grants, and verified boundaries. Update after each completed slice.

## Implemented Capabilities
### Slice 1 — Operational Foundation
- **Authentication & Session Lifecycle:** Password login (`/api/auth/login`), invitation activation & password reset (`/api/auth/activate` with hashed tokens), logout & immediate bulk session revocation on admin suspension (`/api/admins/[userId]/status`).
- **Organization Hierarchy:** `Manufacturer -> Client -> Institution -> AcademicYear -> SchoolClass -> Division -> Section` with scoped APIs.
- **Server-Side Authorization & Audit:** `requireAuthorizedScope` enforces active user + active membership + capability + scope containment (`GLOBAL > MANUFACTURER > CLIENT > INSTITUTION`), logging `DENIED` attempts to `AuditLog`.

### Slice 2 — Student Registry & Excel/CSV Import
- **Canonical Student Registry:** System-generated stable `Student.id`, institution-scoped `admissionNumber`, separate `Enrollment` per `AcademicYear`, and `StudentFieldChange` provenance (`/api/institutions/[institutionId]/students`).
- **Import Parser & Column Mapping:** `.csv` and `.xlsx` (`exceljs`) parsing, auto-detection of ERP column aliases, and institution-saved `ImportProfile` mappings (`src/lib/imports/parser.ts`).
- **Validation, Preview & Partial Commit:** Preview classifies rows as `VALID_NEW`, `UNCHANGED`, `CHANGED`, `CONFLICT` (when a `verifiedFields`/`isVerified` field differs), or `INVALID` (missing required fields, invalid date/email, or duplicate admission number in file).
- **Safe Reconciliation & Error Export:** Partial commit (`/api/institutions/[institutionId]/imports/[batchId]/commit`) defaults to `SKIP_VERIFIED` so verified data is never silently overwritten; downloadable row-level error CSV at `/api/institutions/[institutionId]/imports/[batchId]/errors`.

## Planned Capability Roadmap
- **Slice 3 (Release 2a):** Versioned form templates, reusable fields, institution/group assignments.
- **Slice 4 (Release 2b):** Individual/group submission links, hashed tokens, QR codes, mobile-first public portal + private photo upload.
- **Slice 5 (Release 2c):** Submission revisions, correction requests, school review & approval.
- **Slice 6 (Release 3a):** Manufacturer final review, production batches, Excel + Photo ZIP export with manifest.
- **Slice 7 (Release 3b):** Full audit log coverage, operational monitoring, 10k-record verification & 70k load-test plan.
