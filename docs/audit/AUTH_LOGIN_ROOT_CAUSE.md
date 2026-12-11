# Recurring Login Failure: Root-Cause Analysis

**Status:** Root causes identified and fixed in the legacy (email + password + NLAMS JWT) system. Firebase migration not started (see "Firebase" below).
**Investigated:** 2026-12-10, against branch `main` @ `0a0d4dd` and the local `nlams_db` database (read-only inspection).

## Symptom reported

- Government Officer accounts "stopped working" after a while.
- Credentials that had worked were later rejected.
- The workaround was to register a new account.
- Seen on the Officer, PIA and Admin portals.

## Evidence from the local database (read-only queries)

| Observation | What it shows |
|---|---|
| All 14 seeded `@nlams.gov.in` accounts have the identical `updatedAt` (2026-09-10 02:08 UTC), hours after several of them had logged in. | `prisma db seed` was re-run and rewrote every seeded account at once. |
| 7 self-registered `LAND_ACQUISITION_OFFICER` accounts in two days; 3 created on 2026-09-10 alone (04:14, 06:33, 07:30), each used for 1–2 logins and then abandoned. | The "create a new account" workaround, confirmed in data. |
| The self-registered PIA account logged in 14 times over the same period without trouble. | The backend password check itself is not the problem. |
| `auth_sessions`: 75 rows, 0 currently valid. No failed-login records anywhere. | Failed logins were never recorded, so the failures could not be diagnosed after the fact. |
| Seeded PIA user `pia.officer@…` has `accountType = GOVERNMENT_OFFICER`. | Cannot use the Agency portal; can wrongly use the Officer portal. |
| `_prisma_migrations` table does not exist; live schema matches `schema.prisma` exactly. | Schema has been applied with `prisma db push`; there is no migration history. |

## Root causes (in order of impact)

### RC1 — Sessions silently expired after 15 minutes (frontend)
- The access token lives 15 minutes (`JWT_ACCESS_EXPIRATION=15m`).
- The frontend stored the refresh token but **never called `/auth/refresh`**.
- `isAuthenticated: true` was persisted in `localStorage` forever, so the app kept showing the dashboard while every API call returned `401`. Nothing caught a `401`.
- To the user this looks exactly like "my account stopped working."

### RC2 — Login pages were pre-filled with accounts that do not exist
- Officer portal and the combined login page started with `ananya.rao@nlams.gov.in` / `demoPassword123`. Agency portal: `liaison@nhai.gov.in` / `demoPassword123`. **Neither account exists** in any seed or in the database.
- The password field is masked, so it *looks* already filled. Typing only the email and pressing Login sends `demoPassword123` and returns "Invalid credentials."
- The "Quick Demo" buttons always failed for the same reason.
- The Admin page shipped a real seeded Super Admin password inside the JavaScript bundle.

### RC3 — Re-running the seed reset real accounts
- `prisma/seed.ts` and `prisma/demo-seed.ts` used `upsert` with an `update` block that rewrote `passwordHash`, `isActive`, `role` and `organizationId` on every run.
- Any changed password on a seeded account was reverted, and any deactivated seeded account was re-activated.
- `ka.pia.officer@…` was moved between two organisations on every run (seed.ts → district collectorate, demo-seed.ts → PIA org).
- Seeded PIA users were created without `accountType: PIA_USER`.
- There was no guard against running the seed in production.

### RC4 — Account-approval state machine had dead ends
- A request placed **On Hold** could never be approved (approve only accepted `PENDING`). The applicant was stuck and had to register again.
- Approving an officer who had joined an existing organisation set that organisation to `ACTIVE`, even if it was `SUSPENDED` or `REJECTED`.
- Officer registration could attach a new officer to an existing `REJECTED`/`SUSPENDED` organisation with the same name.
- PIA approval activated **every** user in the organisation, including users an admin had deliberately deactivated.
- Suspending an organisation set `isActive=false` on all its users; re-activating the organisation did **not** restore them. Their accounts stayed locked for good.

### RC5 — Server checks were inconsistent between login and later requests
- Organisation status was checked at login only. The JWT strategy and token refresh ignored it.
- Pending applicants saw "Account is deactivated" instead of "pending approval," which made a pending account look broken.

### RC6 — Logout did not log out
- The header's Logout cleared the in-browser store only. It did not revoke the server session.
- It also left `nlams_access_token` in `localStorage`, and `api-client` preferred that key over the store's token.

### Not a cause (ruled out)
- API base URL and port: `VITE_API_BASE_URL` matches the API's `PORT` and `API_PREFIX`.
- Email normalisation: lower-cased and trimmed consistently in login, registration and user management.
- Database resets since 2026-09-08: the oldest rows date from then and all still exist. Accounts created before that date may have been lost to an earlier reset; this cannot be verified from the current data.

## Changes

| Root cause | Fix | Files |
|---|---|---|
| RC1 | API client refreshes the access token once on `401` (one shared request for parallel calls) and retries. If refresh fails, it signs out and the login page says why. A restored session is checked with `/auth/me` at app start. | `apps/web/src/services/api-client.ts`, `store/auth.store.ts`, `providers/AppProviders.tsx` |
| RC2 | Login pages start empty. Demo/"quick sign-in" buttons removed. No passwords in the bundle (verified by scanning `dist/`). | `apps/web/src/pages/auth/{Login,OfficerLogin,AgencyLogin,AdminLogin}Page.tsx` |
| RC3 | Seeds are create-only for users, organisations and super-admin assignments. Production guard added. PIA users get `accountType: PIA_USER`. `ka.pia.officer` is defined only once. | `apps/api/prisma/seed.ts`, `demo-seed.ts` |
| RC4 | ON_HOLD requests can be approved. Approval refuses SUSPENDED/REJECTED organisations and activates only the applicant. A PENDING organisation is activated only on approval. New officers never join REJECTED/SUSPENDED organisations. Suspend no longer rewrites user flags. | `apps/api/src/organizations/organizations.service.ts` |
| RC5 | One shared rule (`account-status.ts`) is used by login, refresh and `JwtStrategy`. Pending, rejected and suspended accounts get specific messages. | `apps/api/src/auth/account-status.ts`, `auth.service.ts`, `strategies/jwt.strategy.ts` |
| RC6 | Logout revokes the server session and clears local state and query cache. The legacy `nlams_access_token` key is removed. The new user's data is never mixed with a previous user's cache. | `apps/web/src/services/auth.service.ts`, `hooks/use-auth.ts`, `components/layout/Header.tsx` |
| Diagnosis | `LOGIN_SUCCESS` / `LOGIN_FAILED` (with reason code) / `LOGOUT` written to `audit_logs`. No passwords, no tokens, and unknown emails stored only as a SHA-256 hash. | `auth.service.ts` |
| Found by tests | Login and registration rejected emails with surrounding spaces as "invalid email" (validation ran before trimming). | `auth/dto/login.dto.ts`, `organizations/dto/*-register.dto.ts` |
| Hardening | The API refuses to start in production without JWT secrets. | `config/configuration.ts` |
| Tooling | `npm run auth:doctor` (read-only; `--fix` corrects PIA accountType only, audited). | `prisma/auth-doctor.ts` |

**Database changes:** none to the schema. No data in `nlams_db` was modified by this work.

**Firebase changes:** none yet. Design and migration plan are in `docs/architecture/ARCHITECTURE_DECISIONS.md` (ADR-002).

### Data in your local database that still needs a decision
`npm run auth:doctor` (read-only) reported:
1. `pia.officer@…`: wrong accountType. Fixed by `npm run auth:doctor -- --fix`.
2. `lia***@infradev.in`: PIA request ON_HOLD. It can now be approved or rejected from the approvals screen.
3. Two organisations named "government of Karnataka" (DISTRICT_AUTHORITY). Officers are split across them; merging needs an administrator decision.

### Remaining limitations
- Rejected applicants cannot re-apply with the same email (the account still exists). This needs a policy decision.
- Users individually deactivated by the old org-suspend code are not re-activated automatically. The doctor lists them.
- Firebase-specific tests (token revocation, emulator, UID linking) wait for ADR-002.
- **Free-text district names (found 2026-12-10):** officer scope is matched on the organisation's district text ("Bangalore" vs "Bengaluru Urban" vs "Bengaluru"). An officer can sign in and see an empty dashboard. Fix: a canonical district master list. See `DB_BASELINE_AND_ACCOUNT_RECONCILIATION.md`, Finding 3.
- **PIA detection by accountType only (found and fixed in code 2026-12-10):** a PIA-role user stored as GOVERNMENT_OFFICER bypassed PIA limits in projects and users. Checks now use role OR accountType. The one affected seeded row awaits the approved `auth:doctor --fix`.
- No frontend automated tests exist yet. The refresh flow is verified by build and type-check plus backend integration tests, not by a browser test.
