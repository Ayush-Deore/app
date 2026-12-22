# Slice 4a — Updates & Changes to Slice 4

> List requested updates, fixes, and adjustments to Slice 4 (**Submission Links, QR Codes, Public Portal & Private Photo Upload**) below. Once complete, I will turn this into an implementation plan and apply the changes.

## Current Slice 4 Baseline (for reference)
- **Links & QR (`/admin/institutions/[institutionId]/links`):**
  - `INDIVIDUAL` (prefilled, default cap `1`) and `GROUP` (new-student registration, default cap `500`) links.
  - SHA-256 `tokenHash` stored; raw URL & QR SVG returned once on creation.
  - Default `expiresInDays = 30`; explicit revocation supported.
- **Public Portal (`/submit/[token]`):**
  - Mobile-first, no account required, renders all 8 field types from frozen `effectiveFields`.
  - Shows prefill for `INDIVIDUAL` only (`GROUP` starts empty).
  - Review-before-submit screen + confirmation receipt (`submissionId`, `revisionNumber`).
- **Private Photos (`src/lib/submissions/media.ts`, `src/lib/storage/privateStorage.ts`):**
  - Formats: JPEG, PNG, WebP (magic-byte verified), max `5 MB`.
  - Stored locally under `./storage/private/<institutionId>/<uuid>.<ext>`.
  - Admin read endpoint: `/api/institutions/[institutionId]/media/[mediaId]`.

---

## Requested Changes
<!-- List your changes below (UI, validation, photo rules, QR/link behavior, bugs, etc.) -->

1. there should be two ways to input user data
    1. unique link is sent to each student basis a names, contact csv, and then the student fills the form
    2. exisiting school roster with all data included
   
2. data collected in the forms is not stored anywhere so far, create a system for it
3. photos must be capped at 2mb

## Notes / Constraints / Open Decisions (§12)
<!-- Optional: photo dimensions/crop/naming, rate limits, expiry rules, branding, etc. -->
- 

## Acceptance Criteria
<!-- Optional: how you want to verify these changes -->
- 

