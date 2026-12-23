# Layersdeep PRD Cross-Check Checklist

> Audited directly against `Layersdeep_PRD_Gemini_Antigravity.md` and the current repository (`src/` and `prisma/`).
>
> Legend: `[x]` Done · `[~]` Partial · `[ ]` Not started

## Migrations Present (`prisma/migrations/`)
- [x] `20261222131634_init_slice_1`
- [x] `20261222133214_add_slice_2_registry_imports`
- [x] `20261222162859_add_slice_3_forms`
- [x] `20261222170655_add_slice_3_4_forms_links_submissions`

---

## §4 Users, Organizations & Authentication
- [x] Organizational hierarchy (`Manufacturer -> Client -> Institution -> AcademicYear -> SchoolClass -> Division -> Section`)
- [x] Scoped roles & capabilities (`src/lib/auth/capabilities.ts`, `src/lib/auth/authorize.ts`)
- [x] Server-side scope enforcement on all APIs with `AuditOutcome.DENIED` logging
- [x] Individual admin accounts, invitation & activation (`/api/admins`, `/api/auth/activate`)
- [x] Password authentication (`scrypt`) & token-based password reset
- [x] DB-backed session expiry, logout revocation, and bulk revocation on suspension (`/api/admins/[userId]/status`)
- [x] **Owner MFA (P0):** `src/lib/auth/totp.ts`, `/api/auth/mfa/{setup,verify}`, login TOTP challenge, and `/admin` enrollment UI
- [ ] MFA for all administrators (P1 — optional; same TOTP flow available to all admins)
- [x] Login history (`LoginEvent` recorded on login and displayed in `/admin`)

## §6.1 Manufacturer Dashboard & Administration (P0)
- [x] View clients, institutions, admins, and recent audit events on `/admin`
- [x] Aggregate counts for students, submissions by status, storage usage, and client/institution filters (`/api/dashboard/metrics`)
- [x] Create/suspend/reactivate **clients** via UI (`/api/orgs/clients/[clientId]/status`)

## §6.2 Client, Institution & Academic Setup (P0)
- [x] Database models & APIs for Clients, Institutions, Academic Years, Classes, Divisions, Sections
- [x] UI for viewing/creating Institutions and inviting/suspending scoped Admins
- [x] UI for managing Academic Years, Classes, Divisions, and Sections (`/admin/institutions/[institutionId]/academic`)
- [x] Prevent cross-institution academic relationships (server-side checks)

## §6.3 Student Registry & Import Manager (P0)
- [x] Upload `.xlsx` and `.csv` (`exceljs`, externalized in `next.config.ts`)
- [x] Auto-detect ERP column aliases and save institution-specific `ImportProfile`
- [x] Manual column-mapping override UI (`StudentImportWorkspace.tsx`)
- [x] Preview validation, in-file duplicate admission number detection, partial commit of valid rows
- [x] Downloadable row-level error CSV (`/api/institutions/[institutionId]/imports/[batchId]/errors`)
- [x] Retain raw source rows (`ImportRow.rawData`) and batch history
- [x] Re-import reconciliation: additions, unchanged, changed, verified-field `CONFLICT` (`SKIP_VERIFIED` default)
- [x] Provenance tracking (`StudentFieldChange`)

## §6.4 Form Templates & Assignments (P0)
- [x] Reusable master templates with all 8 PRD field types (`text`, `number`, `date`, `dropdown`, `radio`, `checkbox`, `textarea`, `image`)
- [x] Requiredness, validation rules, visibility, ordering, export mappings, and `manufacturerLocked` enforcement
- [x] Immutable numbered `FormTemplateVersion`s (`409 Conflict` when editing published versions)
- [x] Versioned `FormAssignment` & `FormAssignmentVersion` referencing exact template version
- [x] UI for editing draft template fields (`FormBuilderWorkspace.tsx`) and versioned assignment creation (`FormAssignmentWorkspace.tsx`)

## §6.5 Submission Links & Public Portal (P0)
- [x] `INDIVIDUAL` (prefilled, default cap `1`) and `GROUP` (new-student registration, default cap `500`) links
- [x] **Slice 4a:** Two intake modes — Mode 1 (names & contact CSV/XLSX -> bulk unique individual links CSV) & Mode 2 (existing full school roster -> bulk unique links CSV)
- [x] QR code SVG generation & download (`qrcode`)
- [x] Expiry, revocation, cap enforcement (`REVOKED` / `EXPIRED` / `EXHAUSTED`), SHA-256 `tokenHash` only
- [x] Mobile-first public portal (`/submit/[token]`), prefill scoped to bound student only, review-before-submit, confirmation receipt
- [x] **Slice 4a:** Private photo upload with magic-byte check (JPEG/PNG/WebP), **capped at 2 MB** client & server, stored outside `public/`
- [x] **Slice 4a:** Authorized admin submissions inbox (`/admin/institutions/[institutionId]/submissions`) with private photo previews

## §6.6 Review & Approval (P0) — **Slices 5 & 6**
- [x] Full `SubmissionStatus` state machine (`school_review`, `correction_requested`, `school_approved`, `manufacturer_review`, `manufacturer_approved`, `rejected`, `production_locked`)
- [x] `ApprovalEvent` audit table (actor, timestamp, decision, reason, revision reviewed)
- [x] Correction request issuing one-time resubmission link -> immutable revision `#N+1`
- [x] Link unassociated `GROUP` submission to canonical `Student` (no silent merge)
- [x] Manufacturer final review queue (`/admin/manufacturer/review`) — returns go to `SCHOOL_REVIEW` only

## §6.7 Production Batches & Exports (P0) — **Slice 6**
- [x] `ProductionBatch` & `ProductionBatchItem` (`MANUFACTURER_APPROVED` only; duplicate prevention via `@unique submissionId`)
- [x] Manufacturer-controlled Excel workbook export (`.xlsx`)
- [x] Private Photo `.zip` package (`<studentId>.<ext>`) + `manifest.csv` linking rows to filenames
- [x] Export job status tracking (`ExportJob`) and authorized private downloads (`Cache-Control: private, no-store`)

## §6.8 Audit & Notifications (P0 baseline)
- [x] `AuditLog` written for auth, org, admin, imports, forms, assignments, links, submissions, and denied cross-tenant checks
- [x] Audit viewer on `/admin` with outcome (`SUCCESS`/`DENIED`) and action filtering (`/api/audit`)
- [ ] Notifications (in-app status / email provider integration — open §12 decision)

---

## §10 Acceptance Scenarios Cross-Check
| # | Scenario | Status | Notes |
|---|---|---|---|
| 1 | 1,000-row import: valid commit + downloadable errors | [~] | Implemented; needs live 1,000-row run against Postgres |
| 2 | Re-import reconciliation without silent overwrite | [x] | Unit tested + API/UI implemented |
| 3 | Group link new-student submission awaits validation | [~] | Submission saves unlinked (`studentId: null`); school linking UI in Slice 5 |
| 4 | Individual link bound to intended student & version | [x] | Unit tested + API/UI implemented |
| 5 | Resubmit after correction keeps prior revision | [x] | Implemented (immutable revision `#N+1`) |
| 6 | School approval moves to manufacturer review | [x] | Unit tested + API/UI implemented |
| 7 | Manufacturer approval enables production batch | [x] | Unit tested + API/UI implemented |
| 8 | Batch export: workbook + photo manifest aligned | [x] | Unit tested (`packager.test.ts`) + API/UI implemented |
| 9 | Cross-tenant URL/ID access denied + audited | [~] | Unit tested + enforced in `requireAuthorizedScope`; needs HTTP integration test |
| 10 | Suspending admin revokes active sessions | [x] | Implemented (`revokeAllUserSessions`) + checks `UserStatus.ACTIVE` |
| 11 | Published form version stays immutable | [x] | API enforces `409 Conflict` + unit tests for lock rules |
| 12 | Expired/revoked link cannot submit | [x] | Unit tested + enforced on GET/POST public routes |

---

## Automated Verification Baseline
- `pnpm typecheck`: passed
- `pnpm test`: 8 files, **37/37** tests passed
- `pnpm lint`: passed (0 errors; 4 `@next/next/no-img-element` warnings on local blob/API previews)
- `pnpm benchmark:10k`: 10,000 rows reconciled in **55.7 ms**, packaged into Excel + Photo ZIP in **1406.8 ms**
- `pnpm build`: passed

---

## Comparison Against `fullprd.md` (PRD v1.0)

`Layersdeep_PRD_Gemini_Antigravity.md` (v1.1) is the refined baseline that supersedes v1.0 (`fullprd.md`). Here is where `fullprd.md` differs or lists extra details vs. our current codebase:

### 1. Baseline Differences (`fullprd.md` v1.0 vs. v1.1)
| Topic | `fullprd.md` (v1.0) | `Layersdeep_PRD_Gemini_Antigravity.md` (v1.1) | Current Codebase |
|---|---|---|---|
| Target volume | 10,000+ records / cycle | 70,000+ design objective (10,000 initial acceptance) | Load test pending (Slice 7) |
| Owner MFA priority | **P1** | **P0** | Schema column `mfaEnabled` exists; TOTP pending (Slice 7) |
| Role dashboard routes | `/manufacturer/dashboard`, `/client/dashboard`, `/institution/dashboard` | Routes are presentation only; server-side auth is boundary | Unified `/admin` + `/admin/forms` + `/admin/institutions/[id]/*` |
| Future ERP tables | Mentions `integration_connections`, `sync_runs` (inactive) | Direct ERP sync explicitly Future / out of MVP | Intentionally omitted for MVP |

### 2. Module-by-Module Gaps Highlighted by `fullprd.md` (§3)
- **Module 1 (Owner Dashboard):** Missing aggregate metrics (*total students, submissions, pending, corrections requested, approved, production-ready, storage utilization*), client/institution/year filters, and system configuration.
- **Module 2 (Client Management):** `/api/orgs/clients` supports list/create, but **no UI** to create/suspend/reactivate clients or view client-specific analytics.
- **Module 3 (Institution & Academic):** Academic hierarchy API exists, **no UI** for creating Academic Years, Classes, Divisions, or Sections.
- **Module 4 (Student Registry & Imports):**
  - Core workflow is built, using a streamlined schema (`Student`, `Enrollment`, `StudentFieldChange`, `ImportProfile`, `ImportBatch`, `ImportRow`).
  - **Schema note:** `Enrollment` currently stores `className` / `divisionName` / `sectionName` strings rather than foreign keys to `SchoolClass` / `Division` / `Section`, and `admissionNumber` is unique per `institutionId` (not per academic year).
  - Missing UI: manual column-mapping override editor (API supports it).
- **Module 5 (Dynamic Form Builder):** Core workflow is built; missing UI for editing draft fields and applying client-level overrides (both supported in API).
- **Module 6 & 7 (Links & Public Portal):** **Complete** (plus Slice 4a dual-mode bulk unique links & 2 MB photo cap). Missing only correction resubmission (`revision #N+1`, Slice 5).
- **Module 8 (Verification & Approval):** Not started (Slices 5 & 6).
- **Module 9 (Export Management):** Not started (Slice 6).
- **Module 10 (Security & Audit):**
  - Built: `scrypt` hashing, DB sessions, revocation on suspension, `AuditLog`, `LoginEvent` recording, private photo storage outside `public/`, magic-byte check, 2 MB cap.
  - Missing: `LoginEvent` UI viewer, image dimension validation, malware scanning, short-lived signed URLs (currently session-authenticated streaming), PostgreSQL RLS, backup/restore drill, and `notifications`.

### 3. `fullprd.md` §10 Extra Scenario Check
- **"Parent submits twice -> Duplicate handling follows configured policy":** [x] Covered for `INDIVIDUAL` links (`maxSubmissions: 1`, server marks link `EXHAUSTED` and rejects replay with `409 Conflict`).
- **"School imports an ERP export":** [x] Covered via alias auto-detection (`detectColumnMapping`) and saved `ImportProfile`.

