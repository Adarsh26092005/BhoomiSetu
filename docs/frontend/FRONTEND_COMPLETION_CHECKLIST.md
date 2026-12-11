# NLAMS frontend completion checklist

Status key: ✅ done and verified · 🟡 partly done · ⬜ not started · ⛔ blocked (reason given)

Last updated: 2026-12-10. Nothing in this work has been committed.

## 0. Inspection findings (start of this phase)

| Module | Backend API before | Frontend data source before |
|--------|--------------------|-----------------------------|
| Auth, Jurisdiction | real | real |
| Projects (+summary, activity, assignments) | real | real, but the activity panel used mock notifications/audit |
| Parcels (+geometry) | real, read-only | real, but **errors were swallowed → empty list** |
| Workflow tasks | real | real, but **fell back to mock tasks on API error** |
| Organisations, Users, Approval requests | real | real |
| Documents | no controller (50 rows in DB) | mock, unlabelled |
| Compensation | no controller (26 assessments) | mock, unlabelled |
| Possession | no controller (9 records) | mock, unlabelled |
| R&R | no controller (1 case) | mock, unlabelled |
| Audit | no controller | mock audit feed on the dashboard |
| Notifications | no controller | hardcoded badge "4", permanent red dot |
| GIS | parcels API carries `spatialGeometry` | 100 % mock SVG |
| Analytics | no endpoint | computed from mock fixtures |

All DB projects and parcels are seeded **synthetic demo records** (`DEMO-KA-*`, `DEMO-MH-*`, `metadata.isSyntheticParcel`).

## 1. Foundation
- ✅ Design tokens: brand teal accent (`--color-brand-*`), navy rail, semantic green/amber/red, card shadows, global `:focus-visible`, reduced motion. Existing tokens kept.
- ✅ Shared UI: `PageHeader` (breadcrumbs), `Card`, `StatCard`, data states (`Skeleton`, `TableSkeleton`, `EmptyState`, `ErrorState`, `PermissionDenied`, `RequestErrorState`, `ActionUnavailable`), `DemoDataNotice`/`DemoTag`, `ConfirmDialog`, toasts, `Pager`. Button variants `dark`/`danger`/`success`.
- ✅ Shell: dark navy sidebar with role-based groups and **live** counters only, collapse, mobile drawer (Esc closes), skip link, focus moved on route change. Header search → Projects `?q=`; bell shows real unread count; user menu.
- ✅ Route-level code splitting (every page except landing/login/404). Main bundle 754 kB → 352 kB (105 kB gzip). MapLibre (973 kB) and Analytics (247 kB) load only on their pages.
- ✅ Global mutation error toast; queries don't retry on 401/403/404.

## 2. Core demo journey
- ✅ Role dashboards for all 12 roles from real APIs (tile shows "Unavailable" on error — never zero).
- ✅ Projects list/detail; header search wired; activity panel now reads `GET /projects/:id/activity`.
- ✅ GIS: MapLibre + OSM basemap, real parcel polygons, URL filters (project/status/district/parcel), search, legend, list ↔ map selection sync, fit-all, clear selection, details panel, synthetic-data notice.
- ✅ Parcel boundary cards (parcel, possession, R&R detail) draw the **stored** polygon or an explicit "No boundary on record" state. Previous fake pin with Chennai fallback coordinates and "PostGIS Synced" claim removed.
- ✅ Documents: real read API (no storage keys exposed; PIA cannot see internal-only).
- ✅ Workflow actions: no mock fallback; confirm dialogs; remarks required for reject/hold; states clearly that project lifecycle status is not changed; decisions write an audit row and notifications.
- ✅ Audit: real read API with scope, redaction, filters, deep links (`?entityType=&q=`).
- ✅ Notifications: real list, unread count, mark read / mark all (own only).

## 3. Remaining modules
- ✅ Compensation / Possession / R&R / Documents: real read APIs. Write actions don't exist server-side, so buttons are replaced by an "Action not yet available" notice (`SERVER_WRITES_ENABLED = false` in `services/server-actions.ts`). No fake approvals, disbursements or certificates.
- ✅ Detail pages show permission-denied / error / not-found states correctly.
- 🟡 Analytics: still computed from bundled fixtures. Labelled "prototype — figures are not from the NLAMS database" on the page and in the nav. Needs a server analytics endpoint to become real.
- 🟡 AI Assistant: placeholder page, removed from navigation.
- 🟡 Not every older page has been migrated to `PageHeader`/shared states (Organizations, Users, Parcels list use their original layouts).
- ⬜ Old mock GIS components (`components/gis/Gis*.tsx`, `hooks/use-gis.ts`, `services/gis.service.ts`) are unused and excluded from the bundle; left in place, not deleted.

## 4. Quality (latest run)
- ✅ Frontend: `tsc` 0 errors; `vite build` OK; oxlint 0 errors / 16 warnings (pre-existing files except 2 in `toast.tsx`).
- ✅ Backend: `tsc` 0 errors; `nest build` OK; oxlint 0 errors.
- ✅ Backend unit 170/170, e2e 48/48, integration 54/54 (3 suites; `records-api` 19 tests).
- ✅ Live API smoke test: 9 role accounts log in; 12 read endpoints return 200 for each; no `storageKey`/`passwordHash`/`ipAddress`/`userAgent` in any response; scoping matches jurisdiction.
- ✅ Dev server serves all SPA routes; every changed module compiles in Vite; CORS allows the web origin; OSM tiles reachable.
- ⛔ Visual browser check: no browser-automation tool in this environment. Needs a manual pass (see final report).

### Bugs found and fixed during verification
1. **Possession hidden from national users** — `OR: [{ project: {} }, …]` matches nothing in Prisma; changed to `project: { is: … }`. Integration test now asserts central total = DB total.
2. **Parcel project filter rejected real ids** — `ParcelQueryDto.projectId` was `@IsUUID`, but seeded ids are slugs (`prj-ka-demo-002`) → 400 on GIS/project parcel lists. Now `@IsString @MaxLength(64) @Matches(/^[A-Za-z0-9_-]+$/)`; regression test added.

3. **Unit tests timing out intermittently** — services hash with bcrypt cost 12; under parallel Jest workers a hash exceeded the 5 s default. `apps/api/jest.config.ts` now sets `testTimeout: 30000` (test-only; production cost unchanged).

## 5. UI/UX targeted corrections (2026-12-11)
A broader redesign was reverted at the user's request; the original NLAMS design (dark sidebar rail, header, landing page, cards, colours) is restored and only these corrections are applied:
- ✅ SIH 2026 / SIH26016 removed from the landing page, login and register pages, analytics header (0 matches in `src`, `index.html`).
- ✅ Header: notification bell (now a dropdown, `components/layout/NotificationsMenu.tsx`) and profile menu sit at the far right; search stays next to the logo.
- ✅ Sidebar: nav scrolls on its own (`.scroll-rail` thin scrollbar, bottom padding), data-scope card and Collapse stay pinned below it; design unchanged.
- ✅ Logins: Officer, PIA and Super Admin share the original Government Officer card (`components/auth/PortalSignIn.tsx`); the "PORTAL" badges are removed; each keeps its own logo tile, wording and `loginType`. Super Admin is now light like the others.
- ✅ Light mode only: `color-scheme: light` in `:root`.
- ✅ Browser-verified with headless Chrome: 25/25 checks (three logins, cross-portal rejection, header alignment at 390/820/1440 px, both dropdowns, sidebar scroll at 620 px height, collapse 64/256 px, mobile drawer, 5 roles), no console errors.
- 🟡 Landing page still mentions AI-assisted delay prediction and DBT disbursement, which the system does not implement.

## Blockers that need a business decision
See `docs/audit/DB_BASELINE_AND_ACCOUNT_RECONCILIATION.md` R1–R10 (district spelling, PIA eligibility policy, NHAI-29, ON_HOLD request). Write APIs for documents, compensation, possession and R&R need a design decision (audit trail, approval chain, file storage) before they are built.
