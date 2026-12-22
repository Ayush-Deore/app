# Project Context (`Layersdeep / Avra`)

> Concise handoff log for the next model session. Keep entries short and factual.

## Current State
- **Workspace:** `c:\AyushDD\layersdeep\Avra\app` (git initialized; Next.js 15 + TypeScript + Tailwind v4 + Prisma 6 + ExcelJS + Vitest + Zod).
- **Database:** PostgreSQL 16 via `docker-compose.yml` on `localhost:5433` (`layersdeep_postgres`), migrated (`20261222131634_init_slice_1`, `20261222133214_add_slice_2_registry_imports`) and seeded (`prisma/seed.ts` includes `2026-2027` academic year).
- **Local Launch:** `pnpm dev` -> `http://localhost:3000/login`.
- **Seeded Synthetic Accounts (password `ChangeMe123!`):**
  - `owner@layersdeep.local` (`PLATFORM_OWNER`, `GLOBAL` scope)
  - `admin.a@layersdeep.local` (`INSTITUTION_ADMIN`, `ST_XAVIER_SYNTH`)

## Implemented Architecture
- **Slice 1 (Auth/Org/RBAC):** `src/lib/auth/{crypto,session,capabilities,authorize}.ts`, `src/lib/audit.ts`, `/api/auth/*`, `/api/orgs/*`, `/api/admins/*`, `/api/audit`, `/login`, `/admin`.
- **Slice 2 (Registry/Imports):** `src/lib/imports/{parser,reconcile}.ts` (`.csv`/`.xlsx` via `exceljs`, auto-mapping, validation, reconciliation diffing, verified-field conflict detection, error CSV export), `/api/institutions/[institutionId]/students`, `/api/institutions/[institutionId]/imports/{,preview,[batchId]/commit,[batchId]/errors}`, `/admin/institutions/[institutionId]/students` (`StudentImportWorkspace.tsx`).

## Active Slice & Next Step
- **Completed:** Slice 1 & Slice 2 (Release 1 complete).
- **Next Slice (Slice 3 — Release 2a):** Versioned form templates, reusable fields, and institution/academic-group form assignments.

## Open Decisions (§12)
- Still open before later slices: photo specs & group link caps (Slice 4), return-to-parent vs. school-only & export layout ownership (Slice 5/6), retention/deletion policy & email/SMS provider.

## Change Log
- **2026-12-22 (Slice 1):** Scaffolded Next.js/Prisma/Postgres (5433), implemented auth/RBAC/org/admin APIs & UI, migrated & seeded DB.
- **2026-12-22 (Slice 2):** Installed `exceljs`, added Student/Enrollment/StudentFieldChange/ImportProfile/ImportBatch/ImportRow models, implemented parser/reconciliation engine, student & import APIs, and `/admin/institutions/[institutionId]/students` UI. Verified `typecheck`, `test` (13/13), `lint`, and `build`.
