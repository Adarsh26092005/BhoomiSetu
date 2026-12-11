# NLAMS Repository Audit

**Date:** 2026-12-10 · **Branch:** `main` @ `0a0d4dd` · **Project:** NLAMS / SIH26016. This is not LandClarity, and it contains no marketplace code.
**Method:** source inspection, read-only queries against the local `nlams_db`, and actual build, lint and test runs. Earlier reports were not taken on trust.

## 1. Repository layout

| Path | Status | Notes |
|---|---|---|
| `package.json` (root) | npm workspaces `apps/*`, `packages/*` | No root scripts. No root README. |
| `apps/api` | **Real.** NestJS 11, Prisma 6, PostgreSQL + PostGIS | 9 modules: health, auth, jurisdiction, organizations, users, projects, parcels, workflow, database |
| `apps/web` | **Real.** React 19, Vite 8, Tailwind v4, TanStack Query, Zustand, MapLibre, Recharts | Several domains are mock-only (see §3) |
| `apps/ai-service` | **Empty skeleton** | Folders only (`app/api`, `core`, `schemas`, `services`, `models`, `tests`), no files |
| `packages/shared` | **Empty skeleton** | `src/constants`, `schemas`, `types` folders, no files |
| `infrastructure/docker`, `infrastructure/nginx` | **Empty** | No Docker Compose, no Dockerfiles |
| `scripts/` | Empty | |
| `.github/workflows` | **Absent** | No CI |
| `docs/` | 4 documents (API, architecture, database, jurisdiction security) | Now also `docs/audit/*` |

## 2. Backend (apps/api)

| Area | Finding |
|---|---|
| Auth | Email + bcrypt password. NLAMS-issued JWT access token (15 min) plus rotating refresh token stored as a SHA-256 hash in `auth_sessions`. Three portals: OFFICER, AGENCY, ADMIN. Global `JwtAuthGuard` and `RolesGuard`. **No Firebase.** |
| Jurisdiction | `JurisdictionService` (~1.2k lines). Area-scoped Super Admins (`KA-AREA-01`, `MH-AREA-01`, Central) and `/jurisdiction/my-scope`. Large unit spec. |
| Organisations / onboarding | Officer and PIA self-registration, `ApprovalRequest` approve/reject/hold, org suspend/activate. **Several state-machine defects; fixed, see AUTH_LOGIN_ROOT_CAUSE.md.** |
| Projects / Parcels / Workflow | Real CRUD and status transitions with jurisdiction filtering. Workflow tasks partly real. |
| Compensation, Possession, R&R, Documents, Notifications | **Prisma models exist; no NestJS module, controller or service.** |
| Swagger | Enabled outside production at `/api/v1/docs`. Only 2 tags declared. |
| Redis / BullMQ / Socket.IO | Redis config file only. No queue, socket or cache code. |
| Database | `schema.prisma`: 32 tables, PostGIS extension enabled, but **no geometry columns** (GIS stored as JSON). **No `prisma/migrations` folder and no `_prisma_migrations` table**: the schema was applied with `db push`. Live DB matches the schema exactly (`migrate diff --exit-code` = 0). |
| pgvector | Not installed, not referenced. |
| Seeds | `seed.ts` + `demo-seed.ts`: synthetic KA/MH data. **They rewrote passwords and account states on every run; fixed.** |
| Tests | 11 unit suites (148 tests, all passing at baseline). 5 "e2e" suites that use **in-memory Map mocks**, not a database. Added a real-database integration suite. |
| Config | JWT secrets fell back to hard-coded dev strings in every environment. Now fatal in production. |

## 3. Frontend (apps/web)

| Service | Backend? |
|---|---|
| auth, organizations, approval, users, projects, parcels | Real API |
| workflow | Mixed: API plus mock fallbacks |
| compensation, possession, rehabilitation, documents, gis, analytics | **Mock only** (`src/mock/*`) |

Other findings:
- Login pages were pre-filled with non-existent demo accounts. The Admin page shipped seeded Super Admin passwords in the bundle. Fixed.
- There was no token refresh and no 401 handling. Fixed.
- No frontend tests (no Vitest or Playwright configured).
- No Firebase SDK.
- Build passes. One chunk exceeds 500 kB (code splitting recommended).

## 4. Baseline verification (before any change)

| Check | Result |
|---|---|
| API type-check (`apps/api` TypeScript 5.9) | Pass |
| `npx tsc` from repo root | Fails with TS5101 (`baseUrl` deprecated): the root hoists TypeScript 6. Use the API's own `node_modules/.bin/tsc`. |
| API unit tests | 148/148 pass |
| Web build | Pass (chunk-size warning) |
| Web lint (oxlint) | 0 errors, warnings only |

## 5. Previously unfinished work found

- README promises `prisma migrate dev --name init_nlams_domain_schema`; it was never run (no migrations).
- `apps/ai-service`, `packages/shared` and `infrastructure/*` were scaffolded and never filled.
- Compensation, possession, R&R and document UIs were built against mock data; their backend modules were never written.
- The `SystemHealth` and `Notification` models are unused by any service.
- No TODO/FIXME markers in source. Unfinished work is visible only as empty folders and mock services.
- The original prompts for earlier steps are not in the repository, so the gaps above are inferred from the code against the project specification.
