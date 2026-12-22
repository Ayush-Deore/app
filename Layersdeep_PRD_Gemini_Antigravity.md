# Layersdeep — Product Requirements and Build Brief

**Version:** 1.1 · Refined baseline for Gemini in Google Antigravity  
**Status:** Proposed MVP baseline; business decisions listed in §14 remain open  
**Product:** Student data, information collection, verification, and ID card production export platform  
**Owner:** ID card manufacturer  
**Implementation partner:** Layersdeep

---

## 1. How to use this document

This document is the product source of truth for planning and implementation. Use it as persistent project context in Antigravity, alongside repository-specific `AGENTS.md`, `GEMINI.md`, or workspace rules.

### Instructions for the coding agent

1. **Inspect before changing.** Read the repository structure, existing code, package manifests, migrations, and project instructions before proposing implementation. Preserve established conventions unless they conflict with a requirement here.
2. **Plan in slices.** For work spanning multiple files or layers, first provide a brief implementation plan, affected areas, assumptions, and acceptance checks. Implement one coherent slice at a time.
3. **Do not build the whole product from this document in one pass.** This is a product baseline, not authorization to generate every module at once. Implement only the requested phase or task.
4. **Protect data and tenant boundaries.** Treat authorization and tenant scoping as server-side requirements on every read and write. Never rely on hidden UI controls or client-provided tenant IDs for security.
5. **Keep decisions explicit.** Do not silently invent business rules for the open items in §14. When blocked, list the smallest set of decisions needed and continue with independent work.
6. **Prefer working vertical slices.** A slice should include its data model, server-side rules, UI/API behavior, and automated checks where relevant. Avoid placeholder flows presented as complete functionality.
7. **Verify proportionally.** Run relevant lint, type checks, tests, migrations, and/or a browser walkthrough for the changed slice. Report exactly what ran and what did not. Never claim verification that did not happen.
8. **Surface changes clearly.** Summarize changed files, behavior, assumptions, verification results, and remaining risks. For UI work, include screenshots or a concise browser walkthrough when the environment supports it.
9. **Use safe defaults.** Do not expose real student data, secrets, or public photo URLs in examples, logs, screenshots, or fixtures. Use synthetic data.
10. **Ask before irreversible external actions.** Do not deploy, send messages, incur paid services, or alter production data without explicit authorization.

### Suggested Antigravity workflow

For each requested feature, use this sequence:

1. Read project instructions and inspect relevant code.
2. State the feature scope and acceptance criteria from this PRD.
3. Identify dependencies and unanswered decisions.
4. Present a short plan for cross-cutting changes.
5. Implement the smallest complete slice.
6. Run relevant checks and inspect the resulting UI or API behavior.
7. Report evidence, limitations, and next dependency.

---

## 2. Product summary

Layersdeep is a multi-tenant web platform for an ID card manufacturer and its intermediary clients to manage institutions, student rosters, configurable data collection, review workflows, and production-ready Excel/photo exports.

Institutions may already have a roster from an ERP or spreadsheet, or may need to collect student information from parents or students. Authorized school staff review submissions; manufacturer staff perform final production review. The system retains versioned forms, source data, change history, and audit events so that records can be reconciled and exports can be traced.

### Product objectives

- Replace manual spreadsheet and messaging-based collection with tracked workflows.
- Support both roster-based collection and new student registration.
- Import Excel/CSV files, including ERP exports, with mapping, validation, preview, and reconciliation.
- Let manufacturer staff create versioned form templates without developer intervention.
- Give each administrative user access only to their authorized organizational scope.
- Let institutions review and correct submissions before manufacturer approval.
- Produce repeatable Excel exports and associated private photograph packages.

### Out of scope for the MVP

- Direct ERP API or database synchronization.
- ID card design, printing, dispatch, or payment processing.
- A general-purpose school information system.
- Public student directory or publicly accessible photographs.
- Automated merging or deletion of student records during import.
- Multiple manufacturer ownership of one institution, unless confirmed as a requirement.

---

## 3. Scope and baseline targets

The original proposal contained conflicting volume figures. Use the following planning baseline until a realistic workload profile is confirmed:

- **Capacity objective:** design for at least **70,000 student records per academic cycle** across the platform.
- **Initial acceptance dataset:** demonstrate reliable import/export and workflow on at least **10,000 records**, with a documented load test plan for the 70,000-record objective.
- **Availability objective:** 99.5% monthly uptime after production launch, subject to hosting and operational design.
- **Public portal:** mobile-first responsive web experience.
- **Administrative application:** responsive desktop-first experience.
- **Primary outputs:** Excel workbook(s) and a matching photo package.
- **Hosting:** cloud-hosted; provider and deployment topology are not yet decided.

Do not interpret these targets as measured performance claims. Define concurrent-user, file-size, image-size, and export-time targets before capacity sign-off.

### Priority definitions

- **P0:** required for an MVP workflow to be considered complete.
- **P1:** valuable for launch but may follow the first usable release.
- **Future:** intentionally excluded from MVP implementation.

---

## 4. Users, organizations, and access model

### Organizational hierarchy

`Manufacturer → Intermediary Client → Institution → Academic Year → Class → Division → (optional) Section`

A client may manage multiple institutions. A client administrator and an institution administrator are separate identities and responsibilities. One administrator may have memberships in multiple authorized scopes.

### Roles

| Role | Typical scope and responsibilities |
|---|---|
| Platform Owner | Global manufacturer tenant; configuration, oversight, audit, and administration |
| Manufacturer Admin/Staff | Assigned manufacturer operations, client onboarding, templates, review, and production |
| Intermediary Client Admin | Assigned client and its institutions; institution setup and operations |
| Institution Admin/Staff | Assigned institution(s); roster, forms, reviews, and exports according to grants |
| Public Respondent | Token-scoped submission only; no account or general record browsing |

### Authorization requirements

Use role-based permissions combined with resource scope and explicit capabilities. Enforce permissions server-side on every operation. A changed URL, guessed identifier, or modified request must not grant access to another role, client, or institution.

Example capabilities include `student.view`, `student.import`, `student.edit`, `submission.review`, `submission.approve_school`, `submission.approve_manufacturer`, `form.publish`, `export.create`, and `audit.view`. Grant only the permissions needed for a task.

### Authentication requirements

| Requirement | Priority |
|---|---|
| Individual administrator accounts, invitation and activation | P0 |
| Secure password authentication and reset | P0 |
| Server-side role and scope authorization | P0 |
| Session expiry, revocation, suspension/reactivation | P0 |
| Owner MFA | P0 |
| MFA for all administrators | P1 |
| Login history and session/device visibility | P1 |

A common authentication service may serve role-specific dashboards. Separate dashboard routes are presentation choices; they are not security boundaries.

---

## 5. Core workflows

### 5.1 Roster-based collection

1. Institution staff upload a roster file.
2. System detects columns or lets the operator map them to known fields.
3. System validates and previews rows, reporting duplicates, invalid values, and potential matches.
4. Operator confirms an import policy and imports valid rows; invalid rows remain available in an error report.
5. Staff assign a published form version to an institution or academic group and create individual or group links.
6. Parent/student opens a valid link, reviews prefilled data where applicable, completes the form, uploads a photo, previews, and submits.
7. Institution staff review the information and photo; they approve or request corrections with a reason.
8. Manufacturer staff perform final review and approve eligible submissions.
9. Approved records are assigned to a production batch and exported with mapped columns and associated photos.

### 5.2 New-student registration

A group link can collect a new student when no roster entry exists. The submission may remain unassociated with a canonical student until institution staff validate it. The workflow must detect likely duplicates and require an explicit resolution; it must not silently create or merge identities based on a weak match.

### 5.3 Corrections and resubmission

A correction request identifies the fields or issue, records the actor and time, and returns the submission to the respondent through a secure link. A resubmission creates a new immutable revision and retains prior revisions. Approval applies to a specific revision and form/configuration version.

### 5.4 Import reconciliation

Re-imports compare incoming data to the canonical registry. Show additions, unchanged rows, changed values, conflicts, and unmatched rows. Never delete a student or overwrite verified values automatically. Require an explicit, auditable resolution policy for conflicts.

---

## 6. Functional requirements

### 6.1 Manufacturer dashboard and administration — P0

- View counts for clients, institutions, students, submissions by status, storage use, and recent administrative events.
- Filter operational views by client, institution, and academic year.
- Create, suspend, and reactivate clients and manufacturer administrators.
- Assign scoped permissions and form templates.
- View export history and audit events according to permission.
- Dashboard counts must be derived from authorized data and have clear definitions.

### 6.2 Client, institution, and academic setup — P0

- Create and manage clients, institutions, academic years, classes, divisions, and optional sections.
- Assign users to client or institution scopes.
- Assign forms to institutions and academic groups.
- Avoid hard-coded limits on class/division counts.
- Prevent cross-institution enrollment relationships.

### 6.3 Student registry and import manager — P0

- Upload `.xlsx` and `.csv` files, including ERP-generated exports.
- Detect columns; support manual mappings and saved institution-specific import profiles.
- Validate data and show a preview before committing.
- Support partial import of valid rows with downloadable row-level errors.
- Retain original source rows and import batch history for reconciliation.
- Detect duplicates and changes without silent merge, deletion, or verified-field overwrite.
- Record provenance for imported and manually changed values.
- Direct ERP integrations are Future.

### 6.4 Form templates and assignments — P0

- Manufacturer users create reusable master templates and reusable fields.
- Support text, number, date, dropdown, radio, checkbox, textarea, and image fields.
- Define requiredness, validation, visibility, ordering, and export mappings.
- Lock manufacturer-required fields and permissions.
- Allow permitted client-level labels/order/optional fields and institution assignments.
- Publish immutable, numbered versions. Editing a published template creates a new version.
- Each assignment configuration is versioned. Every submission records the exact template and assignment versions used.
- Historical submissions remain readable after later publication.

### 6.5 Submission links and public portal — P0

- Create individual student links and group registration links.
- Support QR code generation, expiry, revocation, and status tracking.
- Store only a non-reversible token hash where feasible; validate tokens server-side.
- Public portal requires no account, is mobile responsive, validates fields, supports photo upload, shows a review preview, and confirms successful submission.
- Prefill only data associated with the valid token; do not expose other student or household records.
- Prevent replay after revocation/expiry and apply a documented resubmission policy.

### 6.6 Review and approval — P0

Required states: `draft` (if applicable), `submitted`, `school_review`, `correction_requested`, `school_approved`, `manufacturer_review`, `manufacturer_approved`, `rejected` (if business policy supports it), and `production_locked`.

- State transitions must be explicit, authorized, and logged.
- Institution review can approve or request corrections.
- Manufacturer review can approve for production or return for correction according to a defined transition policy.
- Store actor, timestamp, decision, comments/reason, and revision reviewed.
- Only manufacturer-approved submissions can enter a production batch.

### 6.7 Production batches and exports — P0

- Create batches scoped to institution and academic year.
- Include only eligible approved records and prevent accidental duplicate batch inclusion unless explicitly supported.
- Export institution-wise, class-wise, division-wise, and filtered data.
- Apply configurable export column order and mappings.
- Generate Excel output and a photo ZIP package with stable student identifiers and a manifest linking rows to image filenames.
- Run large exports as background jobs; show status and failure details.
- Record requester, filters, time, result, and download permissions.
- Use short-lived authorized downloads for private export files.

### 6.8 Audit and notifications — P0 baseline

Audit critical authentication, permission, import, data-change, submission, approval, batch, and export actions. Logs should identify actor, scope, entity, action, timestamp, and relevant safe metadata. Do not put secrets or unnecessary personal data in logs.

Notifications may use in-app status and email for invitations, correction requests, and completion where configured. Email provider and delivery policy remain implementation decisions.

---

## 7. Data and architecture baseline

### Recommended architecture

Use a modular monolith with a web application and a background worker when large imports/exports need asynchronous processing. Keep module boundaries clear: identity/access, organizations, registry/imports, forms, submissions/media, approvals/production, exports, audit/notifications.

### Proposed stack (subject to repository and deployment constraints)

| Area | Proposal |
|---|---|
| Web | Next.js + TypeScript |
| UI | Tailwind CSS + shadcn/ui |
| Forms/validation | React Hook Form + Zod |
| Database | PostgreSQL |
| ORM | Prisma |
| Authentication | Auth.js or equivalent secure service |
| Private file storage | S3-compatible object storage |
| Spreadsheet processing | ExcelJS or a validated equivalent |
| Background jobs | Redis + BullMQ or managed equivalent |
| Monitoring | Structured application logs and error monitoring |

Do not add a service or dependency solely because it appears in this proposal. Confirm the existing repository, hosting environment, operational skills, and workload before locking choices.

### Logical data domains

1. **Identity/access:** users, roles, permissions, role-permission grants, scoped memberships, sessions, login events.
2. **Organizations:** clients, institutions, academic years, classes, divisions, sections.
3. **Registry:** students, enrollments, external identifiers, sources/provenance, field-level or record-level change history.
4. **Imports:** source systems, import profiles/mappings, batches, raw rows, validation results, conflicts.
5. **Forms:** templates, immutable versions, assignments, assignment versions/configuration, field permission rules.
6. **Submissions/media:** submission links, submissions, immutable revisions, private media assets, events.
7. **Approvals/production:** approval decisions/events, production batches, batch records.
8. **Exports/audit:** export jobs/files, audit logs, notifications.

Use relational columns for stable, frequently queried identity, scope, status, and lifecycle fields. JSON/JSONB is suitable for versioned form schemas, answers, raw imported rows, and filters when validation and access controls are explicit.

### Required integrity rules

- A student has a system-generated stable ID. Admission number is an optional external identifier with institution-defined scope; do not assume it is globally unique.
- Student identity is distinct from academic-year enrollment.
- A student, enrollment, class, and institution must share a valid organization scope.
- Published form versions are immutable.
- Every submission/revision references the exact published form and assignment configuration used.
- A revoked or expired submission token cannot be accepted.
- Production batches contain only manufacturer-approved revisions.
- Original import source rows remain traceable for reconciliation.
- Every query and mutation enforces tenant scope; database row-level security may be used as defense in depth, not as a substitute for correct application authorization.
- Define foreign keys, uniqueness, deletion/retention behavior, and transaction boundaries before migrations.

### Initial indexing guidance

Index tenant/scope IDs with frequently filtered status or time fields, plus token hashes, enrollment lookup keys, and audit actor/time. Add JSON indexes only for demonstrated query needs. Confirm indexes using expected queries and data volume rather than indexing all configurable answers.

---

## 8. Security, privacy, and operations

- Use TLS in transit, encryption at rest through managed infrastructure, secure password hashing, and protected secret storage.
- Enforce least privilege and tenant scoping on all APIs and background jobs.
- Store photographs and exports in private storage. Issue short-lived signed URLs after authorization.
- Validate file content, MIME type, size, and image dimensions; consider malware scanning where supported.
- Prevent cross-tenant leakage through IDs, search, exports, logs, caches, and background jobs.
- Revoke active sessions when an administrator is suspended or access is removed.
- Back up data and document restore procedures; test restoration before production readiness.
- Establish retention, deletion, consent, privacy notice, and controller/processor responsibilities before production. Because the product processes children’s personal data and the proposal references India, obtain qualified review of applicable privacy obligations, including the DPDP framework and rules in force at launch. This PRD does not determine legal compliance.

### Non-functional requirements

| Area | Baseline requirement |
|---|---|
| Availability | 99.5% monthly target after launch |
| Scale | 70,000+ student records per academic cycle; validate with representative load tests |
| Integrity | Transactional import commit and submission revision handling |
| Responsiveness | Mobile-first respondent portal; responsive admin experience |
| Exports | Background processing for large jobs, with observable status and retry behavior |
| Isolation | No cross-client or cross-institution access |
| Recovery | Automated backups and tested restore process |
| Observability | Structured logs, error reporting, operational job visibility |
| Accessibility | Keyboard-operable forms and clear validation/error feedback |

---

## 9. MVP release sequence

The three releases below are delivery slices. The first end-to-end MVP is complete only when all three required workflows operate together.

### Release 1 — Operational foundation

- Authentication, scoped roles, and account lifecycle.
- Client/institution/academic hierarchy.
- Student registry.
- Excel/CSV upload, mapping, validation, preview, partial import, history, and reconciliation basics.

### Release 2 — Data collection and school review

- Versioned form templates and assignments.
- Individual and group links, token lifecycle, and QR codes.
- Public submission portal and private photo upload.
- Revision history, correction requests, and institution approval.

### Release 3 — Manufacturer production workflow

- Manufacturer final review and approval.
- Production batches.
- Excel and photo package exports, manifests, and export history.
- Audit coverage, operational monitoring, security review, and performance validation.

Direct ERP APIs, advanced analytics, card-printing integrations, and multi-manufacturer ownership remain Future unless separately approved.

---

## 10. Acceptance scenarios

The MVP must demonstrate these scenarios using synthetic data:

1. Import a 1,000-row school file: valid rows commit, invalid rows are downloadable with useful row-level reasons, and no silent merges occur.
2. Re-import an updated file: additions, unchanged rows, conflicts, and changed values are shown; verified data is not silently overwritten.
3. Create a group link for a school without a roster: respondent can submit a new student, and the submission awaits school validation/association.
4. Submit through an individual link: submission is associated with only the intended student and assignment version.
5. Resubmit after correction: prior revision remains available and review refers to the correct revision.
6. School approval moves an eligible submission to manufacturer review.
7. Manufacturer approval makes the reviewed revision eligible for a production batch.
8. Export a school batch: workbook fields and photo manifest align, all files are authorized, and export activity is recorded.
9. An administrator attempts access to another client/institution by changing a URL or request ID: server denies access and records the security-relevant event where appropriate.
10. Suspending an administrator revokes existing sessions and blocks subsequent requests.
11. A published form version remains unchanged after a newer version is published; old submissions still render against their historical version.
12. An expired or revoked link cannot create a submission.

---

## 11. Engineering deliverables and definition of done

Build these only when the corresponding implementation task is requested:

1. **Repository assessment and architecture decision record:** current stack, constraints, risks, and confirmed decisions.
2. **Detailed data model:** ERD, Prisma schema/migrations, constraints, deletion behavior, and indexes.
3. **API and authorization specification:** operations, request/response validation, scope checks, state transitions, and errors.
4. **UX blueprint:** manufacturer, client, institution, and public portal flows, including empty/error/loading states.
5. **Prioritized backlog:** epics, vertical-slice stories, dependencies, and acceptance criteria.
6. **Implementation:** usable workflows, not disconnected mock screens.
7. **Verification evidence:** relevant automated checks plus browser/manual walkthrough evidence for user-facing flows.
8. **Deployment readiness:** secrets, backups/restore, monitoring, retention policy, and operational runbook.

A feature is done when its acceptance criteria pass, authorization is enforced server-side, failures have clear handling, relevant checks are run, and the implementation summary states evidence and known limitations.

---

## 12. Decisions to confirm before freezing implementation

Treat these as open decisions. Use a documented assumption only when a task can proceed without deciding them.

| Decision | Why it matters |
|---|---|
| Does one institution ever work with multiple manufacturers? | Tenant ownership and data-sharing boundaries |
| Is each client allowed to customize export layouts, or are layouts manufacturer-controlled? | Export mapping and permissions |
| What photo size, format, crop/background, and naming requirements apply? | Upload validation and production exports |
| How are admission numbers scoped and reused across years? | Matching and uniqueness constraints |
| What is the retention/deletion policy for rejected, inactive, or graduated students? | Privacy and data lifecycle |
| Which roles can edit roster data after school/manufacturer approval? | Locking and audit behavior |
| Can manufacturer review return submissions directly to parents, or only to the school? | State machine and notifications |
| Are shared group links reusable, rate-limited, or capped? | Abuse prevention and intake behavior |
| Which email/SMS provider and notification events are required? | Delivery integration and cost |
| What peak concurrent submissions, file sizes, photo limits, and export-time targets should be supported? | Capacity and infrastructure |
| Which hosting/cloud provider and operating region are required? | Deployment, residency, and service selection |
| What sample ERP files, production workbook, card layout, and existing collection form define compatibility? | Mapping and acceptance fixtures |

Before database migrations are frozen, resolve the decisions that affect identity, scope, workflow state, exports, and retention.

---

## 13. First implementation task for Gemini

When asked to start implementation, do **not** immediately build dashboards. First inspect the repository and return:

1. A concise inventory of the current stack and project conventions.
2. A gap analysis against this PRD.
3. The smallest useful vertical slice to implement next, with dependencies.
4. Any blocking decisions from §12, separated from assumptions that can safely be documented.
5. A short implementation plan and proposed verification steps.

The recommended first product slice is **organization scope + administrator membership + server-side authorization**, followed by the student registry/import workflow. The exact order may change if the repository already contains a sound foundation.

---

## 14. Source-of-truth notes

- This PRD supersedes informal architecture suggestions in earlier drafts where they conflict.
- The proposed stack is guidance, not a mandate; repository and deployment evidence take precedence.
- Targets in this document are planning requirements, not evidence of achieved performance or compliance.
- The user’s explicit task in Antigravity determines which deliverable to implement; this PRD defines product behavior and constraints.
