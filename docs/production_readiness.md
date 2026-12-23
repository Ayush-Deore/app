# Layersdeep — Production Readiness & 70k Load-Test Plan

## 1. Capacity & 70,000-Record Load-Test Plan (PRD §3 & §8)
- **Baseline:** In-process reconciliation & export packaging (`pnpm benchmark:10k`) validates 10,000 synthetic records.
- **70,000-Record Load Test Topology:**
  1. Provision staging PostgreSQL 16 (with connection pooling / PgBouncer) + Redis + S3-compatible object storage.
  2. Seed 70,000 synthetic students across 50 institutions (~1,400 students each) and 10 intermediary clients.
  3. **Import Stress:** Concurrent `.xlsx` uploads (2,000–5,000 rows/file) measuring P95 preview latency (< 3s) and transactional commit time (< 5s).
  4. **Public Portal Stress:** Simulate 200 concurrent parents submitting `/submit/[token]` + 2 MB JPEG uploads; verify DB connection pool stability and zero token replay races.
  5. **Export Stress:** Enqueue 5,000-row batch exports with 2 MB photos (~10 GB raw photos) via background worker; verify streaming ZIP generation without exceeding worker memory limits.

## 2. Infrastructure Cutover Checklist
- **Private Object Storage (`src/lib/storage/privateStorage.ts`):**
  - Replace the dev `./storage/private` filesystem adapter with an S3-compatible `PrivateStorageAdapter` (`@aws-sdk/client-s3`), keeping all buckets private (no public ACLs) and serving downloads via short-lived signed URLs or authenticated streaming.
- **Background Jobs (Redis + BullMQ):**
  - Move `POST /api/institutions/[institutionId]/imports/preview` (files > 2,000 rows) and `POST /api/institutions/[institutionId]/exports` into a BullMQ worker so HTTP requests enqueue `ExportJob` (`QUEUED`) and return `202 Accepted`.
- **Rate Limiting:**
  - Add Redis-backed rate limiting on `POST /api/auth/login`, `GET/POST /api/public/submissions/[token]`, and `POST /api/public/submissions/[token]/media`.
- **Notifications (§6.8):**
  - Wire the confirmed email/SMS provider (Resend/SES/MSG91) to send admin invitations, parent correction links, and export-ready alerts.

## 3. Security, Backups & DPDP Privacy Compliance (§8)
- **TLS & Secrets:** Enforce HTTPS/TLS 1.2+ at load balancer; store `DATABASE_URL`, `SESSION_SECRET`, and S3 credentials in managed secrets manager.
- **Owner MFA:** Platform Owner (`owner@layersdeep.local`) must enroll TOTP MFA via `/admin` -> **Enable Authenticator MFA** before production launch.
- **Database Backups & Restore Drill:** Enable automated daily PostgreSQL snapshots + WAL archiving; execute a documented restore drill to a staging DB before go-live.
- **DPDP Act (India) Readiness:** Obtain legal sign-off on privacy notice, parental consent checkbox wording in master form templates, controller/processor agreements with schools/clients, and retention/deletion schedules for graduated or rejected student records.
