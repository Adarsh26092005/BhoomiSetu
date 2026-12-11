# Database Baseline & Account Reconciliation

## EXECUTION LOG (2026-12-10, after your approval)

Decisions: **A approved · B approved · C1 chosen** (no organisation change). ON_HOLD left unchanged. NHAI-29 preserved.

### A: migration baseline recorded
| Check | Result |
|---|---|
| Fresh backup | `C:\Users\Adarsh\NLAMS-backups\nlams_db_2026-12-10_12-51-06.dump` (342,921 bytes), verified |
| `db:verify-baseline` | IDENTICAL |
| Checksum | `d4bfb5e8…6dbb17` = documented value; the same value is now stored in `_prisma_migrations` |
| Command | `prisma migrate resolve --applied 0_init` → "Migration 0_init marked as applied." |
| `prisma migrate status` | "Database schema is up to date!" |
| **Database change** | New table `public._prisma_migrations`, 1 row (`0_init`, `applied_steps_count=0`; no SQL executed) |
| Existing data | Fingerprint (row count + md5 of every row) of all 33 existing tables: **identical before and after** (`apps/api/scripts/db-fingerprint.js`) |

### B: PIA account type corrected
| Check | Result |
|---|---|
| Users matching (PIA role + GOVERNMENT_OFFICER) before | exactly 1: `u1000000-0000-4000-a000-000000000005` |
| Command | `npm run auth:doctor -- --fix` → "corrected accountType on 1 PIA user(s) (audited)" |
| **Database change** | `users`: `accountType` GOVERNMENT_OFFICER→PIA_USER and `updatedAt`, on 1 row. `audit_logs`: +1 row `419fb22f-6b7e-43a3-9cba-0d78c9dde223` (`AUTH_DOCTOR_FIX_ACCOUNT_TYPE`, previous/new state) |
| Unchanged on that user | id, role, organisationId, isActive, password hash, email, 5 project assignments, 2 existing sessions, lastLoginAt; no Firebase identity exists (legacy only, unchanged) |
| Other tables | Fingerprint: only `users` and `audit_logs` changed |
| Portal test (real API, temporary port 3101) | OFFICER portal → 401 "Invalid credentials for the Government Officer portal"; AGENCY portal → 200, `PIA_USER`; scope `PROJECT_RESTRICTED` (Maharashtra); sees exactly DEMO-MH-PRJ-001…005 |
| Side effects of the portal test | +1 auth session (`c1f84650…`, **revoked** by logout), audit rows `LOGIN_FAILED/PORTAL_MISMATCH`, `LOGIN_SUCCESS/AGENCY`, `LOGOUT`; `lastLoginAt` updated. The two pre-existing sessions are untouched. |
| `auth:doctor` after | 2 findings left, both intentionally kept: the ON_HOLD request and the C1 organisations |

### C1: no change
Both "government of Karnataka" organisations, their users, project, tasks, approvals and audit history are unchanged. Canonical district names will be handled in a separate code change.

### ON_HOLD request `b78e17a0…`: why it is a LAND_ACQUISITION_REQUEST (unchanged)
- `registerPia` labels a request `LAND_ACQUISITION_REQUEST` whenever any project field is present (`isAcquisitionProposal`, organizations.service.ts). The PIA registration form **requires** those fields (projectName, landRequirementArea, targetState), so **every** PIA registration gets this label. No `PIA_REGISTRATION` request exists in the data.
- Approving such a request only **onboards the organisation and its applicant**. No project is created. All 3 approved requests' proposed projects (`BLR- MTR-01`, `MH- MTR-01`, `BLR-FSC-01`) exist only as request metadata, with no project rows.
- Consequence: approvers see "Land Acquisition Request" but are actually deciding organisation onboarding. Approving it does not approve any acquisition. The label is misleading, and land acquisition should go through the project proposal → scrutiny workflow.
- **Proposed code fix (not done):**
  1. Always use `PIA_REGISTRATION` for onboarding, keeping the proposal as "intended first project" metadata.
  2. After approval, let the PIA create its first project draft pre-filled from that metadata, which then follows the normal DRAFT → SUBMITTED → scrutiny path.
  3. Make the form's project fields optional.
  4. Existing rows: keep them as history, or relabel them with a separately approved, audited data change.

### NHAI-29: government office recorded as implementing agency
Facts:
- `ba6be5b9-6da5-44b0-83a7-db13409d488e`, "Banglore-Hampi highway project", DRAFT, Karnataka / Bengaluru Urban.
- Implementing agency is `8e42258f…` ("government of Karnataka", DISTRICT_AUTHORITY).
- Created by a LAND_ACQUISITION_OFFICER (`9cc5d794…`).
- No parcels, documents, tasks, assignments or assessments.
- **The only project in the database whose agency is not a PIA.**

Cause: `projects.service.create` defaulted a non-PIA creator's implementing agency to the creator's own organisation, and the frontend form never sent an agency.

**Code fix (done, tested):**
- Government officers must explicitly select an ACTIVE organisation of type PROJECT_IMPLEMENTING_AGENCY. A missing agency or a non-PIA agency → 400. There is never a silent own-office default.
- PIAs are unchanged (own organisation).
- The officer form has an "Implementing Agency (PIA)" selector with an empty-state message.
- 3 new unit tests.

**Proposed record correction (not executed; pick one):**
- **N1:** reassign `implementingAgencyOrgId` to the PIA that actually proposed it. The `NHAI-` code matches 5 projects of "Adarsh build organisation" (`ce76dd38…`), but please confirm. Stays DRAFT, so the PIA must submit it through the normal workflow. One audited UPDATE.
- **N2:** keep as is, set status ON_HOLD with an audit remark "implementing agency invalid; awaiting PIA identification".
- Not proposed: deletion.

---

## VERIFICATION RUN (2026-12-10, after A and B; sequential, nothing committed)

Each step was run on its own, and its output was saved before the next step started.

| # | Step | Command (from `apps/api` or `apps/web`) | Result | Exit |
|---|------|------------------------------------------|--------|------|
| 1 | Backend TypeScript check | `node_modules/.bin/tsc --noEmit -p tsconfig.json` (covers `src` + 24 spec/test files) | 0 errors | 0 |
| 2 | Backend unit tests | `node_modules/.bin/jest --ci` | **11/11 suites, 170/170 tests** | 0 |
| 3 | Backend e2e tests | `node_modules/.bin/jest --config ./test/jest-e2e.json --ci` | **5/5 suites, 48/48 tests** | 0 |
| 4 | Database integration tests (isolated `nlams_test` schema) | `node_modules/.bin/jest --config ./test/integration/jest-integration.json --runInBand --ci` | **2/2 suites, 35/35 tests** (23 auth lifecycle + 12 PIA selector) | 0 |
| 5 | Backend production build | `npm run build` | `dist/src/main.js` produced | 0 |
| 6 | Frontend TypeScript check | `npx tsc --noEmit -p tsconfig.app.json` | 0 errors | 0 |
| 7 | Frontend production build | `npm run build` | 2696 modules, built | 0 |
| 8 | Frontend lint | `npm run lint` (oxlint) | 0 errors, 14 warnings, all already present before this work | 0 |

### Problems the run found, and what was fixed
1. **Unit test 7 (Agency portal login) timed out** (5 s) on the first run. The cause was the test fixtures, not the login code: they hashed passwords at bcrypt cost 12, and each compare is slow while 11 suites run in parallel. The fixtures now use cost 4. `bcrypt.compare` reads the cost from the hash, so the login logic tested is identical. The production cost of 12 is still checked by its own test.
2. **An e2e test failed: deactivated-user login returned 500 instead of 401.** The cause was an outdated hand-written database mock in `test/auth.e2e-spec.ts`. Login now reads the user's latest approval request, to tell "pending approval" apart from "deactivated", and the mock had no `approvalRequest` model. The mock was updated. The same scenario against the real database already passed in the integration suite.
3. **Officer projects were checked only on the legacy `isActive` flag.** An organisation created through the admin API can be `isActive=true` with status `SUSPENDED`. `projects.service.create` now also requires `status = ACTIVE`. Added one unit test and one integration test.
4. **The new PIA loader added one lint warning** (setState inside an effect in `NewProjectModal.tsx`). Fixed; the 14 remaining warnings are in older code.
5. The integration test harness first reported the organisation list as 400. The cause was the test harness, not the API: it lacked `enableImplicitConversion`, which `src/main.ts` sets. Both integration harnesses now use the same validation settings as production.

### Officer PIA selector: verified against the real API (`test/integration/project-agency.int-spec.ts`)
The test logs in as the seeded district officer `ka.lao.officer` (ORG-DIST-BLR, Karnataka / Bengaluru). It then sends the **exact request the New Project form makes**: `GET /organizations?type=PROJECT_IMPLEMENTING_AGENCY&status=ACTIVE&limit=100`. It then calls `POST /projects`.

| Check | Result |
|-------|--------|
| Active PIA in the officer's district appears in the list | ✅ |
| List contains only ACTIVE organisations of type PROJECT_IMPLEMENTING_AGENCY (pending and suspended PIAs hidden) | ✅ |
| Active PIA in another state (Maharashtra / Mumbai) is hidden | ✅ |
| Selected authorised PIA → 201, stored as implementing agency | ✅ |
| No agency → 400 ("Select the Project Implementing Agency…") | ✅ |
| Officer's own district office → 400 ("cannot be a project's implementing agency") | ✅ |
| Unknown id → 400; malformed id (SQL-like string, number) → 400, no 500 | ✅ |
| PIA pending approval → 400; suspended PIA with stale `isActive=true` → 400 | ✅ |
| No project row created for any rejected request | ✅ |
| PIA user sending another organisation's id → project is still stored under its own organisation | ✅ |

### Development database: confirmed unchanged by this run
`node scripts/db-fingerprint.js` was compared with the snapshot taken before B:
- 31 tables are identical.
- 3 differ (`users`, `audit_logs` +4, `auth_sessions` +1). These are exactly the recorded effects of approved step B and its portal test.
- `organizations`, `projects` and `approval_requests` are identical. The ON_HOLD request, both Karnataka organisations and NHAI-29 were not touched.
- E2E suites mock the database or call only read/validation endpoints. Integration tests ran only in the `nlams_test` schema.

### Remaining issues (open)
| # | Issue | Needs |
|---|-------|-------|
| R1 | **The officer's PIA list depends on matching free-text districts.** A PIA whose `district` is spelled differently (e.g. "Bengaluru Urban" vs "Bengaluru") is hidden from the officer, and the dropdown shows the empty-state message. | Canonical district codes (planned data model change) |
| R2 | **Backend accepts any active PIA, not only the ones the officer can see.** National agencies (e.g. NHAI HQ) legitimately work outside their own district, so this is a policy choice: (a) keep it, or (b) restrict it to the officer's visible PIAs plus a central-agency allow-list. | Your decision |
| R3 | NHAI-29 still has a DISTRICT_AUTHORITY as implementing agency (record kept unchanged). | Choose N1 or N2 |
| R4 | Every PIA registration is labelled LAND_ACQUISITION_REQUEST (ON_HOLD request unchanged). | Approve the 4-step code fix above |
| R5 | `prisma migrate dev` needs a shadow database; `nlams_user` lacks CREATEDB. | Grant CREATEDB locally, or use `migrate diff` + `migrate deploy` |
| R6 | Two Karnataka organisations for the same office (C1: unchanged). | Later, with canonical districts |
| R7 | The frontend bundle is 1.9 MB (Vite warns above 500 kB). | Code-splitting of routes (non-blocking) |
| R8 | 14 older lint warnings (hook dependencies, a useless try/catch in `services/auth.service.ts`). | Clean-up pass (non-blocking) |
| R9 | Jest reports a worker "failed to exit gracefully" (an open handle in a unit suite). Results are unaffected. | Run `--detectOpenHandles` in a later clean-up |
| R10 | Firebase / Supabase not started (by your instruction). | Your external setup, then decisions in `FIREBASE_AUTH_INTEGRATION_PLAN.md` |

---

# Original proposal (for reference)

**Date:** 2026-12-10 · **Database:** local `nlams_db` (PostgreSQL 17.11, this machine, 24 MB) · **Status:** read-only diagnostics done, backup verified, **no data or migration-history changes made**.

Emails are masked. IDs are synthetic UUIDs from this development database.

---

## 1. Authentication diagnostic (`npm run auth:doctor`, read-only)

36 users checked, 3 findings.

### Finding 1: seeded PIA user has the wrong account type (genuinely incorrect)

| Field | Value |
|---|---|
| User | `u1000000-0000-4000-a000-000000000005` (`pia***@nlams.gov.in`) |
| Role / accountType | `PROJECT_IMPLEMENTING_AGENCY` / **`GOVERNMENT_OFFICER`** |
| Organisation | `a1000000-0000-4000-a000-000000000004` `ORG-PIA-NHAI-MUM`, type PROJECT_IMPLEMENTING_AGENCY, ACTIVE |
| Related data | 5 project assignments; its org implements DEMO-MH-PRJ-001…005; 2 expired sessions; last login 2026-09-09 |
| Cause | Old `seed.ts` created PIA users without `accountType` (the default is GOVERNMENT_OFFICER). Fixed in code last stage; the existing row was left untouched. |

Effect of the wrong value, beyond login:
- The **Agency portal rejects it**, and the **Officer portal accepts it** (a portal-separation breach).
- `projects.service` decided "is this a PIA?" from `accountType` alone. So this account could create a project **naming any organisation as implementing agency**, and filter for other agencies' projects.
- `users.service` likewise let it **create Government Officer accounts**.
- The frontend new-project form (`NewProjectModal.tsx`) shows it the officer version.

Already done (code, no DB change, tested): those three backend checks now treat **role OR accountType** as PIA, which closes the privilege gap regardless of the data. There are 3 new regression tests.

**Proposed correction (needs approval):** set `accountType = PIA_USER`.
- Login after: the Agency portal works; the Officer portal is rejected (correct).
- Permissions after: role unchanged (`PROJECT_IMPLEMENTING_AGENCY`), and jurisdiction scope is unchanged (role-based `PROJECT_RESTRICTED`, own-org projects). Only portal selection and UI variants change.

### Finding 2: PIA request ON_HOLD (working as designed; needs an administrator decision, not a data fix)

| Field | Value |
|---|---|
| Request | `b78e17a0-737f-47ba-8c5d-18cb75e0097b`, LAND_ACQUISITION_REQUEST, **ON_HOLD** |
| Routed to | `MH-AREA-01` (Maharashtra / Pune) |
| Held by | `u1000000-0000-4000-a000-000000000001` (Central SUPER_ADMIN) on 2026-09-10 |
| Hold remark | "Put on hold pending additional statutory documents." (audited `HOLD_ONBOARDING_REQUEST`) |
| Organisation | `73e735fb-c6bf-4a01-83da-0d67540b9369` `PIA-MH-5460`, PENDING_APPROVAL, 1 user, 0 projects |
| Applicant | `8ea04e61-73be-42ca-aad9-55a946aafab3` (`lia***@infradev.in`), PIA_USER, inactive |

Before last stage's fix, ON_HOLD could never be approved. Now an authorised administrator (MH area or Central Super Admin) can approve or reject it in the Approvals screen:
- **Approve:** the applicant becomes active, the organisation goes PENDING_APPROVAL → ACTIVE, and the applicant can sign in through the Agency portal only.
- **Reject:** the organisation becomes REJECTED and login shows "request was rejected".

**No automated change is proposed.** This is a statutory review decision, not data repair.

### Finding 3: two "government of Karnataka" organisations (same office, different district spelling; do not auto-merge)

| | `9fcf157e-30bb-4a93-92a6-4104b50eb11b` | `8e42258f-7c19-4277-b9dd-a7809838ee72` |
|---|---|---|
| Type / status | DISTRICT_AUTHORITY / ACTIVE | DISTRICT_AUTHORITY / ACTIVE |
| State / **district** | Karnataka / **"Bangalore"** | Karnataka / **"Bengaluru Urban"** |
| Office PIN (from registration) | 560037 | 560037 |
| Created | 2026-09-08 (officer self-registration) | 2026-09-09 (officer self-registration) |
| Users | 1: `a295f13b-c462-438e-8e33-fa7ce935fb65` (LAO, `cld***@gmail.com`) | 6: LAO ×4, SURVEY, VERIFICATION |
| References | 1 approval request, 2 audit rows | 1 project (NHAI-29), 4 workflow tasks, 6 approval requests, 13 audit rows |
| Projects visible to its officers | **0** (no project lists "Bangalore") | 7 (projects listing "Bengaluru Urban") |

Why two records exist:
- Officer registration reuses an organisation only when name, type, state **and district text** all match.
- The district is free text, so "Bangalore" and "Bengaluru Urban" became two organisations.
- Both requests were routed to `KA-AREA-01` and approved by a Super Admin.

Are they duplicates? Very likely the same real office: same name, same PIN, both self-registered from test accounts. But the data cannot prove it, and the district values differ. So this is **your decision**.

The real defect is broader than these two rows:
- District names are free text everywhere. `KA-AREA-01` lists "Bengaluru", while officers' organisations say "Bangalore" or "Bengaluru Urban", and projects use "Bengaluru" or "Bengaluru Urban".
- Officer scope is matched on this exact text (`jurisdiction.service.ts`, section D). So an officer can log in successfully and see an **empty dashboard**, which is another way an account "doesn't work".

Options:

| Option | DB change | Effect |
|---|---|---|
| **C1 (recommended now)** | None | Leave both. Next code stage: canonical district master list (dropdown) plus a normalisation step, then decide merges on clean data. |
| C2 (if you confirm same office) | Move user `a295f13b…` to `8e42258f…`; set `9fcf157e…` to SUSPENDED (kept for history, not deleted) | That officer goes from seeing 0 projects to the 7 "Bengaluru Urban" projects. Login unchanged. The old org's approval and audit rows keep their history. |

### Related finding: a government office recorded as a project's implementing agency
`NHAI-29` (`ba6be5b9-6da5-44b0-83a7-db13409d488e`, DRAFT) was created by a LAND_ACQUISITION_OFFICER. Its implementing agency defaulted to that officer's own **district authority** (`projects.service.ts`: non-PIA creators default to their own org). Your specification says PIAs create project drafts. **Code gap to decide:** should government officers create projects at all? If so, they should have to pick an organisation of type PROJECT_IMPLEMENTING_AGENCY. No change was made.

---

## 2. Backup (done, verified)

| Item | Value |
|---|---|
| Command | `npm run db:backup --prefix apps/api` (new script `apps/api/scripts/db-backup.js`; credentials passed via environment, never printed) |
| File | `C:\Users\Adarsh\NLAMS-backups\nlams_db_2026-12-10_07-55-12.dump` (outside the repository) |
| Format / size | `pg_dump -Fc --no-owner --no-privileges`, 342,808 bytes |
| `pg_restore -l` | Readable: 584 TOC entries, 65 table-data sections, 206 indexes, 190 constraints, PostGIS extension |
| Row-count check | Dump vs live **identical**: users 36, organizations 18, approval_requests 13, auth_sessions 75, projects 18, audit_logs 51 |
| Note | The dump also contains the disposable `nlams_test` schema used by integration tests. It is harmless on restore. |

Existing backups: none found before this one.

---

## 3. Migration baseline (files prepared; database NOT touched)

### Current state
- `prisma/migrations/` did not exist, and there is no `_prisma_migrations` table (still absent: verified after all work in this stage).
- Live `public` holds 32 Prisma tables, 28 enums, 135 indexes (32 PK + 103), 63 foreign keys, and PostGIS 3.6.2 (owns `spatial_ref_sys` and its CHECK).
- There are **no** custom functions, triggers, views or materialised views, and no geometry columns.
- `prisma migrate diff` (live vs `schema.prisma`) reports no difference.

### Prepared files (new, uncommitted)
- `apps/api/prisma/migrations/0_init/migration.sql`: generated by `prisma migrate diff --from-empty --to-schema-datamodel`. It has 1,194 lines; 32 CREATE TABLE, 28 CREATE TYPE, 103 CREATE INDEX, 63 FK. **No DROP / DELETE / TRUNCATE.** It starts with `CREATE SCHEMA IF NOT EXISTS "public"` and `CREATE EXTENSION IF NOT EXISTS "postgis"`, so PostGIS is preserved for fresh databases.
  - SHA-256 `d4bfb5e86b1c5fd376c2ff920ebea9db59db42899f2f1f734d2d805e1a6dbb17`. **Do not edit this file after approval.** Prisma stores its checksum.
- `apps/api/prisma/migrations/migration_lock.toml` (`provider = "postgresql"`).

### Verification (done)
`npm run db:verify-baseline --prefix apps/api` (new script):
1. Replays `0_init/migration.sql` into the disposable `nlams_test` schema.
2. Compares Prisma's introspection of that schema with live `public`.

Result: **IDENTICAL** (32 models, 28 enums; all fields, defaults, indexes and relations). The comparator was negative-tested: an injected extra column was detected.

### The exact database change on approval
```powershell
cd apps/api
npm run db:backup                                  # fresh backup immediately before
npm run db:verify-baseline                         # must print IDENTICAL
npx prisma migrate resolve --applied 0_init        # the ONLY write
npx prisma migrate status                          # expect: "Database schema is up to date!"
```
`migrate resolve --applied` executes **none** of the SQL in `migration.sql`. It only:
1. creates the bookkeeping table `public._prisma_migrations` (it does not exist yet);
2. inserts **one row**: `migration_name='0_init'`, the file checksum, `finished_at=now()`.

No existing table, row, index or extension is modified.

### Known constraint for later
`prisma migrate dev` needs a **shadow database**, and `nlams_user` has no CREATEDB privilege (confirmed earlier: "permission denied to create database"). Pick one, done once by you as the PostgreSQL superuser:
- `ALTER ROLE nlams_user CREATEDB;` (local development only), **or**
- `CREATE DATABASE nlams_shadow OWNER nlams_user;` and later add `shadowDatabaseUrl = env("SHADOW_DATABASE_URL")` to `schema.prisma`.

`migrate deploy`, `migrate resolve` and `migrate status` do **not** need it.

---

## 4. Exact data change on approval (Finding 1)
```powershell
npm run auth:doctor --prefix apps/api -- --fix
```
Equivalent SQL, inside Prisma:
```sql
UPDATE users SET "accountType" = 'PIA_USER', "updatedAt" = now()
 WHERE id IN ('u1000000-0000-4000-a000-000000000005');          -- 1 row
INSERT INTO audit_logs (action, "entityType", "entityId", "previousState", "newState", ...)
 VALUES ('AUTH_DOCTOR_FIX_ACCOUNT_TYPE', 'User', 'u1000000-0000-4000-a000-000000000005',
         '{"accountType":"GOVERNMENT_OFFICER"}', '{"accountType":"PIA_USER"}', ...);  -- 1 row
```
Option C2 (only if you choose it):
```sql
UPDATE users SET "organizationId" = '8e42258f-7c19-4277-b9dd-a7809838ee72', "updatedAt" = now()
 WHERE id = 'a295f13b-c462-438e-8e33-fa7ce935fb65';
UPDATE organizations SET status = 'SUSPENDED', "isActive" = false, "updatedAt" = now()
 WHERE id = '9fcf157e-30bb-4a93-92a6-4104b50eb11b';
-- plus one audit_logs row per change
```

---

## 5. Rollback plan

| Change | Targeted rollback | Full recovery |
|---|---|---|
| Baseline (`migrate resolve`) | `DROP TABLE public._prisma_migrations;` (bookkeeping only, no application data) | Restore the backup |
| Finding 1 fix | `UPDATE users SET "accountType"='GOVERNMENT_OFFICER' WHERE id='u1000000-0000-4000-a000-000000000005';` | Restore the backup |
| C2 | Move the user back to `9fcf157e…` and set that org to ACTIVE | Restore the backup |

**Full restore procedure (local).** Never restore over a database that is in use.
1. Stop the API.
2. As superuser: `CREATE DATABASE nlams_restore OWNER nlams_user;`
3. `pg_restore --no-owner -d nlams_restore "C:\Users\Adarsh\NLAMS-backups\nlams_db_2026-12-10_07-55-12.dump"`
4. Check row counts, then point `DATABASE_URL` at `nlams_restore` (or rename the databases).

The original is kept until the restore is confirmed.

---

## 6. Awaiting your approval (nothing below has been run)
1. Migration baseline: `prisma migrate resolve --applied 0_init`.
2. Finding 1: `auth:doctor --fix`.
3. Finding 3: C1 (no change) or C2.
4. Finding 2: administrator decision in the UI (not a script).
5. Shadow-database privilege (a superuser action by you).
6. Remote Supabase: not in scope; nothing prepared to run remotely.
