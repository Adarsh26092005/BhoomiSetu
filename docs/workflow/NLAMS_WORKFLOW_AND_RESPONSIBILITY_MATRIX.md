# NLAMS: Workflow, Responsibility Matrix and Access-Control Audit

**Status:** Phase A and the core of Phase B are implemented in code and tested against `nlams_test` (see "Implementation status"). Nothing is committed, and `nlams_db` is unchanged. The rest of Part C onwards is still a proposal.
**Date:** 2026-12-11
**Scope:** Deliverables 1–11 of the "Complete Government Land Acquisition Workflow" brief.

**How to read this document**

- **Part A** is what the code does today. It was verified by reading the source, not taken from older documents.
- **Parts B–H** are the proposed design.
- **Part I** lists the government-policy decisions that only you can make. Anything marked **[Q-n]** depends on one of those answers. Until it is answered, it is a placeholder, not a rule.

This document does not state any statutory timeline, designation or approval authority as fact. Where the RFCTLARR Act 2013 or another Act is mentioned, it is named as a candidate for you to confirm.

---

## Implementation status (updated 2026-12-11)

### Phase A: security fixes (done; nothing committed)

| Defect | Fix | Proof (`test/integration/workflow-security.int-spec.ts`, real `nlams_test` schema) |
|---|---|---|
| D1 Super Admin approves | Super Admin cannot change any lifecycle stage or decide any task (403). Administration and reassignment are unchanged. | "administrators take no operational decisions" |
| D2/D3 anyone senior or same-role acts | Only the **assigned officer** can complete, return or hold a task. Closed tasks return 409. While a stage has open tasks, only their holder can move the project, and the move closes that task. | 7 officers × complete / reject / move; LAO vs survey vs verifier |
| D4 routing outside jurisdiction | Routing goes to a project district office, else a state-level office of the project's state. No national or administrator fallback. The officer causing the move is never chosen. *Phase A:* if no officer existed, the project did not move (409). *Phase B:* the task is now **queued** unassigned instead, and nobody can act on it until an administrator assigns it. | Mysuru task queued; nobody can move the project |
| Reassignment | Administrator only, with a reason, to an active officer of the **same role** inside the project's jurisdiction, never the maker | 4 refusal cases |
| D6 levels taken over | DISTRICT / STATE / CENTRAL_APPROVAL can only be left (approved, rejected or held) by the District / State / Central officer respectively | 9 refusal cases + 2 allowed |
| D8 self-approval (task level) | Each routed task stores its maker (`metadata.makerId`). The maker cannot decide it, and routing never assigns it to them. | maker recorded on every task |
| New: create in a late stage | A project can only be created as DRAFT or SUBMITTED (400 otherwise). SUBMITTED is routed before anything is saved. | 3 late-stage attempts |
| D9 payment default | Column default `DISBURSED` → `PENDING` (migration) | insert without status → PENDING |
| D10 PII to PIA | PIA receives no landowner names, relationships, bank references or remarks (parcels, compensation, R&R). Shares and statuses stay visible. | PIA vs LAO on the same parcel |
| D11 audit editable | Database trigger refuses UPDATE / DELETE / TRUNCATE on `audit_logs` (migration) | update and delete both refused |
| Forged identity | Unknown body fields (`role`, `actorId`, `assignedOfficerId`) are rejected with 400; the actor always comes from the token | 2 cases |

The frontend now shows decision buttons only to the assigned officer, and **Reassign** only to administrators. The reassignment list offers only officers with the task's role.

**Migration** `prisma/migrations/20261211000000_phase_a_payment_default_audit_append_only` has been applied **only to `nlams_test`**. It has **not** been applied to `nlams_db`. Until it is, the payment default and the audit trigger do not protect the development database; every code-level fix already does.

**Not done in Phase A (and why)**

| Item | Reason |
|---|---|
| D5: government officers can still create projects for a PIA | Policy Q-16. The earlier design deliberately allowed it. |
| D7 in full: every stage driven by a task | Stages after DISTRICT_APPROVAL have no routed task yet. Deciding who holds them needs Q-3, Q-5, Q-6, Q-7 and Q-10 (Phase C). |
| Maker-checker on records (survey, ownership, compensation) | Those submission records do not exist yet (Phases D–E) |
| Which government roles see owner PII | Q-12 |
| One development-database task routed outside its jurisdiction (DEMO-MH-PRJ-005, Panvel → Thane LAO) | Left untouched: changing `nlams_db` needs your approval. An administrator can reassign it from the UI. |

### Phase B core: submissions, return for correction, task queue, timeline (done in code; nothing committed)

Decided nothing about Q-14 (who besides an administrator may reassign) or Q-16 (officers creating projects): both paths are unchanged.

| Feature | What the server now does | Proof (`test/integration/workflow-phase-b.int-spec.ts`, real `nlams_test`) |
|---|---|---|
| Submission tracking | Every entry into SUBMITTED creates a numbered **submission** (`project_submissions`): who submitted it, when, and a snapshot of the proposal and its document list as submitted. Earlier versions are never changed. `GET /projects/:id/submissions`; the project detail now carries `latestSubmission`. | version 1 recorded with snapshot; visible to the agency and officers in jurisdiction, 403 for another state's agency and LAO |
| Acceptance tracking | Leaving SUBMITTED records the decision on that version in the same database transaction as the stage change: **ACCEPTED** (moved on), **RETURNED** or **REJECTED**, with the deciding officer, time and remarks. A hold keeps the submission pending. | accepted by the LAO; rejected with reason; held submission stays pending |
| Submitted proposal is frozen | The agency cannot edit a proposal once it leaves DRAFT (403); it is corrected only after a return. Nobody can change a submitted project's state or districts (400), because that would move it away from its open tasks. | 2 agency edits refused; district and state changes refused |
| Return for correction | `POST /projects/:id/return-for-correction` with required remarks. Allowed only while SUBMITTED (not yet accepted), and only by the officer **holding the scrutiny task** (never its maker). The project goes back to DRAFT, the submission becomes RETURNED with the reason, the task closes, any other open task at that stage is closed, the agency is notified **with** the reason, and the audit log records it. Officers cannot send a project to DRAFT through a plain status change. | 14 roles refused (incl. both administrators, District, State, Central, Viewer, both PIAs, Maharashtra LAO); no reason → 400; return twice → 409; old task → 409 |
| Resubmission | The agency edits the draft and submits again: version 2, routed afresh to the scrutiny officer with the agency as maker; version 1 kept unchanged. | v1 RETURNED + v2 PENDING with corrected snapshot |
| DRAFT belongs to the agency | Only the project's own agency can take it back to DRAFT: from its own pause, or after a rejection (**Q-22**). Never while a submission awaits a decision (409). | officers 403; held submission 409 |
| Concurrent decisions | A stage change applies only if the project is still in the stage that was checked; a second simultaneous decision gets 409 and creates nothing. | two parallel accepts → one 200, one refused, one set of three tasks |
| Unassigned-task queue | If nobody of the required role serves the project's district or state, the task is created **without an officer** (`QUEUED`), and the administrators whose jurisdiction covers the project are notified. Nobody can decide the task or move its stage until it is assigned. `GET /workflow/queue` (administrators only, own jurisdiction). | queued; national and Karnataka admins notified, Maharashtra admin not; 5 roles refused to act |
| Assign from the queue | `POST /workflow/tasks/:id/assign`: administrator only, reason required, same checks as reassignment (same role, active, inside the project's jurisdiction, not the maker). A concurrent second assignment is refused (409). The SLA due date restarts at assignment. Reassignment of a queued task is refused (409). | 5 officers refused; no reason, wrong role, outside jurisdiction, other state's admin all refused; Karnataka admin assigns and the LAO then accepts |
| Queue privacy fix | A task with no officer can no longer match an empty officer or office in someone's scope. | Maharashtra LAO and PIA get 403 and don't see it in lists |
| Project timeline | `GET /projects/:id/timeline`: project registration and edits, every stage change, every submission and decision, and every task event (assigned, queued, assigned from queue, reassigned, completed, returned, closed), oldest first. The agency sees the events and the reason for a return, but not officers' internal task remarks. | officer and agency views; 403 for another state's agency, LAO and administrator |

**Screens (existing design kept):**
- The project page's audit-trail card now shows this timeline.
- The scrutiny officer's decision panel has a **Return for correction** button on a submitted proposal.
- A queued task reads "Unassigned: awaiting an administrator", and administrators get **Assign Officer**, which reuses the reassignment dialog and requires a reason.

**Migration** `prisma/migrations/20261211010000_phase_b_submissions_and_task_queue`: one new enum, one new table (`project_submissions`), and `workflow_tasks.assignedOfficerId` and `assignedOrgId` made nullable. It is additive, and no existing row changes. Applied **only to `nlams_test`**.

**Test harness change:** `nlams_test` is now built by replaying the real migration files in order (`0_init`, Phase A, Phase B), then compared with `schema.prisma`. Any difference fails the run. The SQL tested is exactly the SQL that would be applied to `nlams_db`. The Phase B suite also passes when run after `auth-lifecycle.int-spec.ts`. That suite deactivates the Maharashtra LAO and adds a second Bengaluru LAO; the full suite was run in both orders.

**Test results (2026-12-11):**

| Check | Result |
|---|---|
| API unit tests | 170 / 170 |
| API e2e tests (mocked database) | 48 / 48 |
| API integration tests (`nlams_test`) | 120 / 120 (82 earlier + 38 Phase B) |
| Migration replay vs `schema.prisma` | no drift |
| API type check and build | pass |
| Web type check and build | pass |
| Lint (API and web) | 0 errors; the warnings were already there before Phase A |

**Not done in Phase B (and why)**

| Item | Reason |
|---|---|
| Delegation, or reassignment by District or State officers | Q-14 |
| Officers creating projects for an agency | Q-16 (unchanged) |
| Return for correction after a proposal has been accepted (e.g. from document verification) | Which later stages may send work back to the agency, and to which step, is part of the approval-route design (Q-3, Q-5; Phase C) |
| A queue page in the sidebar | The queue is reachable from each task and through the API; a dedicated screen belongs with the Phase F dashboards |
| Applying either migration to `nlams_db` | Needs your approval; review below |

**Important while `nlams_db` is not migrated:** the running development API (if it reloads this code) will fail on submit, return, the timeline and queued tasks, because `project_submissions` and the nullable task columns don't exist there yet.

### Review of the migrations for `nlams_db` (read-only; nothing applied)

**Backup taken first:** `backups/nlams_db-20261211-before-phase-a-b.dump`
- Format: `pg_dump` custom format, 374,186 bytes.
- SHA-256: `95b8181ddcc37b40748c5bf8e4d59c10a10e26f2131da930b62e0778ae742230`.
- Verification: decoded in full by `pg_restore`, which lists data for all 34 `public` tables.
- Git: `*.dump` is git-ignored, so the backup cannot be committed by accident.
- Restore with `pg_restore --clean --if-exists -d nlams_db <file>` (only on your decision).

**Current state of `nlams_db`** (read-only queries):
- `_prisma_migrations` lists only `0_init`; neither migration has been applied.
- The payment column default is still `DISBURSED`.
- `audit_logs` has no triggers.

**Impact on existing payment records:**
- `nlams_db` holds 14 payment transactions, all `DISBURSED`, totalling ₹16,200,000,000 (₹1,620 crore).
- All 14 were recorded by `finance.officer@` within one second on 2026-09-09, with references starting `TXN-PFMS-DEMO`. They come from `prisma/demo-seed.ts`, which sets `DISBURSED` explicitly; they did not get it from the column default.
- The migration changes only the default for **future** rows and does not alter these 14.
- They are demonstration records that claim money was paid. Whether to keep, relabel or remove them is your decision; nothing was changed.

**Impact on audit logs:**
- `nlams_db` has 117 audit rows (2026-09-08 to 2026-12-11), 103 of them with an actor (15 distinct users). No application code updates or deletes audit rows.
- After the migration, UPDATE, DELETE and TRUNCATE on `audit_logs` are refused for every database user, including migrations, seed scripts and manual SQL. INSERT still works.
- **Side effect:** a user who appears in the audit log can no longer be deleted. The foreign key would set `actorId` to null, and the trigger refuses that update.
  - This affects 15 users today. Deactivating them still works, and no code deletes users.
  - It also means `prisma migrate reset` or `db push --force-reset` on `nlams_db` would fail. That protects the data, but needs a deliberate trigger drop if ever required.
- Undo, if ever needed (it removes the protection): `DROP TRIGGER audit_logs_append_only_rows ON audit_logs; DROP TRIGGER audit_logs_append_only_truncate ON audit_logs;`

**Rehearsal on a copy of the real data** (inside `nlams_test` only):
- Setup: `nlams_test` was built from `0_init`, then every row of `nlams_db.public` was copied in (reading `public` only); row counts matched all 32 tables. Phase A and then Phase B were applied.
- Row counts were unchanged in all 32 tables, including 117 audit logs, 14 payments, 17 tasks, 18 projects and 36 users.
- The payment statuses and totals were unchanged.
- The `audit_logs` and `workflow_tasks` contents were byte-identical before and after (MD5 of all rows).
- The default is now `PENDING`, and both triggers are present.
- Audit UPDATE and DELETE were refused; INSERT worked; deleting a user with audit history was refused (the side effect above).
- The task columns became nullable, and `project_submissions` was created empty.

**Applying them would be:** `npx prisma migrate deploy` from `apps/api`. It applies Phase A, then Phase B, and records both in `_prisma_migrations`. It needs your explicit approval.

---

## Part A: Audit of the current system

### A.1 Roles that exist (`UserRole`, locked enum, 12 values)

| Requested role (brief) | Existing representation | Note |
|---|---|---|
| Super Admin | `SUPER_ADMIN` + `SuperAdminAssignment.jurisdictionLevel = CENTRAL` (or none) | `superadmin@nlams.gov.in` |
| Central Government Officer | `CENTRAL_OFFICER` | |
| State Super Admin | `SUPER_ADMIN` + `SuperAdminAssignment.jurisdictionLevel = STATE_AREA` | `ka.superadmin`, `mh.superadmin` |
| State Land Acquisition Officer | **No exact match.** Either `STATE_OFFICER` or `LAND_ACQUISITION_OFFICER` in a state-level organisation | **[Q-1]** |
| District Officer | `DISTRICT_OFFICER` | |
| Survey Officer | `SURVEY_OFFICER` | |
| Verification Officer | `VERIFICATION_OFFICER` | |
| Finance Officer | `FINANCE_OFFICER` | |
| R&R Officer | `R_AND_R_OFFICER` | |
| PIA Officer | `PROJECT_IMPLEMENTING_AGENCY` (`accountType = PIA_USER`) | |
| *(not in brief)* | `LAND_ACQUISITION_OFFICER` | Seeded at district level (`ka.lao.officer`, Bengaluru) |
| *(not in brief)* | `REVENUE_OFFICER` | Natural owner of land-record / ownership checks **[Q-2]** |
| *(not in brief)* | `VIEWER` | Read-only |

**Jurisdiction** (`jurisdiction.service.ts`) is enforced on every read:

| Scope | Roles | Visibility |
|---|---|---|
| Central | Super Admin (central), Central Officer | All records |
| State area | State Super Admin | State, optionally limited to listed districts |
| State | State Officer | Own state |
| District | District, LAO, Survey, Revenue, Verification, Finance and R&R officers | Own district, plus projects they are assigned to |
| Project-restricted | PIA, Viewer | Own organisation's projects and assigned projects |

### A.2 What works today (verified)

| Area | Working |
|---|---|
| Authentication | Three portals with server-side `loginType` check. JWT and refresh tokens, session revocation. |
| Jurisdiction | Scoped reads for projects, parcels, documents, workflow, compensation, possession, R&R, audit, users and organisations. HTTP 403 outside scope. |
| Organisations and users | PIA and officer registration, approval queue (approve / reject / hold), user CRUD, project assignments. |
| Project lifecycle | `PATCH /projects/:id/status` with a 17-state transition graph (`ALLOWED_TRANSITIONS`), a per-target role check, mandatory remarks for reject and hold, and an audit row. |
| PIA restriction | A PIA can only do DRAFT→SUBMITTED or DRAFT→ON_HOLD on its own projects. All later transitions return 403. |
| Workflow tasks | Auto-created on some status changes, routed to a role in the project's district or state. Officers can complete, reject, hold, reassign and comment. Each decision writes `WorkflowHistory`, an `AuditLog` row and notifications. |
| Reads | Parcels with GeoJSON (MapLibre map), landowners, documents with versions and activity, compensation with landowner entitlements and transactions, possession with checklist and timeline, R&R cases with households, entitlements and benefits, audit log, notifications. |
| Frontend | Role-filtered sidebar, role dashboards, every write button the server cannot back is gated off with `SERVER_WRITES_ENABLED = false`. |
| Tests | Last full run: unit 170/170, e2e 48/48, integration 54/54. |

### A.3 Gaps and security defects found

#### Defects in what already exists (security-relevant)

| # | Defect | Where | Effect |
|---|---|---|---|
| D1 | `SUPER_ADMIN` is in the allowed list of every lifecycle transition (scrutiny, all approvals, award, compensation, possession, completion). | `projects.service.ts` `assertStatusTransitionAuthority` | The system administrator can approve and close projects. This contradicts the brief. |
| D2 | Super Admin can act on **any** workflow task. So can any District, State, Central or Land Acquisition officer, whoever the task is assigned to. | `workflow.service.ts` `assertOfficerTaskAuthority` | No assignment enforcement. One officer can do another officer's task. |
| D3 | A task may also be completed by **anyone with the same role** as the assignee. | Same function | Inside a jurisdiction this is acceptable. Combined with D2's fallback routing, it is not. |
| D4 | If no officer exists in the project's district or state, routing falls back to **any active officer of that role nationwide**, then to **any Super Admin**. | `workflow.service.ts` `createRoutedTask` / `findAuthorizedRegionalOfficer` | Tasks can land outside the jurisdiction, or with the administrator. |
| D5 | Any non-Viewer government officer, including Survey, Finance and R&R, can **create a project for any implementing agency**. | `projects.service.ts` `create` | Breaks "PIA proposes". |
| D6 | Approval roles are layered ("District **or** State **or** Central **or** Super Admin may approve DISTRICT_APPROVAL"), so a higher level can skip a lower one. | `assertStatusTransitionAuthority` | Levels can be skipped. The transition graph also allows UNDER_SCRUTINY → CENTRAL_APPROVAL directly. |
| D7 | Completing a workflow task does **not** move the project. Moving the project does **not** require a completed task. These are two parallel mechanisms. | `workflow.service.ts` / `projects.service.ts` | Stages can be advanced with no recorded review. |
| D8 | No maker-checker rule anywhere. The person who submits can also approve. | All | Brief Part 4 not met. |
| D9 | `CompensationPaymentTransaction.paymentStatus` defaults to `DISBURSED`. | `schema.prisma` | Any future insert without an explicit status would claim a payment happened. |
| D10 | Full landowner names and father's or spouse's names are returned to every role that can see the parcel, PIA included. | `parcels.service.ts` `findOne` | Brief Part 2 Stage 5 asks to restrict sensitive ownership information. **[Q-12]** |
| D11 | `AuditLog` has no stored actor role or designation, no remarks column and no project or parcel columns. It is a normal table: UPDATE and DELETE are possible. | Schema | Audit cannot answer "who recommended X as what designation". Not tamper-protected. |

#### Missing functionality (by stage)

| Stage | Present | Missing |
|---|---|---|
| 1 Proposal | Create, edit and submit a project. Category, agency, state, districts, description, area. | Purpose and justification fields, village list, land requirement per village, document upload at proposal, submitter and submitted-at fields. |
| 2 Scrutiny | SCRUTINY task to LAO. Status change. | Mandatory-field completeness check. **Return for correction** (only reject or hold exist). A recommendation step separate from the acceptance decision. |
| 3 Land identification | Parcels exist, seeded only. Map shows them. | No API to create, link or mark parcels. No proposed acquisition geometry. No overlap or duplicate detection. |
| 4 GIS verification | Map, parcel detail, status colours from the backend. | **No survey submission, no verification decision, no versioning.** `ParcelStatus.VERIFIED` can only be set by seed data. Geometry source and verification status are not stored. |
| 5 Ownership | `ParcelLandowner.verificationStatus` (VERIFIED / PENDING / DISPUTED). | No API, no evidence link, no history, no RETURNED. Not independent of parcel status in the workflow. |
| 6 Documents | Register, versions and activity (read). | **No upload** (no object storage is integrated). No review decision API. No RETURNED status. |
| 7 Approvals | DISTRICT, STATE and CENTRAL statuses exist. | No per-project approval route (which levels apply). No structured objections. No stored designation of the decider. |
| 8 Statutory | `NOTIFICATION_ISSUED` status, `GAZETTE_NOTIFICATION` document category. | No statutory-stage records, publication evidence, objection register or verification of completion. |
| 9 Award | Award fields on `CompensationAssessment`. | No award preparation, scrutiny or declaration flow. No prerequisite gate. |
| 10–11 Compensation | Assessments, entitlements and transactions (read). | No write APIs. No maker-checker split. No payment evidence fields. **[Q-9]** |
| 12 Possession | Record, checklist and timeline (read). | No write APIs. No prerequisite gate. |
| 13 R&R | Case, households, entitlements, benefits (read). | No write APIs. No delivery evidence or verification. |
| 14 Closure | `COMPLETED` status. | No closure checklist, no read-only lock after completion. |
| Cross-module | Notifications on task decisions. | Task links to the parcel or record it concerns. Previous officer and decision on the task. Escalation. |

---

## Part B: Design principles (proposed)

1. **Authority is an intersection, checked on the server for every write:**
   capability of role ∩ jurisdiction ∩ (task assigned to me **or** active project assignment) ∩ current stage ∩ maker ≠ checker.
   A single `AuthorizationPolicy` service holds this table, and every write endpoint calls it. Frontend role values and submitted user IDs are never trusted; the actor always comes from the JWT and is reloaded from the database.
2. **Administration ≠ operation.** Super Admin and State Super Admin manage users, organisations, jurisdictions and assignments, and can **reassign** stuck tasks. They have **no** verify, recommend, approve, reject or close authority (fixes D1 and D2).
3. **Separate tracks per parcel.** Survey (geometry), ownership (title) and acquisition (award, payment, possession) each have their own status. Showing a parcel on the map, or verifying its geometry, never implies ownership verification.
4. **Nothing is overwritten.** Submissions and decisions are append-only rows with a version number. A correction is a new version; the earlier one stays visible.
5. **A stage moves only through a decision on a task.** The direct `PATCH /projects/:id/status` becomes internal-only, apart from PIA submit and administrative hold (fixes D7).
6. **No skipping.** Each project gets an approval route (list of required levels) fixed at acceptance. The next status is computed from the route, not chosen by the caller (fixes D6). **[Q-5]**
7. **Honest states.** "Paid", "delivered", "possession taken" and "verified" are only reachable with an attached evidence record and a named confirming officer. Defaults never claim completion (fixes D9).

---

## Part C: Officer responsibility matrix (proposed)

**Legend:** R = read · C = create · E = edit own draft · S = submit · V = verify (checker) · Rc = recommend · A = approve / decide · Rt = return for correction · Rj = reject · F = forward · Ad = administer · — = none.

All rights are limited to the officer's jurisdiction (A.1) and, for operational actions, to tasks assigned to them.

### C.1 Matrix by stage

| Stage / record | PIA | Survey | Revenue **[Q-2]** | Verification | LAO | District | State | Central | Finance | R&R | Super Admin / State SA |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 Project proposal | C E S (own org) | — | — | — | R | R | R | R | — | — | R |
| 2 Scrutiny and acceptance | R (status only) | — | — | R | Rc Rt Rj | A Rt Rj **[Q-3]** | A **[Q-3]** | A **[Q-3]** | — | — | R |
| 3 Land identification (parcels, proposed area) | R (own) | C E S | R | R | V Rt | R | R | R | — | — | R |
| 4 Survey / GIS verification | R (status only) | C E S (maker) | R | V Rt Rj (checker) | R | R | R | R | — | — | R |
| 5 Ownership verification | — **[Q-12]** | R | C E S (maker) | V Rt Rj **[Q-4]** | R | R | R | R | R | R | R |
| 6 Documents | C (own project) | C (survey) | C (land records) | V Rt Rj | C (statutory) / V | V (approval docs) | R | R | C (finance) | C (R&R) | R |
| 7 Approvals | R (status only) | — | — | — | Rc F | A Rt Rj (district level) | A Rt Rj (state level) | A Rt Rj (central level) | — | — | R |
| 8 Statutory stages | R (published notices) | — | — | — | C S | V **[Q-6]** | R | R | — | — | R |
| 9 Award | R (status) | — | — | — | C E S (maker) **[Q-7]** | A Rt **[Q-7]** | R | R | R | — | R |
| 10 Compensation assessment | R (totals only) | — | — | — | R | R | R | R | C E S (maker) | — | R |
| 11 Compensation approval | — | — | — | — | — | A Rt **[Q-8]** | R | R | V (second finance officer) **[Q-8]** | — | R |
| 11 Payment recording | R (status) | — | — | — | — | R | R | R | C (with evidence) **[Q-9]** | — | R |
| 12 Possession | R (status) | — | — | — | C S | V A **[Q-10]** | R | R | R | R | R |
| 13 R&R | — | — | — | — | R | A **[Q-11]** | R | R | R | C E S V-delivery | R |
| 14 Closure | R | — | — | — | Rc | A **[Q-13]** | A **[Q-13]** | R | — | — | R |
| Users / organisations / jurisdiction | — | — | — | — | — | — | R (own state) | R / Ad (orgs) | — | — | Ad |
| Task reassignment | — | — | — | — | — | within district **[Q-14]** | within state | — | — | — | Ad (within own scope) |
| Reports | own projects | survey progress | ownership status | verification queue | district acquisition | district | state | national | financial | R&R | system and usage only |

### C.2 Per-role summary (what each officer must and must never do)

| Role | Dashboard shows | Must never |
|---|---|---|
| **Super Admin** | Users, organisations, pending access requests, jurisdiction set-up, stuck or unassigned tasks, system health | Verify, recommend, approve, reject, award, pay, record possession, close |
| **State Super Admin** | Same, limited to own state area | Same as Super Admin; act outside own state area |
| **Central Officer** | Projects awaiting central approval, national progress, overdue items | Edit state or district operational records; approve district or state levels |
| **State Officer / State LAO [Q-1]** | State-level approvals, state pipeline, district performance | Act for another state; approve the district level on behalf of the district |
| **District Officer** | District approvals, award and payment approvals [Q-7, Q-8], possession verification, closure [Q-13] | Exercise state or central authority; approve their own submission |
| **LAO** | Scrutiny queue, land-identification reviews, statutory stages, award preparation, possession proceedings | Approve awards they prepared; certify survey geometry |
| **Survey Officer** | Assigned parcels to survey, returned surveys, map workspace | Verify their own survey; touch ownership, finance or possession |
| **Revenue Officer [Q-2]** | Ownership verifications to prepare | Verify their own submission; edit geometry |
| **Verification Officer** | Survey and ownership submissions and documents awaiting check | Final project approval; edit the submissions they check |
| **Finance Officer** | Assessments to prepare, payments to record, assessments to check (if a second officer) | Certify survey; approve their own assessment; mark a payment without evidence |
| **R&R Officer** | Households, eligibility, entitlements, deliveries to confirm | Approve survey records; mark delivered without evidence |
| **PIA** | Own proposals, returned proposals, status of each stage, documents requested | Any government decision; view landowner personal data [Q-12] |

---

## Part D: End-to-end workflow

### D.1 Process flow

```mermaid
flowchart TD
  P1[1 PIA drafts proposal] -->|submit| P2{2 Scrutiny by LAO}
  P2 -->|return| P1
  P2 -->|reject| X[REJECTED]
  P2 -->|recommend| P2A{Acceptance by authority Q-3}
  P2A -->|return| P2
  P2A -->|accept + fix approval route Q-5| L3[3 Land identification: Survey Officer]
  L3 --> G4[4 Survey submission per parcel]
  G4 --> G4V{Verification Officer checks}
  G4V -->|return| G4
  G4V -->|verified geometry| O5[5 Ownership submission: Revenue Q-2]
  O5 --> O5V{Ownership check Q-4}
  O5V -->|return / disputed| O5
  O5V -->|verified ownership| D6[6 Document scrutiny]
  D6 --> A7{7 Approvals per route: District then State then Central}
  A7 -->|return| D6
  A7 -->|all required levels approved| S8[8 Statutory stages: LAO records, verifier confirms Q-6]
  S8 --> W9[9 Award: LAO prepares, authority declares Q-7]
  W9 --> C10[10 Assessment: Finance maker]
  C10 --> C11{11 Approval: checker Q-8}
  C11 -->|return| C10
  C11 -->|approved| PAY[11 Payment recorded with evidence]
  PAY --> PO12[12 Possession: LAO proceedings, verified Q-10]
  PO12 --> RR13[13 R&R obligations Q-11]
  RR13 --> CL14{14 Closure checklist}
  CL14 -->|all met| DONE[COMPLETED: read-only]
  CL14 -->|gaps| RR13
```

Stages 4–5 and 10–13 run **per parcel or per beneficiary** in parallel. A project-level stage gate opens when its parcel-level conditions are met (D.4).

### D.2 Project lifecycle (existing `ProjectStatus` kept; transitions tightened)

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> SUBMITTED: PIA submits
  SUBMITTED --> UNDER_SCRUTINY: task created for LAO
  UNDER_SCRUTINY --> DRAFT: returned for correction (new)
  UNDER_SCRUTINY --> DOCUMENT_VERIFICATION: accepted; land identification and survey run here
  DOCUMENT_VERIFICATION --> DISTRICT_APPROVAL: parcel and document gates met
  DISTRICT_APPROVAL --> STATE_APPROVAL: if route requires
  DISTRICT_APPROVAL --> NOTIFICATION_ISSUED: if route ends here
  STATE_APPROVAL --> CENTRAL_APPROVAL: if route requires
  STATE_APPROVAL --> NOTIFICATION_ISSUED
  CENTRAL_APPROVAL --> NOTIFICATION_ISSUED
  NOTIFICATION_ISSUED --> AWARD_DECLARED: statutory stages verified
  AWARD_DECLARED --> COMPENSATION_ASSESSED
  COMPENSATION_ASSESSED --> COMPENSATION_DISBURSED: payments evidenced
  COMPENSATION_DISBURSED --> POSSESSION_PENDING
  POSSESSION_PENDING --> POSSESSION_COMPLETED
  POSSESSION_COMPLETED --> R_AND_R_IN_PROGRESS
  R_AND_R_IN_PROGRESS --> COMPLETED: closure checklist
  COMPLETED --> [*]
```

`REJECTED` and `ON_HOLD` stay reachable from any active state, by the authority of the current stage only. `ON_HOLD` returns only to the state it came from. The present graph allows returning to any state; that will be tightened.

**Open point.** The existing order puts survey and land identification before approvals, and notification after them. Under the RFCTLARR Act, the order of social-impact assessment, preliminary notification, declaration and award may differ, and it differs again under special Acts such as the National Highways Act. **[Q-5, Q-6]**

### D.3 Parcel lifecycle: three tracks plus the existing acquisition status

| Track | States (proposed new enums) | Maker | Checker |
|---|---|---|---|
| Survey (`surveyStatus`) | NOT_STARTED → SUBMITTED → VERIFIED · RETURNED · REJECTED | Survey Officer | Verification Officer |
| Ownership (`ownershipStatus`) | NOT_STARTED → SUBMITTED → VERIFIED · RETURNED · DISPUTED | Revenue Officer [Q-2] | Verification Officer / LAO [Q-4] |
| Acquisition (existing `ParcelStatus`) | IDENTIFIED → VERIFICATION_PENDING → VERIFIED → UNDER_ACQUISITION → AWARD_DECLARED → COMPENSATION_PENDING → COMPENSATION_PAID → POSSESSION_PENDING → POSSESSION_TAKEN (DISPUTED from any) | Derived | — |

Acquisition-status rules:

- `ParcelStatus.VERIFIED` is **derived**: it becomes VERIFIED only when survey = VERIFIED **and** ownership = VERIFIED.
- `COMPENSATION_PAID` needs evidenced payment for every eligible owner.
- `POSSESSION_TAKEN` needs a verified possession record.

### D.4 Stage gates (server-enforced; content subject to Q answers)

| Entering | Requires |
|---|---|
| DOCUMENT_VERIFICATION | Proposal accepted. Approval route fixed. |
| DISTRICT_APPROVAL | Every parcel in scope: survey VERIFIED and ownership VERIFIED or DISPUTED-flagged **[Q-4]**. Mandatory documents VERIFIED. |
| NOTIFICATION_ISSUED | Every level in the route APPROVED, in order. |
| AWARD_DECLARED | Statutory stages verified **[Q-6]**. Objections disposed. |
| COMPENSATION_DISBURSED | Every assessment approved by a checker. Every payable entitlement has a confirmed transaction. |
| POSSESSION_COMPLETED | Per parcel, the prerequisites in **[Q-10]**. |
| COMPLETED | Closure checklist (Part H.3) all met. Closing authority ≠ preparer. |

---

## Part E: Approval hierarchy (proposed mechanics; levels need Q-5)

- At acceptance, the accepting authority records the project's **approval route**: an ordered subset of DISTRICT, STATE and CENTRAL. The suggested default comes from rules you confirm (by category, funding, area or Act) **[Q-5]**.
- Each level is one `ApprovalStep` with:
  - level and sequence;
  - responsible role and organisation;
  - decision (APPROVED / RETURNED / REJECTED);
  - decidedBy, with the role and designation snapshot at the time;
  - remarks, linked documents, and objections outstanding.
- Only the officer holding the active task for that level can decide. A higher level cannot act for a lower one. Super Admin cannot act at all.
- **Return** sends the project to the previous step (or the maker) and keeps all earlier decisions. **Reject** ends the project; the PIA may start a new draft from it.

---

## Part F: GIS verification process (Survey and Verification officers)

1. The Survey Officer opens their assigned project. The map shows only its parcels, coloured by **backend** survey, ownership and acquisition status.
2. They select a parcel on the map or in the table. The side panel shows:
   - survey / subdivision number, village and district;
   - recorded area, proposed acquisition area and land type;
   - geometry source and verification status;
   - ownership summary (counts only, unless authorised).
3. Automatic checks are computed on the server with PostGIS:
   - overlap with other parcels;
   - duplicate survey numbers;
   - proposed area greater than recorded area;
   - proposed geometry outside the recorded parcel.

   Each check is shown as a warning, never as an automatic decision.
4. The officer draws or adjusts the **proposed acquisition geometry**. This is stored separately; the recorded cadastral geometry is never changed. They then add observations, attach survey documents and submit, which creates `ParcelSurveySubmission` version *n*.
5. The Verification Officer gets a task. They see the same parcel, both geometries overlaid, the diff, the warnings and the evidence. They then verify, return (with mandatory reasons) or reject.
6. A return creates a task back to the surveyor. The resubmission is version *n+1*; version *n* and its decision stay visible.
7. Verified survey does **not** change ownership status.

**Data honesty:** parcels without source geometry are listed as "geometry not available", never drawn. The geometry source (seeded, digitised or imported, plus reference) is stored and shown. **[Q-15]**

---

## Part G: Dashboards and sidebar (within the existing NLAMS design)

The sidebar keeps the current groups and styling; items are filtered by capability rather than by a role list. Every dashboard has the same frame (KPI cards, work queue, recent activity) with role-specific content:

| Role | Work queue | KPI cards | Extra sidebar items |
|---|---|---|---|
| PIA | Returned proposals, document requests | Drafts, submitted, under review, returned | New proposal |
| Survey | Parcels to survey, returned surveys | Assigned, submitted, verified, returned | GIS workspace (edit mode) |
| Revenue | Ownership files to prepare | Pending, submitted, disputed | Ownership register |
| Verification | Surveys, ownership files and documents to check | Awaiting check, overdue, returned by me | Verification queue |
| LAO | Scrutiny, land identification, statutory, award, possession | Per stage | Statutory compliance, Awards |
| District / State / Central | Approvals at own level | Awaiting decision, overdue, decided this month | Approvals |
| Finance | Assessments to prepare / check, payments to record | Assessed, approved, paid with evidence, failed | Payments |
| R&R | Households, eligibility, deliveries to confirm | Families, eligible, delivered (evidenced) | — |
| Super Admin / State SA | Access requests, unassigned or stuck tasks | Users, organisations, open tasks by age | Organisations, Users, Jurisdiction |

Sidebar items for modules that have no backend yet remain hidden or marked "not yet available". They will not be shown as working.

---

## Part H: Technical plan

### H.1 API and permission matrix

**Existing endpoints: current state → proposed**

| Endpoint | Today | Proposed |
|---|---|---|
| `POST /projects` | Any non-Viewer | PIA (own org). Government creation only if **[Q-16]** allows. |
| `PATCH /projects/:id` | Any non-Viewer in scope | Maker while DRAFT or RETURNED. Otherwise 403. |
| `PATCH /projects/:id/status` | Role list per target, Super Admin everywhere | PIA submit and withdraw only. Hold and resume by the current stage authority. All other moves only via task decisions. |
| `POST /workflow/tasks/:id/complete\|reject\|hold` | Assignee, same role, any senior, Super Admin | Assignee only (or an active delegate **[Q-14]**). Maker ≠ checker. Stage gates checked. |
| `PATCH /workflow/tasks/:id/reassign` | Any non-PIA in scope | Super Admin / State SA / District Officer within scope, to an officer of the **same role and jurisdiction**. Reason required. |
| `POST /approval-requests/:id/*` (access requests) | Super Admin etc. | Unchanged. Administrative, not operational. |
| All `GET` | Scoped | Unchanged, plus field-level masking of owner PII **[Q-12]**. |

**New endpoints (all `POST` / `PATCH`, all audited, all returning 403 outside the policy)**

| Endpoint | Allowed actor |
|---|---|
| `POST /projects/:id/return` · `/accept` · `/approval-route` | Stage authority |
| `POST /parcels` · `PATCH /parcels/:id/proposed-geometry` | Survey (assigned project) |
| `POST /parcels/:id/survey-submissions` | Survey (maker) |
| `POST /survey-submissions/:id/decision` | Verification (≠ maker) |
| `POST /parcels/:id/ownership-submissions` · `/decision` | Revenue / verifier [Q-2, Q-4] |
| `POST /documents` (upload) · `POST /documents/:id/review` | Per document category, C.1 row 6. **Upload needs a storage decision [Q-17].** |
| `POST /projects/:id/approval-steps/:step/decision` | Level authority holding the task |
| `POST /projects/:id/statutory-stages` · `/verify` | LAO / verifier [Q-6] |
| `POST /awards` · `/submit` · `/decision` | LAO maker / authority checker [Q-7] |
| `POST /compensation` · `/submit` · `/decision` | Finance maker / checker [Q-8] |
| `POST /compensation/:id/payments` (with evidence) · `/confirm` | Finance [Q-9] |
| `POST /possession/:id/proceedings` · `/verify` | LAO / verifier [Q-10] |
| `POST /rehabilitation/...` (households, eligibility, entitlements, deliveries + evidence) | R&R / approver [Q-11] |
| `GET /projects/:id/closure-checklist` · `POST /projects/:id/close` | Closing authority [Q-13] |
| `GET /projects/:id/timeline` | Anyone with project read access (PIA gets a filtered view) |

### H.2 Database changes (new Prisma migration; **needs your approval before it touches `nlams_db`**)

All changes are **additive**. No existing column or enum value is removed or renamed, and the locked `ProjectStatus`, `ParcelStatus` and `UserRole` values stay as they are.

| Change | Purpose |
|---|---|
| `Project`: `submittedById`, `submittedAt`, `acceptedById`, `acceptedAt`, `purpose`, `justification`, `proposedVillages` (JSON), `closedById`, `closedAt` | Stages 1, 2 and 14 |
| `ProjectApprovalStep` (projectId, level, sequence, status, decidedById, decidedRole, decidedDesignation, remarks, decidedAt) | Part E |
| `Parcel`: `proposedGeometry`, `geometrySource`, `surveyStatus`, `ownershipStatus` + 2 enums | Parts D.3 and F |
| `ParcelSurveySubmission` (versioned, append-only; snapshot of geometry, observations, documents, decision fields) | Stage 4 |
| `OwnershipVerification` (versioned, append-only) | Stage 5 |
| `DocumentVerificationStatus` + `RETURNED`; `Document.reviewedById`, `reviewRemarks` | Stage 6 |
| `StatutoryStage` (type from a configurable list **[Q-6]**, reference, dates, evidence document, recordedBy, verifiedBy) and `Objection` | Stage 8 |
| `Award` (project / parcel, status, preparedBy, decidedBy, document) | Stage 9 **[Q-7]** |
| `CompensationAssessment`: `submittedById`, `checkedById`; `CompensationPaymentTransaction`: default status → `PENDING`, `evidenceDocumentId`, `confirmedById`, `confirmedAt` | Stages 10–11, fixes D9 |
| `RAndRBenefit` / `RAndREntitlement`: `evidenceDocumentId`, `verifiedById` | Stage 13 |
| `WorkflowTask`: `parcelId?`, `entityType`, `entityId`, `makerId`, `previousTaskId`, `returnCount` | Part 3 of the brief, maker-checker |
| `AuditLog`: `actorRole`, `actorDesignation`, `projectId?`, `parcelId?`, `remarks`; DB trigger rejecting UPDATE / DELETE **[Q-18]** | Part 7, fixes D11 |

The migration is applied with `prisma migrate deploy` after you review the SQL. No `db push`, no reset.

### H.3 Project closure checklist (computed, read-only)

The checklist covers:

- parcels surveyed and verified;
- ownership verified or disputes recorded;
- mandatory documents verified;
- all route approvals;
- statutory stages verified;
- awards declared;
- every payable entitlement paid with evidence (or deposited per **[Q-9]**);
- possession taken;
- R&R obligations delivered and verified;
- no open objections or tasks;
- final report uploaded.

Each line links to the records behind it.

### H.4 Implementation phases

| Phase | Content | Depends on |
|---|---|---|
| A | This document, approved; answers to Q-1…Q-18 | You |
| B | `AuthorizationPolicy` service. Fix D1–D6 and D8 on existing endpoints. Remove fallback routing (an unroutable task goes to an "unassigned" queue for the administrator to assign). Negative API tests for every role. | A |
| C | Task ↔ stage coupling (D7), return-for-correction, approval route, project timeline | B, migration |
| D | Parcel creation, proposed geometry, survey and ownership submissions and decisions, GIS workspace, PostGIS checks | C |
| E | Document upload (needs Q-17) and review; approval-step decisions | C |
| F | Award, assessment, approval, payment with evidence | E, Q-7–Q-9 |
| G | Possession, R&R | F, Q-10–Q-11 |
| H | Closure checklist, read-only lock, audit filters and protection | G |
| I | Role dashboards and sidebar by capability; full role-by-role run-through | all |

Each phase ends with:

- backend type check, unit, integration and e2e tests;
- frontend type check, lint and build;
- a headless-browser run per role.

No phase is reported as done unless its tests pass.

### H.5 Test plan (summary)

- **Accounts.** One dedicated test account per role and jurisdiction, in the `nlams_test` schema only. That gives Karnataka and Maharashtra variants, plus two Finance officers for maker-checker.
- **Negative matrix.** For every write endpoint × every role, a direct API call checks that the expected outcome is either 2xx or 403. The cases cover:
  - foreign-state record IDs;
  - tasks assigned to someone else;
  - a maker approving their own work;
  - stage skips;
  - Super Admin attempting operational decisions;
  - a forged `role` or `userId` in the body (must be ignored).
- **Positive path.** One project is walked from draft to completion, using a different correct officer at each step.

---

## Part I: Policy decisions needing your confirmation

| # | Question | Why it matters | Suggested default (only if you agree) |
|---|---|---|---|
| Q-1 | Which existing role is the "State Land Acquisition Officer": `STATE_OFFICER`, or `LAND_ACQUISITION_OFFICER` in a state organisation? | No exact match today | `STATE_OFFICER` = state approving authority; LAO stays district-level |
| Q-2 | Should `REVENUE_OFFICER` own ownership / land-record verification (maker)? | The brief's 10 roles omit it, but it exists | Yes |
| Q-3 | Who **accepts** a proposal: District Officer, State Officer, or depending on project type? | Stage 2 gate | LAO recommends; District Officer accepts; State or Central accept when the route starts there |
| Q-4 | Who is the checker for ownership: Verification Officer or LAO? Can a parcel with **disputed** ownership proceed to approval, award or deposit? | Stage 5 and gates | Verification Officer checks; disputed parcels proceed only to award, with compensation held |
| Q-5 | Which projects need State and/or Central approval (by category, area, funding, or the Act used)? Which Act(s) apply: RFCTLARR 2013, National Highways Act 1956, Railways Act 1989, State Acts? | Approval route, stage order | The accepting authority chooses the route per project; no automatic rule until you give one |
| Q-6 | Which statutory stages must be tracked (e.g. SIA, preliminary notification, declaration, award notices)? Who verifies their completion? | Stage 8; no timelines will be invented | Configurable list per Act, entered by you; LAO records, District Officer verifies |
| Q-7 | Who prepares and who declares the award (LAO / Collector / District Officer)? | Stage 9 | LAO prepares, District Officer declares |
| Q-8 | Compensation checker: a second Finance Officer, the District Officer, or both? | Maker-checker | Second Finance Officer checks; District Officer approves above a threshold you set |
| Q-9 | Is there a real payment system (PFMS or treasury) to integrate? If not, may officers record payments manually with an uploaded evidence document? How are court deposits handled? | Honest payment status | Manual recording with mandatory evidence and a second-officer confirmation; shown as "recorded by officer", never as "PFMS confirmed" |
| Q-10 | Prerequisites for possession: full payment? R&R tendered? Which documents? | Stage 12 gate | Payment confirmed or deposited, plus a possession notice document; you confirm R&R |
| Q-11 | Who approves R&R entitlements: District Officer or a designated R&R Administrator? | Stage 13 | District Officer |
| Q-12 | Which roles may see landowner names, relationships, Aadhaar last 4 digits and phone numbers? | Privacy (D10) | Revenue, Verification, LAO, District, Finance, R&R and assigned officers; others see counts only; PIA sees none |
| Q-13 | Who closes a project? | Stage 14 | District Officer, or the highest level in its approval route |
| Q-14 | Is delegation allowed (an officer on leave hands tasks to a peer)? Who may reassign, and how do SLA escalations work? | Part 3 | Reassignment by District / State officer or administrator within the same role and jurisdiction; no automatic escalation until you define SLAs |
| Q-15 | Is there a real cadastral data source (Bhunaksha or a state GIS) to import from? | GIS honesty | No import; geometry entered by the Survey Officer with a source reference |
| Q-16 | May government officers create projects on behalf of a PIA? | D5 | No; PIA only |
| Q-17 | Where are uploaded files stored (MinIO / S3 / local disk)? Maximum size? Is virus scanning required? | Document upload is impossible without it | Local MinIO in development; production decision deferred |
| Q-18 | Should the audit log be made append-only at the database level (trigger + restricted DB role)? | Part 7 | Yes |
| Q-19 | Does Super Admin need **any** operational override (e.g. emergency unblock)? If so, a recorded "administrative override" with a mandatory reason, visible in the timeline? | Brief says no bypass | No override |
| Q-20 | The brief mentions a "GIS officer" who verifies geometry separately from the surveyor. No such role exists. Should the Verification Officer do this, or should a role be added (which changes the locked role list)? | Phase D maker-checker for geometry | Verification Officer checks; no new role |
| Q-21 | "Final inspection" is not an existing stage. Who performs it, what does it check, and does it need its own status? | Closure (Phase C / F) | Recorded as a checklist item before closure, not a new status |
| Q-22 | May an agency take a **rejected** proposal back to draft and submit it again (as a new version, reviewed from the start), or must it register a new project? | Phase B currently allows the agency, and only the agency, to re-draft its own rejected proposal | New project required; if you agree, the re-draft path will be removed |

### Still needed

- Approval to apply the Phase A and Phase B migrations to `nlams_db` (review above).
- A decision on the 14 demonstration payment records marked DISBURSED in `nlams_db`.
- Whether matching role test accounts should also exist in `nlams_db` for manual testing (`nlams_test` already uses the seeded accounts).
