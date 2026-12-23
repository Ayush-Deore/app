# Project Context (`Layersdeep / Avra`)

> Concise handoff log for the next model session. Keep entries short, factual, and complete enough to resume without re-discovery.

## Current State
- **Workspace:** `c:\AyushDD\layersdeep\Avra\app` (git initialized; Next.js 15.5 App Router + TypeScript + Tailwind v4 + Prisma 6.19 + ExcelJS 4.4 + JSZip 3.10 + QRCode 1.5 + Vitest 3 + Zod 3 + `pnpm` 10).
- **PRD Source of Truth:** `Layersdeep_PRD_Gemini_Antigravity.md` (follow §1 agent rules, §12 open decisions, and build one vertical slice at a time).
- **Database:** PostgreSQL 16 via `docker-compose.yml` mapped to **`localhost:5433`** (`layersdeep_postgres`; port 5433 avoids collision with host Postgres on 5432). Credentials live in `.env` (see `.env.example`).
  - Applied/generated migrations: `20261222131634_init_slice_1`, `20261222133214_add_slice_2_registry_imports`, `20261222162859_add_slice_3_forms`, `20261222170655_add_slice_3_4_forms_links_submissions`.
- **Local Launch:** `pnpm dev` -> `http://localhost:3000/login`.
- **Seeded Synthetic Accounts (`prisma/seed.ts`, password `ChangeMe123!`):**
  - `owner@layersdeep.local` (`PLATFORM_OWNER`, `GLOBAL` scope)
  - `admin.a@layersdeep.local` (`INSTITUTION_ADMIN`, `ST_XAVIER_SYNTH`, academic year `2026-2027`)

## Key Gotchas & Conventions
- **Windows + pnpm:** Package installs (`pnpm add` / `pnpm install`) must run outside the sandbox (`BypassSandbox: true`). `prisma migrate dev` and `db:seed` connect to `localhost:5433` and also require network access outside the sandbox.
- **ExcelJS bundling:** `next.config.ts` sets `serverExternalPackages: ["exceljs"]` — do not remove it, or Next.js server bundling breaks `.xlsx` parsing.
- **Private Storage:** Dev photo storage writes to `./storage/private` (gitignored, outside `public/`) via `src/lib/storage/privateStorage.ts`. Swap with an S3-compatible adapter for production.
- **Auth & Tenant Security:** Always enforce server-side checks using `requireAuthorizedScope(auth, capability, target, auditContext)` from `src/lib/auth/authorize.ts` (never trust client-provided tenant IDs or hidden UI controls).
- **Prisma Naming:** Class model is `SchoolClass` (`@@map("classes")`). `Student.admissionNumber` is unique per `[institutionId, admissionNumber]`, not globally.

## File Map & Data Model Summary
- **Slice 1 (Auth / Org / RBAC):**
  - Models: `User`, `InvitationToken`, `Session`, `LoginEvent`, `Manufacturer`, `Client`, `Institution`, `AcademicYear`, `SchoolClass`, `Division`, `Section`, `AdminMembership`, `AuditLog`
  - Libs: `src/lib/db.ts`, `src/lib/audit.ts`, `src/lib/http.ts`, `src/lib/auth/{crypto,session,capabilities,authorize}.ts`
  - APIs: `/api/auth/{login,logout,activate,me}`, `/api/orgs/{clients,institutions}`, `/api/orgs/institutions/[institutionId]/academic`, `/api/admins`, `/api/admins/[userId]/status`, `/api/audit`
  - UI: `/login`, `/admin` (`src/components/AdminWorkspace.tsx`)
- **Slice 2 (Student Registry / Imports):**
  - Models: `Student`, `Enrollment`, `StudentFieldChange`, `ImportProfile`, `ImportBatch`, `ImportRow`
  - Libs: `src/lib/imports/{parser,reconcile}.ts`
  - APIs: `/api/institutions/[institutionId]/students`, `/api/institutions/[institutionId]/imports/{,preview,[batchId]/commit,[batchId]/errors}`
  - UI: `/admin/institutions/[institutionId]/students` (`src/components/StudentImportWorkspace.tsx`)
- **Slice 3 (Versioned Forms / Assignments):**
  - Models: `FormFieldLibrary`, `FormTemplate`, `FormTemplateVersion`, `FormAssignment`, `FormAssignmentVersion`
  - Libs: `src/lib/forms/schema.ts` (8 field types, `applyClientOverrides`, `validateFormAnswers`)
  - APIs: `/api/forms/templates`, `/api/forms/templates/[templateId]/versions`, `/api/forms/templates/[templateId]/versions/[versionId]/publish`, `/api/institutions/[institutionId]/form-assignments`
  - UI: `/admin/forms` (`src/components/FormBuilderWorkspace.tsx`), `/admin/institutions/[institutionId]/forms` (`src/components/FormAssignmentWorkspace.tsx`)
- **Slice 4 & 4a (Submission Links / QR / Public Portal / Stored Submissions / Private Media):**
  - Models: `SubmissionLink`, `Submission`, `SubmissionRevision`, `MediaAsset`
  - Libs: `src/lib/storage/privateStorage.ts`, `src/lib/submissions/{links,bulkLinks,media}.ts` (**2 MB** photo cap)
  - APIs: `/api/institutions/[institutionId]/submission-links`, `/api/institutions/[institutionId]/submission-links/bulk` (Mode 1 contact CSV/XLSX + Mode 2 existing roster), `/api/institutions/[institutionId]/submission-links/[linkId]/revoke`, `/api/institutions/[institutionId]/submissions`, `/api/institutions/[institutionId]/submissions/[submissionId]`, `/api/institutions/[institutionId]/media/[mediaId]`, `/api/public/submissions/[token]`, `/api/public/submissions/[token]/media`
  - UI: `/admin/institutions/[institutionId]/links` (`src/components/SubmissionLinksWorkspace.tsx`), `/admin/institutions/[institutionId]/submissions` (`src/components/SubmissionsInboxWorkspace.tsx`), `/submit/[token]` (`src/components/PublicSubmissionForm.tsx`)

- **Slice 5 (School Review / Corrections / Revisions):**
  - Models: extended `SubmissionStatus` (`SCHOOL_REVIEW`, `CORRECTION_REQUESTED`, `SCHOOL_APPROVED`, `MANUFACTURER_REVIEW`, `MANUFACTURER_APPROVED`, `REJECTED`, `PRODUCTION_LOCKED`), `ApprovalStage`, `ApprovalDecision`, `ApprovalEvent`, `SubmissionLink.correctionSubmissionId`
  - Libs: `src/lib/submissions/workflow.ts` (`resolveSubmissionTransition`, `canAcceptCorrectionResubmission`)
  - APIs: `/api/institutions/[institutionId]/submissions/[submissionId]/review`, `/api/institutions/[institutionId]/submissions/[submissionId]/link-student`, updated `/api/public/submissions/[token]` (correction resubmissions create immutable revision `#N+1`)
  - UI: updated `src/components/SubmissionsInboxWorkspace.tsx` (revision switcher, link-to-student panel, school review actions, approval history) and `src/components/PublicSubmissionForm.tsx` (correction banner)

- **Slice 6 (Manufacturer Review / Production Batches / Exports):**
  - Models: `ProductionBatchStatus`, `ExportJobStatus`, `ProductionBatch`, `ProductionBatchItem` (unique `submissionId`), `ExportJob`
  - Libs: `src/lib/exports/packager.ts` (`validateBatchEligibility`, `buildExportColumns`, `buildPhotoFileName`, `buildManifestCsv`, `packageProductionExport` via `exceljs` + `jszip`)
  - APIs: `/api/manufacturer/review-queue`, `/api/manufacturer/submissions/[submissionId]/review`, `/api/institutions/[institutionId]/batches`, `/api/institutions/[institutionId]/exports`, `/api/institutions/[institutionId]/exports/[exportId]/download`
  - UI: `/admin/manufacturer/review` (`src/components/ManufacturerReviewWorkspace.tsx`), `/admin/institutions/[institutionId]/batches` (`src/components/ProductionBatchesWorkspace.tsx`), linked from `AdminWorkspace.tsx`

- **Slice 7 (Hardening, MFA & Readiness):**
  - Models: `User.mfaSecret`
  - Libs: `src/lib/auth/totp.ts` (RFC 6238 TOTP), `scripts/benchmark-10k.ts`, `docs/production_readiness.md`
  - APIs: `/api/auth/mfa/{setup,verify}`, updated `/api/auth/login` (MFA challenge), `/api/dashboard/metrics`, `/api/orgs/clients/[clientId]/status`, updated `/api/audit` (outcome/action filters + `loginEvents`)
  - UI: `/admin` (`AdminWorkspace.tsx`: metrics/filters, client create/suspend, TOTP MFA enrollment, audit filters, login history), `/admin/institutions/[institutionId]/academic` (`AcademicHierarchyWorkspace.tsx`), manual column mapping in `StudentImportWorkspace.tsx`, draft field editing in `FormBuilderWorkspace.tsx`, and manufacturer final approval panel in `SubmissionsInboxWorkspace.tsx`.

## Verification Baseline
- `pnpm exec prisma generate`: passed (Prisma Client v6.19.3)
- `pnpm typecheck` (`tsc --noEmit`): passed
- `pnpm test` (`vitest run`): 8 files, **37/37 passed** (`authorize`, `crypto`, `totp`, `reconcile`, `schema`, `submissions`, `workflow`, `packager`)
- `pnpm lint` (`next lint`): passed (0 errors; 4 `@next/next/no-img-element` warnings on local blob/API previews)
- `pnpm benchmark:10k`: 10,000 synthetic rows reconciled in **55.7 ms**; 10,000 rows + photos packaged into `.xlsx` (474.7 KB) + `.zip` (2044.5 KB) in **1406.8 ms**
- `pnpm build` (`next build`): passed (all routes compiled)
- **Pending DB migration (run once Docker Desktop is up):** `docker compose up -d` -> `pnpm exec prisma migrate dev --name add_slice_5_6_7_mvp`

## Known Deferred Gaps (Post-MVP)
- End-to-end HTTP integration tests and live browser walkthroughs against Postgres.
- Production cutover items documented in `docs/production_readiness.md` (S3 storage swap, Redis/BullMQ background export worker, public rate limiting, email/SMS notification provider, ClamAV, PostgreSQL RLS, backup/restore drill).

## Confirmed §12 Decisions (Locked 2026-12-23)
- **Manufacturer return policy:** Return to **school only**, then school has the option to forward to parents for corrections.
- **Export layout ownership (Slice 6):** **Manufacturer-controlled**.
- **Photo ZIP naming (Slice 6):** `<studentId>.<ext>` mapped in `manifest.csv`.

## Next Slice & Open Decisions (§12)
- **MVP Status:** **All 7 planned MVP slices (Releases 1–3) are code-complete.**
- **Remaining §12 Decisions (for production cutover):** Email/SMS provider, hosting/cloud region, retention/deletion policy, and DPDP legal sign-off.

## Change Log
- **2026-12-22 (Slice 1):** Scaffolded Next.js/Prisma/Postgres (5433), implemented auth/RBAC/org/admin APIs & UI.
- **2026-12-22 (Slice 2):** Added Student/Enrollment/Import models, parser/reconciliation engine, student & import APIs/UI, fixed `exceljs` bundling in `next.config.ts`.
- **2026-12-22 (Slice 3):** Added FormFieldLibrary/FormTemplate/FormTemplateVersion/FormAssignment/FormAssignmentVersion models, lock/validation engine, template/assignment APIs & UIs.
- **2026-12-22 (Slice 4):** Added `qrcode`, SubmissionLink/Submission/SubmissionRevision/MediaAsset models, private storage adapter, magic-byte photo validation, hashed link lifecycle + QR SVG generation, mobile-first `/submit/[token]` portal, and authorized media streaming.
- **2026-12-22 (Slice 4a):** Capped photo uploads at 2 MB (client + server), added dual-mode bulk unique link generation (Mode 1 contact CSV/XLSX + Mode 2 existing roster -> downloadable CSV), and built the stored-submissions API & `/admin/institutions/[institutionId]/submissions` viewer with private photo previews. Verified `typecheck`, `test` (26/26), `lint`, and `build`.
- **2026-12-23 (Slice 5):** Locked 3 §12 decisions (return to school only, manufacturer-controlled exports, `<studentId>.<ext>` photo naming), added `ApprovalEvent` + full `SubmissionStatus` state machine + `correctionSubmissionId`, implemented `workflow.ts`, school review & link-student APIs, revision `#N+1` correction resubmissions, and updated inbox/portal UIs. `pnpm test` 30/30 passed; `prisma generate`/`migrate`/`typecheck`/`build` pending stopping running `pnpm dev` (DLL lock).
- **2026-12-23 (Slice 6):** Installed `jszip`, added `ProductionBatch`/`ProductionBatchItem`/`ExportJob` models, implemented `src/lib/exports/packager.ts` (`.xlsx` + `.zip` with `<studentId>.<ext>` + `manifest.csv`), built manufacturer review queue/decision APIs & UI (`/admin/manufacturer/review`), batch locking & export/download APIs & UI (`/admin/institutions/[institutionId]/batches`). Verified `prisma generate`, `typecheck`, `test` (35/35), `lint`, and `build`.
- **2026-12-23 (Slice 7):** Added Owner TOTP MFA (`totp.ts`, `/api/auth/mfa/{setup,verify}`, login challenge), `/api/dashboard/metrics` + client create/suspend UI, `/admin/institutions/[institutionId]/academic` UI, manual import-mapping & draft-form edit UIs, audit filtering + login history, `scripts/benchmark-10k.ts`, and `docs/production_readiness.md`. Verified `prisma generate`, `typecheck`, `test` (37/37), `lint`, `benchmark:10k`, and `build`.
