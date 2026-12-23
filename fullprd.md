Layersdeep — Product Requirements Document
PRD v1.0 · Proposed baseline
MVP specification
Student Data & ID Card Operations Platform
A multi-tenant platform for managing institutional student data, configurable information collection, secure submissions, data verification and ID card production exports.
Attribute	Specification
Product owner	ID card manufacturer
Software developer	Layersdeep
Primary customers	Schools and intermediary clients
End users	Parents / students
Target volume	10,000+ records per cycle
Primary platform	Web application
Public interface	Mobile-first
Data output	Excel + photographs
Deployment	Cloud-hosted
1. Product objectives
The platform must:
•	Eliminate manual student-data collection through spreadsheets and messaging.
•	Support schools with and without existing student databases.
•	Accept standardized Excel/CSV and ERP exports.
•	Provide configurable forms without requiring developer intervention.
•	Maintain a centralized student registry.
•	Provide secure access to each administrative level.
•	Allow schools to verify submissions.
•	Allow manufacturers to perform final production approval.
•	Generate standardized Excel sheets and associated photograph packages.
Success criteria
These are proposed initial acceptance targets, not measured performance claims.
Metric	Target
Student records	10,000+ per academic cycle
Import success	Valid records imported with complete error reporting
Duplicate handling	No silent duplicate merges
Data isolation	Zero cross-client access
Export completeness	All approved records and mapped fields included
Historical integrity	Previous form versions remain readable
Administrative traceability	All critical actions logged
2. User roles and authentication
The requirement for authentication at every admin level should be implemented as a proper authorization system, rather than simply creating different login pages.
I propose the following hierarchy.
•	Platform Owner
•	Manufacturer Owner Dashboard
•	Manufacturer Admin / Staff
•	Client onboarding · Templates · Production
•	Intermediary Client Admin
•	Institution management · Client operations
•	Institution Admin / Staff
•	School · Academic hierarchy · Students · Reviews
•	Public Respondent
•	Secure link-based form submission
An important detail: the intermediary client admin and institution admin need not be the same person. Some intermediaries may manage ten schools and appoint separate administrators for each.
Authentication requirements
Requirement	Priority
Individual admin accounts	P0
Secure password authentication	P0
Role and scope-based permissions	P0
Password reset	P0
Admin invitation and account activation	P0
Session expiry and revocation	P0
Login history	P1
Multi-factor authentication for owner	P1
MFA for all administrators	P1
Account suspension and reactivation	P0
I recommend a common authentication service with role-specific dashboards.
An administrator should not be able to access another level simply by modifying a URL.
For instance:
/manufacturer/dashboard
/client/dashboard
/institution/dashboard
These are different interfaces, but the security must be enforced server-side.
Authorization model
Use RBAC combined with resource-level permissions.
RBAC = Role-Based Access Control.
For example, an institution staff member might have:
•	students.view
•	students.import
•	submissions.view
•	submissions.review
But not:
•	clients.create
•	forms.publish
•	production.approve
•	exports.all_clients
This gives the manufacturer flexibility when assigning responsibilities.
3. Functional requirements by module
I would formalize the product into ten modules.
Module 1 — Manufacturer Owner Dashboard
P0 · Core module
The owner dashboard is the command centre of the business.
Dashboard metrics:
•	Total intermediary clients.
•	Total institutions.
•	Total registered students.
•	Total submissions.
•	Pending submissions.
•	Corrections requested.
•	Approved records.
•	Production-ready records.
•	Storage utilization.
•	Recent administrative activity.
Owner operations:
•	Create and deactivate clients.
•	Create manufacturer administrators.
•	Assign administrative permissions.
•	Create form templates.
•	Assign templates to clients.
•	Monitor all client activity.
•	Review export history.
•	Access audit logs.
•	Manage system configuration.
The owner should have a consolidated view with filters for client, institution and academic year.
Module 2 — Client Management
P0
Manufacturer admins can:
•	Create intermediary client accounts.
•	Assign client administrators.
•	Associate multiple institutions.
•	Assign form presets.
•	Configure client-level permissions.
•	Suspend client access.
•	View client-specific analytics.
Module 3 — Institution and Academic Management
P0
Client administrators can:
•	Create institutions.
•	Manage academic years.
•	Create classes.
•	Create divisions.
•	Create sections, if required.
•	Assign institution administrators.
•	Manage student rosters.
•	Assign forms to academic groups.
Module 4 — Student Registry and Import Manager
P0
This is one of the most important modules.
Supported data ingestion:
Source	MVP support
Excel	Yes
CSV	Yes
ERP-generated Excel	Yes
ERP-generated CSV	Yes
Repeated file imports	Yes
Direct ERP API synchronization	Future phase
Direct database connections	Not in MVP
Functional requirements:
•	File upload.
•	Automatic column detection.
•	Manual column mapping.
•	Saved import profiles.
•	Data validation.
•	Duplicate detection.
•	Preview before import.
•	Partial import of valid rows.
•	Downloadable error reports.
•	Import history.
•	Change detection on subsequent imports.
Import safety rule: A new import must never automatically delete students or overwrite verified information without a defined reconciliation process.
Module 5 — Dynamic Form Builder
P0
Manufacturer capabilities:
•	Create master templates.
•	Configure reusable fields.
•	Configure field types and validation.
•	Lock mandatory fields.
•	Define field visibility.
•	Configure export column mappings.
•	Publish versioned templates.
Client capabilities:
•	Customize permitted labels.
•	Change permitted field ordering.
•	Configure permitted optional fields.
•	Enable/disable permitted fields.
•	Assign forms to institutions and academic groups.
Form field types for the initial release:
Type	Example
Text	Student name
Number	Admission number
Date	Date of birth
Dropdown	Blood group
Radio	Gender
Checkbox	Consent
Textarea	Address
Image	Student photograph
Module 6 — Submission Link Management
P0
The platform must support:
•	Individual student links.
•	Shared group links.
•	QR code generation.
•	Link expiration.
•	Link revocation.
•	Submission status tracking.
•	Resubmission after corrections.
•	Secure token validation.
Module 7 — Public Form Portal
P0
The public-facing portal should:
•	Work without account creation.
•	Be mobile responsive.
•	Display the appropriate form version.
•	Prepopulate known student information.
•	Validate inputs.
•	Support image uploads.
•	Display a submission preview.
•	Provide confirmation after submission.
Module 8 — Verification and Approval
P0
Two-stage workflow:
Parent / Student submits information
School / Client Review
Verify details, photograph and academic association
Correction
Return to parent
School approval
Forward to manufacturer
Manufacturer Final Review
Production data validation and final approval
Locked for Production

Module 9 — Export Management
P0
•	Institution-wise exports.
•	Class-wise exports.
•	Division-wise exports.
•	Custom filtered exports.
•	Configurable column ordering.
•	Excel generation.
•	Photograph ZIP packaging.
•	Export history.
•	Download permissions.
•	Production batch identification.
Module 10 — Security and Audit
P0
•	Administrative login history.
•	Data modification history.
•	Submission revision history.
•	Export activity logs.
•	Permission change logs.
•	Restricted photograph access.
•	Secure file upload.
•	Data backup and recovery.
4. Database architecture — proposed final design
Now we can move from conceptual entities to a proper relational model.
My recommendation is PostgreSQL + Prisma, with structured relational records and JSONB for configurable form data.
I would organize the database into eight domains.
Domain A — Authentication and access control
Table	Responsibility
users	All authenticated administrators
roles	Platform Owner, Manufacturer Admin, Client Admin, etc.
permissions	Individual system capabilities
role_permissions	Maps permissions to roles
user_memberships	Associates users with organizations
user_sessions	Session tracking and revocation
login_events	Authentication activity
A user should be able to belong to more than one organizational scope where permitted.
For example, one staff member might manage two institutions without requiring two separate login accounts.
Domain B — Organizational hierarchy
Table	Important fields
clients	id, name, status
institutions	id, client_id, name, code
academic_years	id, institution_id, year, status
classes	id, institution_id, academic_year_id, name
divisions	id, class_id, name
sections	id, division_id, name
We should not hardcode a specific number of divisions or classes.
The hierarchy must be flexible enough for different educational institutions.
Domain C — Student registry
This is our canonical data layer.
Table	Important fields
students	id, institution_id, internal_student_code, status
student_enrollments	id, student_id, academic_year_id, class_id, division_id, section_id
student_external_identifiers	id, student_id, source_system_id, external_id
student_data_sources	id, student_id, source_type, source_record_id
student_change_history	id, student_id, old_values, new_values, changed_by
A few important decisions:
•	Every student receives a system-generated UUID.
•	Admission number is an optional external identifier.
•	Admission numbers can be scoped to an academic year if the institution requires it.
•	Student identity is separate from class enrollment.
•	Students can be promoted to another class without creating duplicate student identities.
•	Every imported or manually changed record has traceable provenance.
Domain D — Import and ERP integration
Table	Important fields
source_systems	id, institution_id, name, type
import_profiles	id, institution_id, source_system_id, name
import_column_mappings	id, profile_id, source_column, target_field
import_batches	id, profile_id, uploaded_by, status
import_rows	id, batch_id, row_number, raw_data, validation_status
import_conflicts	id, batch_id, student_id, field_key, conflict_data
integration_connections	id, institution_id, provider, configuration_ref, status
sync_runs	id, connection_id, status, started_at, completed_at
integration_connections and sync_runs establish the future foundation for API-based ERP synchronization.
For the MVP, these can remain inactive; file imports will do the actual work.
Important: Credentials for future ERP connections must be stored encrypted in a secrets-management system, not in ordinary JSON configuration fields.
Domain E — Form builder and configuration
Table	Important fields
form_templates	id, manufacturer_id, name, status
form_versions	id, template_id, version_number, schema_json
form_assignments	id, client_id, institution_id, version_id
form_assignment_versions	id, assignment_id, config_json, version_number
form_field_permissions	id, template_id, field_key, permission_rules
The distinction between master template and assignment configuration is important.
For example:
•	Manufacturer creates School ID v1.
•	Manufacturer assigns it to ABC School.
•	ABC School customizes permitted labels and optional fields.
•	A new assignment configuration is published.
•	Historical submissions retain the configuration version used when they were created.
The master template remains untouched.
Domain F — Submission and media
Table	Important fields
submission_links	id, assignment_id, student_id, token_hash, expires_at
submissions	id, student_id, assignment_id, status, submitted_at
submission_revisions	id, submission_id, revision_number, answers_json
media_assets	id, submission_id, storage_key, mime_type, size
submission_events	id, submission_id, event_type, actor_id, timestamp
For fresh registrations, a submission may initially exist without a student_id. Once validated, the system creates or matches the student and associates the submission.
This is preferable to forcing an incomplete student record into the registry immediately.
Domain G — Approvals and production
Table	Important fields
approval_records	id, submission_id, stage, decision, reviewed_by
approval_events	id, approval_id, action, comments
production_batches	id, institution_id, academic_year_id, status
production_batch_records	id, batch_id, student_id, submission_id
Production batches are a useful addition even if actual card printing is outside V1.
They allow the manufacturer to group approved records into specific manufacturing runs.
Domain H — Exports and audit
Table	Important fields
export_jobs	id, requested_by, filters_json, status
export_files	id, job_id, storage_key, expires_at
audit_logs	id, actor_id, action, entity_type, entity_id
notifications	id, recipient_id, type, status
5. Complete entity relationship model
Here's the relationship structure I'd use as our first ERD baseline.
This is the logical ERD. Before writing Prisma migrations, we'll still need to specify exact foreign keys, unique constraints, deletion policies and optional relationships.
Important database constraints
I would establish these from the start:
1.	One admission number cannot identify two students within the same configured institution and academic-year scope.
2.	A form version cannot be edited after publication.
3.	A submission must reference the form assignment and configuration version used.
4.	A student enrollment must belong to the same institution as its student and academic year.
5.	A production batch cannot contain an unapproved submission.
6.	An import must retain its original source data for reconciliation.
7.	A revoked submission link must never be accepted again.
8.	Client-owned data must always be scoped to the correct client.
Recommended indexing
At minimum:
•	students(institution_id, internal_student_code)
•	student_enrollments(student_id, academic_year_id)
•	student_enrollments(class_id, division_id)
•	submissions(assignment_id, status)
•	submissions(student_id, submitted_at)
•	import_batches(institution_id, created_at)
•	submission_links(token_hash)
•	audit_logs(actor_id, created_at)
•	export_jobs(requested_by, status)
For JSONB answers, we should add indexes only for fields that need frequent searching or filtering, rather than indexing every arbitrary form field.
6. Final system architecture
Layersdeep platform architecture
User interfaces
Admin application
Public form portal
Next.js · TypeScript · Responsive UI
API and application services
Authentication · Authorization · Business logic · Validation
Organization
Student Registry
Import Engine
Form Engine
Submission Engine
Approval Engine
Export Engine
Audit Engine
PostgreSQL
Prisma ORM · JSONB
Object Storage
Private files · Photos
Background Processing
Redis · BullMQ · Imports · Excel · ZIP exports
Final technology selection
Component	Recommendation
Frontend	Next.js + TypeScript
Styling	Tailwind CSS + shadcn/ui
Form engine	React Hook Form + Zod
Database	PostgreSQL
ORM	Prisma
Authentication	Auth.js or equivalent secure authentication
File storage	S3-compatible storage
Spreadsheet parsing	ExcelJS
Spreadsheet generation	ExcelJS
Background jobs	Redis + BullMQ
Deployment	Managed application hosting
Monitoring	Application error monitoring and structured logs
I would keep the application as a modular monolith with a separate background worker when necessary.
That is sufficient for our anticipated workload and substantially easier to develop, deploy and maintain than a microservice architecture.
7. Security architecture
The manufacturer explicitly mentioned data security. I would treat this as a product requirement, not a final deployment checklist.
There are five layers to implement.
Layer	Implementation
Authentication	Secure sessions, password hashing, account revocation
Authorization	RBAC + organisation-level access restrictions
Database	Tenant isolation, PostgreSQL RLS where appropriate
File storage	Private buckets, signed URLs, file validation
Audit	Login, modification, approval and export logs
Specific security rules
1. Data isolation
A client can access only its own institutions and records. An institution administrator can access only their assigned institution.
2. Photograph security
•	No publicly accessible student photographs.
•	Signed, short-lived download URLs.
•	Validate file extensions, MIME types and actual file contents.
•	Restrict upload size and image dimensions.
•	Scan uploaded files where supported.
3. Sensitive data protection
•	Encrypt data in transit and at rest.
•	Restrict access to personally identifiable information.
•	Keep credentials and secrets outside source code.
•	Use database backups with tested restoration procedures.
•	Define data retention and deletion policies.
4. Administrative security
•	MFA for platform owner.
•	Session revocation after account suspension.
•	Audit all critical operations.
•	Prevent privilege escalation.
•	Require authorization for every sensitive API operation.
5. Student privacy
Since the platform processes children's personal data, the manufacturer should establish appropriate privacy notices, parental consent workflows where applicable, retention policies and contractual responsibilities under India's DPDP framework and applicable rules.
We should have the legal requirements reviewed before production deployment.
8. Non-functional requirements
These requirements are just as important as the visible features.
Requirement	Proposed target
Capacity	10,000+ students per cycle
Scalability	Support growth beyond initial volume
Responsive design	Mobile, tablet and desktop
Availability	Target 99.5% monthly uptime initially
Database integrity	Transactional imports and submissions
Export processing	Background processing for large exports
Security	No cross-tenant data exposure
Recovery	Automated backups and restoration testing
Maintainability	Modular, documented codebase
Observability	Centralized error and operational logs
We should load-test realistic concurrent submission scenarios rather than guessing the necessary server capacity.
9. Final MVP definition
I'd now divide the product into three release milestones.
Release 1 — Operational foundation
Essential
•	Manufacturer owner dashboard.
•	Manufacturer admin management.
•	Client onboarding.
•	Client and institution authentication.
•	School hierarchy.
•	Student registry.
•	Excel/CSV import.
•	ERP export import.
•	Column mapping and reconciliation.
Release 2 — Data collection
Core product
•	Dynamic form builder.
•	Form presets and versioning.
•	Client-level customization.
•	Individual and shared links.
•	Public submission portal.
•	Photograph uploads.
•	Submission tracking.
•	School-level verification.
Release 3 — Production operations
Operational completion
•	Manufacturer approval.
•	Production batches.
•	Excel exports.
•	Photograph ZIP packages.
•	Audit logs.
•	Export history.
•	Performance and security testing.
I would make the complete workflow functional before attempting advanced ERP API integrations.
10. MVP acceptance scenarios
Before calling the product ready, we should be able to demonstrate these real-world scenarios:
Test	Expected result
School imports 1,000 students	Valid records imported and errors reported
School without a roster creates a group link	Parents can register new students
School imports an ERP export	Records mapped into the student registry
School imports an updated ERP export	Changes detected and conflicts presented
Parent submits an individual link	Submission associates with the correct student
Parent submits twice	Duplicate handling follows configured policy
School approves a submission	It moves to manufacturer review
Manufacturer approves it	Record becomes eligible for production
Manufacturer exports a school	Correct Excel and photograph package generated
Client attempts accessing another client	Access denied
Administrator account is suspended	Existing sessions are revoked
These should eventually become automated integration and end-to-end tests.
11. What remains to be confirmed with the manufacturer
We have established the core architecture, but a few business-specific details should be verified before freezing the implementation specification.
Question	Why it matters
Does the manufacturer handle multiple intermediaries?	Tenant and reporting structure
Can one institution work with multiple manufacturers?	Ownership and data-sharing model
Does the manufacturer need different Excel formats for different clients?	Export mapping architecture
Are photographs required to follow specific dimensions/backgrounds?	Media processing requirements
Does the manufacturer produce cards in batches?	Production workflow
Are student records retained across academic years?	Data lifecycle
Does the manufacturer need a separate staff review team?	Permission design
My recommendation is to get an actual sample Excel export, a sample ERP file, a blank ID card design and an existing school collection form before finalizing these details.
12. The development plan from here
We have completed the conceptual architecture and established the proposed PRD baseline.
I would now stop adding features temporarily and move into engineering documentation.
Next engineering deliverables
1.	Established
Product requirements baseline
Roles, modules, workflows, MVP and non-functional requirements.
2.	Next
Detailed database ERD
Exact table definitions, relationships, constraints, indexes and Prisma models.
3.	API specification
Endpoints, request/response structures, validation and authorization.
4.	UI/UX blueprint
Manufacturer dashboard, client dashboard, institution dashboard, form builder and public portal.
5.	Development backlog
Epics, stories, dependencies and acceptance criteria.
6.	Implementation and deployment
Repository setup, database migrations, development, testing and production deployment.
My recommendation: build the database before the dashboards
The biggest technical risks in this project are not the UI or even the dynamic form builder.
They are:
1.	Maintaining student identity across imports and academic years.
2.	Handling different ERP schemas without corrupting existing data.
3.	Supporting configurable forms without breaking historical submissions.
4.	Maintaining strict client-level data isolation.
5.	Producing reliable manufacturing exports.
If we solve these correctly, the rest of the application becomes much more straightforward.
I suggest our next step be the detailed PostgreSQL ERD and Prisma schema. We'll define every table, field, data type, foreign key, unique constraint, index and relationship, and make sure the architecture is implementation-ready before we begin frontend development.
This is the foundation I'd want Layersdeep to deliver to its first serious software client: a system that is maintainable, secure and capable of growing beyond the initial 10,000-record requirement.

