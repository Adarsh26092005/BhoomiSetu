# NLAMS Implementation Gap Analysis

Status labels: **TESTED** = implemented and covered by passing tests · **UNVERIFIED** = implemented, no meaningful tests · **PARTIAL** · **FRONTEND ONLY** · **BACKEND ONLY** · **NOT IMPLEMENTED** · **BLOCKED** (needs external credentials or a decision).

| # | Requirement | Existing implementation | Verification | Gap | Required change | Priority |
|---|---|---|---|---|---|---|
| 1 | Authentication (legacy password + JWT) | auth module, 3 portals, refresh rotation | **TESTED** (unit + real-DB integration, 2026-12-10) | Root causes RC1–RC6 fixed | Keep until the Firebase cut-over | Done |
| 1b | Firebase Authentication | none | **NOT IMPLEMENTED / BLOCKED** | No Firebase project config | See ARCHITECTURE_DECISIONS ADR-002 | P1 |
| 2 | Organisation registration & approval | officer/PIA register, approve/reject/hold | **TESTED** (integration) | Fixed hold dead end, org re-activation, over-activation | Re-application after rejection (email stays taken) | P2 |
| 3 | Role & permission management | 12 roles, `RolesGuard`, users module | UNVERIFIED (unit only) | — | Integration tests per role | P2 |
| 4 | Jurisdiction | `JurisdictionService`, my-scope, area admins | **TESTED** (KA/MH isolation integration) | — | — | Done |
| 5 | Master data (states/districts/villages) | administrative areas only | PARTIAL | No village/taluk masters | Master-data module | P2 |
| 6–7 | Project proposal & scrutiny | projects module, status transitions | UNVERIFIED (mocked unit tests) | Scrutiny tasks not auto-created on submit | Workflow hook on submit | P1 |
| 8–9 | Parcels & landowners | parcels read API, schema | PARTIAL (read only) | No create/update parcel API | CRUD + validation | P1 |
| 10 | GIS & parcel mapping | MapLibre UI, `gis.service` mock | FRONTEND ONLY | No geometry columns; PostGIS unused | Geometry columns + GeoJSON API | P2 |
| 11 | Field surveys | — | NOT IMPLEMENTED | — | After workflow; mobile later | P3 |
| 12 | Document management | schema + mock UI | FRONTEND ONLY | No storage, upload, MinIO | Documents module + MinIO + signed URLs | P1 |
| 13 | AI document processing | empty `ai-service` | NOT IMPLEMENTED | Everything | Stage 5 | P3 |
| 14 | Ownership verification | schema enums | NOT IMPLEMENTED | — | Verification tasks | P2 |
| 15–16 | Workflow engine & approval routing | workflow module (partial) | PARTIAL | Configurable approval paths absent | Workflow definitions | P1 |
| 17–19 | Notices, objections, grievances | — | NOT IMPLEMENTED | No models | Schema + modules | P2 |
| 20–21 | Compensation & awards | schema + mock UI | FRONTEND ONLY | No backend | Module + idempotency | P1 |
| 22 | Payment tracking | schema (`CompensationPaymentTransaction`) | FRONTEND ONLY | No backend; no idempotency keys | Module + unique payment refs | P1 |
| 23 | Possession | schema + mock UI | FRONTEND ONLY | — | Module | P2 |
| 24 | R&R | schema + mock UI | FRONTEND ONLY | — | Module | P2 |
| 25 | Notifications | schema only | NOT IMPLEMENTED | — | Module + Socket.IO | P2 |
| 26 | Audit logs | `audit_logs` written by orgs/projects/auth | PARTIAL | No read API; login audit added 2026-12-10 | Audit query API + UI wiring | P2 |
| 27 | Blockchain integrity | — | NOT IMPLEMENTED | — | Stage 6 (outbox first) | P3 |
| 28 | Reports & analytics | mock analytics UI | FRONTEND ONLY | — | Aggregation APIs | P3 |
| 29 | AI assistant / RAG | placeholder page | NOT IMPLEMENTED | pgvector absent | Stage 5 | P3 |
| 30 | External government integrations | — | NOT IMPLEMENTED / BLOCKED | Needs API access | Adapter layer | P3 |
| 31 | Flutter mobile | — | NOT IMPLEMENTED | — | Stage 7 | P4 |
| — | Prisma migrations | `db push` only | **BROKEN practice** | No history | ADR-003 baseline | P1 |
| — | Supabase | — | BLOCKED | No project credentials | ADR-004 | P2 |
| — | Redis / BullMQ / outbox | config stub | NOT IMPLEMENTED | — | Stage 2 | P2 |
| — | CI (GitHub Actions) | — | NOT IMPLEMENTED | — | lint + typecheck + unit + integration | P1 |
| — | Docker Compose (Postgres+PostGIS, Redis, MinIO) | empty folder | NOT IMPLEMENTED | — | Stage 2 | P2 |
| — | Frontend tests | — | NOT IMPLEMENTED | — | Vitest for api-client/session | P2 |
| — | Observability (OTel, Prometheus, Sentry) | logging interceptor only | NOT IMPLEMENTED | — | Stage 8 | P3 |
