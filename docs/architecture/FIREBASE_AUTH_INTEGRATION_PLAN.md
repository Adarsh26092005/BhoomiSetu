# Firebase Authentication Integration Plan (NOT STARTED: planning only)

**Status:** no Firebase package installed, no auth code changed, no schema changed.
**Prerequisites:** (1) migration baseline approved and recorded (`DB_BASELINE_AND_ACCOUNT_RECONCILIATION.md`); (2) a Firebase project (web config plus a service-account key file kept outside the repo).
**Already on this machine:** Java 21 and firebase-tools 15.32, enough to run the Auth Emulator.

## Target flow
```
React (Firebase Web SDK) ── sign in ──> Firebase Auth ── ID token (1 h, auto-refreshed by SDK)
   │ Authorization: Bearer <ID token>
   ▼
NestJS FirebaseAuthGuard ── verifyIdToken(token, checkRevoked?) ──> decoded uid
   ▼
PostgreSQL: users WHERE "firebaseUid" = uid
   ▼
getAccountBlockReason(user, org)      ← existing auth/account-status.ts, unchanged
   ▼
@Roles / RolesGuard + JurisdictionService + project checks  ← unchanged
   ▼
Controller
```
**Firebase proves identity. PostgreSQL alone grants permissions.** Custom claims are never used as the authority for roles, organisation or jurisdiction.

## What exists today and how it maps

| Current piece | Firebase stage |
|---|---|
| `User` (id, email, passwordHash, isActive, role, accountType, organizationId) | Add `firebaseUid String? @unique` and `firebaseLinkedAt DateTime?`. `passwordHash` stays (made nullable in a later migration, after cut-over). |
| `AuthSession` + NLAMS refresh tokens | Not used for Firebase users; Firebase owns refresh. The table is kept during migration, then retired. |
| `JwtStrategy` (passport) + global `JwtAuthGuard` | New global guard chooses the verifier by `AUTH_PROVIDER`. `@Public()`, `@Roles()` and `@CurrentUser()` keep working, so **controllers do not change**. |
| `POST /auth/login` (password + portal) | New `POST /auth/session`: ID token + `loginType` → portal check + status check + `LOGIN_SUCCESS/FAILED` audit → returns profile and jurisdiction scope. No NLAMS token issued. |
| `account-status.ts` | Reused as-is: one rule for every request. |
| Frontend `api-client` refresh-on-401 | `getIdToken()` per request (SDK refreshes). On 401, `getIdToken(true)` once, then sign out with notice. Same UX contract as today. |
| Approval flow (`approveApprovalRequest`) | Unchanged logic. It also requires the applicant's Firebase email to be verified. |

## Phases

### Phase 0: configuration (you; no code)
Firebase Console:
1. Create the project.
2. Enable Email/Password sign-in.
3. Add a Web app.
4. Under Authentication settings: enable **email enumeration protection**; restrict authorised domains to `localhost` and your real domains.
5. For MFA: upgrade to **Firebase Authentication with Identity Platform** (required for SMS/TOTP MFA).

Local config (values never pasted into chat or committed):
- `apps/web/.env`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`. These are public client identifiers, but keep them in `.env`.
- Service-account key: save the downloaded JSON to `C:\Users\Adarsh\secrets\nlams-firebase-admin.json`, **outside the repo**.
- `apps/api/.env`: `GOOGLE_APPLICATION_CREDENTIALS=C:\Users\Adarsh\secrets\nlams-firebase-admin.json`, `FIREBASE_PROJECT_ID=...`, `AUTH_PROVIDER=legacy`.
- Never put the key JSON in an env var, in the frontend, or in Git. `.gitignore` already excludes `.env*`; add `*firebase-admin*.json` as a belt-and-braces rule.

### Phase 1: schema (after baseline approval)
Migration `1_firebase_identity`:
```sql
ALTER TABLE "users" ADD COLUMN "firebaseUid" TEXT, ADD COLUMN "firebaseLinkedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "users_firebaseUid_key" ON "users"("firebaseUid");
```
Additive and nullable. No existing row changes. Rollback: drop the index and the two columns.

### Phase 2: backend
- `firebase-admin` in `apps/api`.
- `FirebaseAdminModule`: initialise from `GOOGLE_APPLICATION_CREDENTIALS`, or from `FIREBASE_AUTH_EMULATOR_HOST` in tests. **Refuse to start** if the emulator variable is set while `NODE_ENV=production` (emulator tokens are unsigned).
- Global guard driven by `AUTH_PROVIDER = legacy | dual | firebase`:
  - `legacy`: today's JWT path (default; nothing changes until switched).
  - `dual`: accept either token, for the migration window.
  - `firebase`: Firebase only.
- Revocation policy (decision needed; recommendation shown):
  - `checkRevoked: true` on **all non-GET requests** and on `/auth/session`. That costs one Firebase round-trip; acceptable for state-changing government actions.
  - GETs rely on the 1-hour token lifetime **plus** the per-request PostgreSQL status check. Deactivation and suspension therefore still take effect immediately.
- Error mapping: `auth/id-token-expired` → 401 "session expired"; `auth/id-token-revoked` / `auth/user-disabled` → 401 "access revoked"; unknown `firebaseUid` → 401 "no NLAMS account" (never auto-created).

### Phase 3: provisioning (institutional accounts)
- **Registration:** the client creates the Firebase user (`createUserWithEmailAndPassword`) and sends the verification email. It then calls the existing register endpoint **with the ID token instead of a password**. The backend creates the PENDING NLAMS user with `firebaseUid` from the verified token. **Passwords never reach NLAMS.** A Firebase identity alone grants nothing: the account stays inactive until approved, exactly as now.
- **Approval:** unchanged, plus a check that the applicant's email is verified.
- **Admin-created users** (`POST /users`): the backend calls `admin.auth().createUser` and sends a password-setup link (`generatePasswordResetLink`). Admins never set passwords.
- **Citizen/landowner accounts:** out of scope. If needed later, a separate `AccountType` with no government role, its own portal and its own guard path. Never reuse officer registration.

### Phase 4: migrating existing users (verified against Firebase docs, 2026-12-10)
Firebase Admin `importUsers()` **supports bcrypt hashes directly**:
- `hash: { algorithm: 'BCRYPT' }`, with no rounds or salt parameters;
- `passwordHash` passed as a Buffer;
- up to 1000 users per call;
- caller-chosen `uid`;
- the password is re-hashed by Firebase on first sign-in.

So **existing users keep their current passwords; no forced reset is needed.** (This corrects ADR-002's earlier assumption.)

Procedure (script `prisma/firebase-import.ts`, dry-run by default):
1. `npm run auth:doctor` must report no duplicate or uppercase emails. Firebase import does **not** de-duplicate emails.
2. Take a backup.
3. Import with `uid = users.id` (stable 1:1 mapping) and `emailVerified: false`, in batches of ≤1000. Record `successCount`, `failureCount` and per-user errors. **Re-importing an existing uid overwrites it**, so the script skips users that already have a `firebaseUid`.
4. Set `firebaseUid = id` and `firebaseLinkedAt = now()` only for users Firebase reported as imported.
5. Switch to `AUTH_PROVIDER=dual` and let users sign in via Firebase.
6. Once every active user has signed in via Firebase, switch to `firebase`.
7. Clear `passwordHash` in a later, separately approved migration.

To verify before running against the real project:
- whether node-bcrypt's `$2b$` prefix is accepted (the docs don't specify);
- whether the Auth Emulator honours BCRYPT import.

Test both with synthetic users. If the emulator doesn't support it, use a separate non-production Firebase project.

Rollback at any point: set `AUTH_PROVIDER=legacy`. Password hashes are still present until the final step.

### Phase 5: session revocation and status changes

| Event | NLAMS (immediate) | Firebase |
|---|---|---|
| User deactivated | `isActive=false` → blocked on next request | `revokeRefreshTokens(uid)` |
| Organisation suspended | blocked via `account-status.ts` | `revokeRefreshTokens` for its users |
| Role / jurisdiction changed | read from DB every request | `revokeRefreshTokens` (forces fresh session) |
| Logout | client `signOut()` | optional `revokeRefreshTokens` ("sign out everywhere" button) |

Accounts are **not** disabled in Firebase on suspension. NLAMS stays the single authority, and re-activation needs no Firebase sync.

### Phase 6: MFA for privileged roles
- Required for SUPER_ADMIN, CENTRAL_OFFICER, STATE_OFFICER, DISTRICT_OFFICER and FINANCE_OFFICER (proposed list; confirm).
- Enforced server-side: decoded token `firebase.sign_in_second_factor` must be present for these roles, otherwise 403 `MFA_REQUIRED`. The frontend then shows TOTP enrolment.
- Needs Identity Platform (Phase 0, step 5).

### Phase 7: tests (Firebase Auth Emulator; no real accounts)
- `firebase.json` with the auth emulator on port 9099. Run with `firebase emulators:exec --only auth "npm run test:integration --prefix apps/api"`.
- Port the 23 existing integration scenarios to emulator-issued tokens. Add:
  - invalid, expired and revoked token;
  - unknown `firebaseUid`;
  - duplicate link;
  - unverified email cannot be approved;
  - MFA-required role without a second factor;
  - emulator variable refused in production;
  - `dual` mode accepts both token types.
- Frontend: Vitest for the api-client 401 → `getIdToken(true)` → sign-out path.

## Decisions needed from you
1. Revocation policy: `checkRevoked` on all non-GET requests (recommended) or on all requests.
2. MFA role list.
3. Should logout sign out all devices?
4. Is a citizen/landowner portal in scope? If so, design it separately.
