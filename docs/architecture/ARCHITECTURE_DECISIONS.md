# NLAMS Architecture Decision Records

## ADR-001: Account status is enforced in one place (accepted, implemented 2026-12-10)
`apps/api/src/auth/account-status.ts` decides whether an account may use NLAMS. Login, token refresh and `JwtStrategy` (every request) all call it.
- `User.isActive` and `Organization.status` are independent.
- Suspending an organisation no longer rewrites its users' `isActive` flags. It blocks them through this rule instead, so re-activating the organisation restores exactly the users who were active before.
- **Migration impact:** none (no schema change). Users deactivated by the old suspend code stay deactivated; `npm run auth:doctor` lists them for administrator review.

## ADR-002: Firebase Authentication as identity provider (accepted, NOT yet implemented)
**Why not yet:** there is no Firebase project configuration in this repository. The recurring login failures were caused by NLAMS logic, not by the password mechanism (see `docs/audit/AUTH_LOGIN_ROOT_CAUSE.md`). Those causes had to be fixed first, and the fixes carry over to Firebase unchanged.

Design for the next stage:
1. Add `firebaseUid String? @unique` to `User` through a reviewed Prisma migration (requires ADR-003 first).
2. React uses the Firebase Web SDK for sign-in. The ID token is sent as `Authorization: Bearer`.
3. A new `FirebaseAuthGuard` / strategy verifies the token with Firebase Admin `verifyIdToken`. It uses `checkRevoked=true` for privileged operations (approvals, role changes, payments).
4. The verified UID is mapped to the NLAMS user. Then ADR-001's `getAccountBlockReason`, portal checks, roles and jurisdiction run exactly as today. **Firebase proves identity; PostgreSQL decides permissions.** Custom claims are not the source of truth.
5. NLAMS refresh tokens and `auth_sessions` are retired for Firebase users: Firebase owns token refresh. `auth_sessions` stays during the migration window only.
6. Feature flag `AUTH_PROVIDER=legacy|firebase|dual`. **Correction (2026-12-10, verified against the Firebase docs):** Firebase `importUsers()` supports BCRYPT hashes directly. Existing users are therefore imported with their current password hashes (uid = NLAMS user id) and keep their passwords, with no forced reset. The earlier "link after legacy login" idea is only a fallback. Full plan: `FIREBASE_AUTH_INTEGRATION_PLAN.md`.
7. Rollback: switch the flag back to `legacy`. `passwordHash` is kept until every active user has a `firebaseUid` and the team signs off.
8. Tests use the Firebase Auth Emulator, never real accounts.

## ADR-003: Adopt Prisma migrations with a baseline (files prepared and verified 2026-12-10; database write awaiting approval; see docs/audit/DB_BASELINE_AND_ACCOUNT_RECONCILIATION.md)
The schema is currently applied with `prisma db push` (there is no `_prisma_migrations` table). The live `nlams_db` matches `schema.prisma` exactly (verified with `prisma migrate diff --exit-code`).

Plan:
1. Back up with `pg_dump`.
2. `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/0_init/migration.sql`
3. `prisma migrate resolve --applied 0_init`. This records the baseline in the database without changing any tables.
4. From then on, use `prisma migrate dev` for every change. PostGIS geometry columns, pgvector and triggers go in reviewed SQL migrations.

This becomes the single migration history. The Supabase CLI will not keep a second one.

## ADR-004: Supabase as managed PostgreSQL (accepted, BLOCKED on credentials)
- NestJS remains the only application-facing data path.
- Prisma uses `DATABASE_URL` (pooler) and `DIRECT_URL` (migrations).
- No Supabase keys go into React or Flutter.
- RLS is added only as defence in depth, with tests.
- Nothing moves to a remote database until ADR-003 is in place, a backup exists and you confirm.

## ADR-005: Real-database integration tests in an isolated schema (accepted, implemented)
`apps/api/test/integration` rebuilds a `nlams_test` schema from `schema.prisma` on each run.
- It refuses any target that does not end in `_test` and refuses `NODE_ENV=production`.
- The local DB user cannot create databases and Docker is not installed, so a schema is used instead of a separate database. Set `TEST_DATABASE_URL` to use a dedicated database or Testcontainers later.
