# Citizen / Landowner Role and Government-Supervised Land Transactions

Architecture and implementation plan for extending NLAMS. Based on the codebase as of 11 Dec 2026
(schema at migration `20261211010000_phase_b_submissions_and_task_queue`).

---

## 1. What the existing system gives us, and where it falls short

| Area | What exists today | Consequence for this extension |
|---|---|---|
| Users and auth | One `User` table and JWT. Every user has a required `organizationId`. Three login portals: `OFFICER`, `AGENCY`, `ADMIN`. `AccountType` is `GOVERNMENT_OFFICER` or `PIA_USER`. | Citizens reuse `User` and JWT. They need a new account type, a new role and a new portal. Because `organizationId` is required, they also need an organisation to belong to. |
| Access control | Global `JwtAuthGuard` and `RolesGuard`. **12 of 16 controllers have no `@Roles` list** and rely on `JurisdictionService` scope filtering instead. | A new citizen account would reach existing endpoints by default. **Citizens must be blocked from every existing endpoint by a global guard.** Not adding them to role lists is not enough. |
| Land records | `Parcel` (survey number, village, tehsil, district, state, land type, area, GeoJSON geometry, status), `Landowner` (Aadhaar last 4 only) and `ParcelLandowner` (share %, eligible area, verification status). | **`Parcel.projectId` is required**, so NLAMS only holds parcels that are under an acquisition project. Land under acquisition cannot be sold, so with today's data **no parcel could ever be listed**. A register of non-acquisition parcels is needed (Decision D1). |
| Ownership history | `ParcelLandowner` has no validity period and has a unique `(parcelId, landownerId)`. | Transfers need `validFrom`/`validTo`/`isActive`, and the uniqueness rule must apply to active rows only, so that history is never deleted. |
| Documents | `Document` is metadata (title, category, `storageKey`, checksum, confidentiality flags). `projectId` is required. **No file upload or storage exists.** | Citizen identity proofs, sale deeds and registration certificates need real file storage (Decision D4) and a document table that is not tied to a project. |
| Audit | `AuditLog` is append-only, enforced by a database trigger since Phase A. | Reused for every action. **There is no blockchain mechanism.** A hash-chained ledger of ownership events is proposed in §6.4 to give tamper-evidence. |
| Notifications | `Notification` table, bell menu, `entityType`/`entityId`/`linkUrl`. | Reused as-is. New `NotificationType` values are added. |
| Routing | `WorkflowService.findAuthorizedRegionalOfficer`: an active officer of a role in the district, else one at state level, else the Super Admin queue. Plus maker-checker and jurisdiction checks. | The same routing pattern is reused for citizen verification, listings and transaction cases, always keyed on **the parcel's** state and district. |
| Location names | Official State/UT and district list in the web app and the API (`canonicalizeProjectLocation`). | Reused for citizen addresses and parcel locations. |

---

## 2. Design principles

1. **Additive only.** No existing table, column, endpoint or workflow changes behaviour. Existing acquisition modules keep working on project parcels exactly as now.
2. **The government record is the source of truth.** Ownership lives only in `ParcelLandowner`. A listing, offer or transaction case only *refers to* a parcel by ID. Citizens never write ownership data.
3. **Deny by default for citizens.** A global `CitizenAccessGuard` lets a citizen token reach only routes explicitly marked `@CitizenRoute()`. Officer and PIA tokens cannot reach citizen-only routes.
4. **Jurisdiction comes from the land.** Ownership claims, listings and transaction cases route by the parcel's state and district, never by the buyer's or seller's address.
5. **Nothing is completed by agreement alone.** An accepted offer, appointment or payment never changes ownership. Ownership moves only after an officer records registration evidence and a second authority approves the transfer (Decision D3).
6. **History is permanent.** Ownership rows are closed, never deleted. Every transfer writes an immutable history row, an audit log entry and a hash-chained ledger event.

---

## 3. Data model (one additive migration)

### 3.1 Enum additions
- `AccountType`: add `CITIZEN`.
- `UserRole`: add `CITIZEN`.
- `OrganizationType`: add `CITIZEN_REGISTRY`. A single system organisation, "NLAMS Citizen Registry", satisfies `User.organizationId`. It has no state, and the citizen guard means it never grants scope.
- `NotificationType`: add `CITIZEN_VERIFICATION`, `LISTING_REVIEW`, `PURCHASE_OFFER`, `TRANSACTION_CASE`, `APPOINTMENT`.
- `ApprovalRequestType`: add `CITIZEN_REGISTRATION`.

### 3.2 Land register (Decision D1, recommended option)
- `Parcel.projectId` becomes **optional**. A parcel with no project is a registered land parcel not under acquisition.
- New columns on `Parcel`:
  - `ulpin` (unique, nullable): the 14-character Unique Land Parcel Identification Number (Bhu-Aadhaar).
  - `recordSource`: e.g. state Record of Rights / 7/12 extract reference.
  - `recordRefNumber`.
  - `recordedById`.
  - `recordedAt`.
- The `(projectId, surveyNumber)` unique index stays. A partial unique index on `(state, district, tehsil, village, surveyNumber)` is added where `projectId IS NULL`.
- Only an authorised officer can create or correct register parcels, and only with a record source reference.
- When an acquisition project later covers a register parcel, the parcel is linked (not copied) by setting `projectId`, and from that point the parcel is "under acquisition".

### 3.3 Ownership history
`ParcelLandowner` gets these new columns:
- `isActive` (default `true`);
- `validFrom`;
- `validTo`;
- `acquiredViaTransferId`;
- `endedViaTransferId`.

The unique `(parcelId, landownerId)` constraint becomes a partial unique index `WHERE "isActive"`.

### 3.4 New tables

| Table | Purpose | Key fields |
|---|---|---|
| `citizen_profiles` | Verified identity of a citizen user (1:1 with `users`). | `userId`, `fullName`, `fatherOrSpouseName`, `dateOfBirth`, `aadhaarLast4` (never the full number), `idProofType`/`idProofNumberMasked`, residence `state`/`district`/`tehsil`/`village`, `status` (PENDING, VERIFIED, REJECTED, SUSPENDED), `verifiedById`, `verifiedAt`, `rejectionReason` |
| `citizen_landowner_links` | Officer-approved link between a citizen and a government `Landowner` record. This is how "My Lands" is resolved. | `citizenProfileId`, `landownerId`, `status`, `claimId`, `verifiedById` |
| `ownership_claims` | A citizen's request to be recognised as the owner on a specific parcel. One per parcel, routed to that parcel's officer. | `citizenProfileId`, `parcelId`, `claimedLandownerId?`, `evidenceDocumentIds`, `status` (PENDING, VERIFIED, REJECTED, NEEDS_INFO), `assignedOfficerId`, `assignedOrgId`, `decisionRemarks` |
| `parcel_encumbrances` | Officer-maintained mortgages, liens, court stays and legal restrictions. | `parcelId`, `type` (MORTGAGE, LIEN, COURT_STAY, GOVERNMENT_RESTRICTION, OTHER), `holder`, `reference`, `isActive`, `recordedById`, `releasedAt` |
| `land_listings` | Request to open a parcel (or the seller's share of it) for sale. | `parcelId`, `sellerCitizenId`, `landownerId`, `shareOfferedPercent`, `askingPriceInr`, `description`, `status` (DRAFT, PENDING_REVIEW, PUBLISHED, REJECTED, WITHDRAWN, UNDER_TRANSACTION, SOLD), `assignedOfficerId`, `reviewRemarks`, `eligibilitySnapshot` (JSON of checks at review). Partial unique: one open listing per `(parcelId, landownerId)`. |
| `listing_co_owner_consents` | Consent of each other active co-owner, recorded by the officer. | `listingId`, `landownerId`, `status`, `recordedById`, `evidenceDocumentId` |
| `purchase_offers` | Buyer's offer and the negotiation on it. | `listingId`, `buyerCitizenId`, `amountInr`, `message`, `status` (PENDING, COUNTERED, ACCEPTED, REJECTED, WITHDRAWN, SUPERSEDED), `version` |
| `purchase_offer_events` | Negotiation thread: offer, counter, accept, reject. | `offerId`, `actorUserId`, `type`, `amountInr`, `note` |
| `land_transaction_cases` | Created atomically when the seller accepts an offer. | `caseNumber`, `listingId`, `offerId`, `parcelId`, `sellerCitizenId`, `buyerCitizenId`, `agreedAmountInr`, `status` (§5), `assignedOfficerId`, `assignedOrgId`, registration fields (`subRegistrarOffice`, `registrationNumber`, `registrationDate`), `version` |
| `transaction_case_events` | Status timeline and remarks. | `caseId`, `fromStatus`, `toStatus`, `actorUserId`, `remarks` |
| `transaction_appointments` | Officer-scheduled meetings. | `caseId`, `scheduledAt`, `location`, `status` (SCHEDULED, RESCHEDULED, COMPLETED, MISSED, CANCELLED), `outcome`, `recordedById` |
| `citizen_documents` | Files for identity, claims, listings and cases (D4). | `ownerUserId`, `context` (IDENTITY, CLAIM, LISTING, CASE), `contextId`, `category`, `storageKey`, `checksumSha256`, `mimeType`, `sizeKb`, `isConfidential`, `verificationStatus`, `verifiedById` |
| `ownership_transfers` | Immutable record of each executed transfer. | `caseId`, `parcelId`, `fromLandownerId`, `toLandownerId`, `sharePercent`, `areaHectares`, `registrationNumber`, `approvedById`, `executedAt` |
| `ownership_ledger` | Hash-chained, append-only event log (tamper-evidence). | `sequence`, `eventType`, `parcelId`, `payload` (JSON), `payloadHash`, `prevHash`, `hash`, `createdAt`. Protected by the same append-only trigger as `audit_logs`. |

---

## 4. Access control

- **`CitizenAccessGuard`** (global, after JWT):
  - A citizen token is allowed only on handlers marked `@CitizenRoute()`. That covers the `citizen/*` controllers, `auth/me`, `auth/logout`, `auth/refresh` and the notifications endpoints.
  - Everything else gets a 403.
  - Integration tests call every existing route with a citizen token and expect 403.
- **Citizen-only endpoints** are also checked in the service: a citizen can read and modify only their own profile, claims, listings, offers and case views.
- **Officer endpoints** (`citizen-services/*`) need an officer role with a matching responsibility (D2). Each request is scoped to cases whose parcel lies in the officer's jurisdiction, using the same `isOfficerInProjectJurisdiction` logic applied to the parcel. Super Admins can view, assign and escalate, but never approve (existing rule).
- **Privacy**:
  - Marketplace views show the parcel, its location, area, land type, geometry, asking price and verification flags.
  - The seller appears only as "Verified owner" plus an initial.
  - Contact details, identity documents and encumbrance details are never sent to buyers.
  - A buyer sees the seller's name only inside a transaction case, after acceptance.
- **Login**: a new `CITIZEN` portal (`/login/citizen`). The existing portal-mismatch rule is extended, so citizens can't use other portals and vice versa.

---

## 5. Workflows

### 5.1 Citizen registration
1. The citizen registers (`/register/citizen`) with identity details, residence and an ID proof upload. This creates an **inactive** user and a `PENDING` profile.
2. A verification task goes to the officer responsible for the residence district (D2). If there is none, it goes to the state level, then to the Super Admin queue.
3. The officer verifies the identity against government records, then **approves**, **rejects** with a reason, or asks for more information. Approval activates the account.

### 5.2 Linking land to a citizen (citizens cannot assign ownership to themselves)
1. A verified citizen files an **ownership claim** per parcel, giving ULPIN or survey number, village, tehsil and district, plus evidence (RoR extract).
2. The claim routes to the officer for **that parcel's** district, so several parcels in different districts go to different officers.
3. The officer matches the claim against the register (`Parcel` plus `ParcelLandowner`). On approval, a `citizen_landowner_links` row links the citizen to the existing `Landowner`.
   - If the register has no matching record, the officer must first record the parcel with its source reference (§3.2). The claim does not create it.
4. **My Lands** shows parcels where a linked landowner has an active `ParcelLandowner` row. It includes geometry, area, land type, co-owners (names only), documents, acquisition status (via project), active encumbrances (own parcels only) and transfer history.

### 5.3 Listing for sale
1. The owner chooses an owned parcel and share, an asking price and a description. The system runs automatic eligibility checks and stores them on the listing:
   - verified active ownership of the offered share;
   - the parcel is not linked to an acquisition project, and its `status` is not `DISPUTED`;
   - there are no active encumbrances;
   - there is no other open listing for the same parcel and owner;
   - each co-owner's consent is required where the parcel has other active owners.
2. Eligible listings go to `PENDING_REVIEW` with the parcel's officer. The officer records co-owner consents and then publishes or rejects the listing with remarks.

### 5.4 Offers and the transaction case
- **Offer:** a verified buyer (never the seller) sends an offer. The seller can accept, reject or counter, and the buyer can accept a counter or withdraw. Each step is a `purchase_offer_events` row and a notification.
- **Acceptance:** in one database transaction, the offer becomes ACCEPTED, the listing becomes UNDER_TRANSACTION, and other open offers become SUPERSEDED. A `land_transaction_cases` row is created and routed by the parcel's jurisdiction.
- **Case states:**
  `PURCHASE_REQUESTED → SELLER_ACCEPTED → OFFICER_REVIEW → DOCUMENT_VERIFICATION → APPOINTMENT_SCHEDULED → LEGAL_REGISTRATION_PENDING → REGISTRATION_CONFIRMED → OWNERSHIP_TRANSFER_APPROVED → COMPLETED`
  - Side states: `ON_HOLD`, `DISPUTED`, `ESCALATED`, `REJECTED` and `CANCELLED`.
  - Cancelling or rejecting a case reopens the listing.
- **Officer tools on a case:**
  - verify both parties;
  - request documents;
  - schedule, reschedule or record appointments (outcome required);
  - add remarks;
  - mark a dispute;
  - escalate to the district authority, then the state authority (the existing hierarchy: `Organization.parentId`).
- **Registration:** `REGISTRATION_CONFIRMED` needs the sub-registrar office, the registration number and date, and an uploaded registered deed. NLAMS does **not** perform legal registration.

### 5.5 Executing the transfer
Execution is triggered by approval at `OWNERSHIP_TRANSFER_APPROVED` (D3: maker-checker). It runs as one serialisable transaction:
1. Lock the parcel's active ownership rows (`SELECT … FOR UPDATE`). Check the case `version` (optimistic lock).
2. Re-check that the seller still holds the share, the parcel has no new encumbrance or acquisition, and the case is in the right state.
3. Close the seller's `ParcelLandowner` row: set `isActive=false` and `validTo`, and point `endedViaTransferId` at the new transfer.
   - For a partial share, re-issue the seller's remaining share as a new active row.
4. Add the buyer's row. This uses the buyer's linked `Landowner`, or a new `Landowner` created from the buyer's verified profile, which is then auto-linked.
5. Insert the `ownership_transfers` row, a hash-chained `ownership_ledger` event and an `audit_logs` entry.
6. Close the listing (SOLD), any remaining offers and the case (COMPLETED). Notify the buyer, seller and officer.

If any step fails, everything rolls back. Parcel ID, geometry, documents and earlier ownership rows are never changed or deleted.

**Not supported:** subdividing a parcel into new survey numbers. That needs a government survey and new parcel records, and it is shown to users as "contact the revenue office".

---

## 6. Frontend

### 6.1 Citizen portal (new layout, same design language as the new landing page)
- **Routes:** `/citizen` (dashboard), `/citizen/lands`, `/citizen/lands/:id`, `/citizen/marketplace`, `/citizen/marketplace/:listingId`, `/citizen/listings`, `/citizen/offers`, `/citizen/cases/:id`, `/citizen/appointments`, `/citizen/history`, `/citizen/documents` and `/citizen/notifications`.
- **Look:** the forest palette, glass cards, the landing page's scenery components, property cards with a mini-map of each parcel, a visual timeline for each case, and a responsive layout.
- **Maps:** reuse `CadastreMap` (MapLibre) for parcel boundaries in My Lands, the marketplace and listing detail.

### 6.2 Officer extension
- A new sidebar group **Citizen Services**, shown only to the responsible roles: Citizen verifications, Ownership claims, Listing reviews, Transaction cases, Appointments and Encumbrance register.
- A case workbench with a timeline, both parties' verification, documents, appointment scheduler and the next permitted actions.
- Existing modules and navigation are left as they are.

### 6.3 Landing and auth
- A fourth access card, "Citizen / Landowner", on the landing page.
- `/login/citizen` and `/register/citizen` built on `AuthShell`.

### 6.4 Tamper-evidence
`ownership_ledger.hash = SHA-256(prevHash ‖ sequence ‖ eventType ‖ canonical JSON payload)`. An admin endpoint and page re-verify the chain. This gives blockchain-style integrity without external infrastructure, and it can later be anchored to an external ledger if one is adopted.

---

## 7. Testing

- **Unit:** state-machine transitions; eligibility checks; the guard's allow and deny matrix; ledger hashing.
- **Integration** (real database, the `nlams_test` schema):
  - a citizen token is refused on every existing route;
  - registration routing by residence, and claim routing by parcel (multi-district);
  - a citizen can't link land without an officer;
  - listing blocked by encumbrance, acquisition or dispute, and by a duplicate listing;
  - offer → accept → case, with concurrent acceptances leaving only one case;
  - the full case lifecycle, where an officer outside the jurisdiction is refused;
  - transfer atomicity, with an injected failure rolling everything back;
  - concurrent transfer approvals, where exactly one wins;
  - history kept, and the ledger chain verifies.
- **Browser (Playwright):** registration → verification → claim → My Lands → listing → marketplace → offer → case → completion. This runs against the test database only.
- **Regression:** all existing unit, e2e and integration suites must still pass at every phase.

---

## 8. Delivery phases

Each phase ends with all existing and new tests green. It is not committed unless you ask.

| Phase | Scope |
|---|---|
| P1 Foundation | Migration (enums, register columns, ownership history, new tables, ledger and its append-only trigger); `CitizenAccessGuard` and `@CitizenRoute`; citizen portal login; registration, plus the officer verification queue and decision |
| P2 Land linking | Officer parcel-register and encumbrance endpoints; ownership claims routed by parcel; the My Lands API; citizen dashboard, My Lands and land detail with map |
| P3 Marketplace | Listings with eligibility checks, co-owner consent and officer review; marketplace browse, filters, map and detail, with private fields masked |
| P4 Offers and cases | Offers, negotiation and acceptance; transaction cases with the state machine, appointments, remarks, documents and escalation; the officer case workbench |
| P5 Transfer | Serialisable transfer execution with locks and version checks; ownership history; ledger and its verification; transaction history pages |
| P6 Hardening | The full Playwright journey, privacy review, performance indexes and the docs update |

**Applying the migration to your live Supabase database is a separate step that needs your approval.** All development and testing uses the isolated `nlams_test` schema.

---

## 9. Decisions (answered: D1 extend Parcel, D2 Revenue Officer, D3 second officer, D4 Supabase Storage)

- **D1 Land register.** Extend `Parcel` (optional `projectId` plus ULPIN and record source) so that it is the single register (recommended); or create a separate register table; or limit the feature to parcels already in NLAMS, which today are all under acquisition and so not saleable.
- **D2 Responsible officer.**
  - Recommended: the **Revenue Officer** of the land's district. Land records and mutation are the revenue department's function, which in Maharashtra and Karnataka is the Tehsildar or Talathi.
  - Fallback order: a state-level Revenue Officer, then the Super Admin queue.
  - Disputes escalate to the District Officer (Collector).
- **D3 Transfer approval (maker-checker).**
  - Recommended: the case officer confirms registration, and a **different** officer approves the ownership transfer. That second officer is the District Officer, or another Revenue Officer in the same jurisdiction.
  - Alternatively, the same officer does both.
- **D4 File storage.** Supabase Storage in a private bucket with short-lived signed URLs (recommended, since the database is already on Supabase); or local disk for development only.

---

## 10. Implementation status

### P1 Foundation — implemented and tested; migration applied to the live database (approved 12 Dec 2026)

**Database** — migration `20261212000000_citizen_land_transactions`:
- All §3 enums, columns and tables.
- Partial unique indexes Prisma cannot express:
  - one *active* ownership row per (parcel, landowner);
  - one register parcel per (state, district, tehsil, village, survey number) where `projectId` is null;
  - one open listing per (parcel, landowner);
  - one live offer per (listing, buyer);
  - one open case per listing.
- Triggers:
  - `ownership_transfers` and `ownership_ledger` are append-only (no UPDATE, DELETE or TRUNCATE);
  - a closed (`isActive = false`) `parcel_landowners` row can be neither edited nor deleted.
- Every existing ownership row stays active, so acquisition data is unchanged.

**Preserving the acquisition system:**
- `/parcels` list, summary, export and detail serve only acquisition parcels (`projectId` not null). Register parcels get their own endpoints in P2.
- Parcel detail and landowner counts show only active (current) ownership rows.
- Citizen accounts are invisible to government user management:
  - excluded from lists;
  - every per-user action answers 404;
  - `CITIZEN` cannot be given as a role, account type or project-assignment role;
  - officer self-registration cannot request `CITIZEN` or attach to the `CITIZEN_REGISTRY` organisation.

**Access control:**
- `CitizenAccessGuard` is global and runs after JWT and Roles. A citizen (by role *or* account type) is refused every route that is not marked `@CitizenRoute()`.
- Routes open to citizens: `auth/me`, `auth/logout`, the caller's own `notifications`, `citizen/profile` and its document download.
- Login portal `CITIZEN`: citizens can sign in only there, and only citizens may use it.

**Registration** (`POST /citizen/register`, public, multipart):
- Inputs are validated: official State/UT and district names; identity-number format per document type; age 18 or over; a mandatory declaration.
- The ID proof must be PDF, JPEG or PNG (checked by its bytes) and at most 5 MB.
- Only a masked ID number is stored (and the Aadhaar last 4). The full number is never stored.
- One transaction creates:
  - an **inactive** user (role and account type `CITIZEN`, in the system `CITIZEN_REGISTRY` organisation);
  - a `PENDING` profile, routed to a Revenue Officer: the residence district office, else the state office, else unassigned;
  - the identity `citizen_documents` row;
  - the audit record.
- If the transaction fails, the stored file is removed.
- Sign-in before verification answers "awaiting verification". After a rejection it answers "not verified".

**Officer verification** (`/citizen-services/registrations`):
- The queue is scoped to the officer's jurisdiction; anything outside it answers 404.
- Only the **assigned Revenue Officer** can verify or reject, with reasoned remarks, once (conditional update).
- Super Admin, State Officer and District Officer can only *route* a registration, and only to a Revenue Officer whose office covers the residence (`eligible-officers`).
- Verifying activates the account and notifies the citizen.

**Documents:**
- Private storage via `PrivateStorageService`. The driver is `supabase` when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set; otherwise `local`, and only outside production (production refuses).
- Files are streamed through the API after an authorization check, with `no-store` and `nosniff`. Storage keys and URLs are never returned.
- Every view is audited.

**Web:**
- `/login/citizen` and `/register/citizen`, on `AuthShell`.
- The citizen area `/citizen` (overview, notifications) with its own layout.
- Citizens are redirected away from `/dashboard`, and officers away from `/citizen`.
- The officer "Citizen services → Citizen registrations" queue and detail (document view, verify or reject, routing).
- A fourth landing-page portal card.

**Deferred:**
- `NEEDS_INFO` (asking a citizen for more information). The account is inactive until verification, so it needs a separate resubmission path.
- Editing a profile after verification.

**Tests:**
- Unit: guard, upload validation, storage drivers (including path-escape keys), masking, residence canonicalisation, and citizen block reasons.
- Integration (`citizen-registration.int-spec.ts`): registration, invalid input leaving no account behind, routing, jurisdiction scoping, document streaming, routing roles never deciding, verify once, reject, the portals, the deny-by-default boundary, and invisibility in user management.

### P2 Land register, ownership claims, My Lands — implemented and tested on `nlams_test`

P2 needed no new migration: it uses the tables created by `20261212000000_citizen_land_transactions`.

**Land register** (`/citizen-services/land-register`):
- Holds parcels outside acquisition projects (`projectId` null).
- Only a Revenue Officer whose office covers the location may record, correct or manage encumbrances. Every other role, including Super Admin, gets 403.
- A record must name its source (RoR, 7/12, RTC, Khatauni, ...) and a reference, and owner shares must total 100%.
- A boundary is stored only when an officer supplies one. It must be GeoJSON in WGS84 inside India, with closed rings. Nothing is generated.
- Duplicates (same ULPIN, or the same survey number in the same village, tehsil and district) are refused with 409.
- A correction needs remarks, recomputes owner areas and is refused while a listing or case is open.
- Register parcels never appear in the acquisition parcel APIs.

**Ownership claims** (`/citizen/ownership-claims`, `/citizen-services/ownership-claims`):
- A verified citizen names a parcel, by ULPIN or by location and survey number, and uploads evidence.
- The claim is routed to the parcel's Revenue Officer: district office first, then the state office, then the unassigned queue.
- Only the assigned Revenue Officer decides. Verifying means matching the claimant to an owner already on the record. A citizen can never create or edit an owner.
- One recorded owner can be linked to only one citizen. This is enforced under an advisory lock.
- Verification writes `OWNERSHIP_LINKED` to the ledger (ids only, no personal data) and notifies the citizen.

**My Lands** (`/citizen/lands`):
- Read-only.
- Shows the land on the citizen's verified links: their share and area, co-owners (names and shares only), active encumbrances, any acquisition project, the recorded boundary, and former holdings.

**Ledger:**
- Every register event is appended to the SHA-256 chain: recorded, corrected, encumbrance recorded or released, ownership linked.
- `GET /citizen-services/ledger/verify` (Super Admin, Central, State and District Officers) recomputes the whole chain.
- Database triggers refuse any update or delete.

**Web:**
- Citizen: "My lands", land detail with the boundary map ("no surveyed boundary recorded" when there is none), and "Ownership claims" (file, list, view evidence, withdraw).
- Officer: "Ownership claims" queue and detail (match an owner, verify or reject, route); "Land register" list, create, and detail (correct, record or release encumbrances, per-parcel ledger, chain check).

**Tests:**
- Unit: ledger hashing and verification (altered payload, deleted entry, re-hashed entry) and geometry validation.
- Integration (`citizen-lands.int-spec.ts`, 16 tests): recording, duplicates and validation, keeper-only writes, jurisdiction hiding, separation from acquisition parcels, claim filing and routing, evidence privacy, decision rights, wrong-owner refusal, verification and the ledger, My Lands content and masking, one owner to one citizen, withdrawal, encumbrances, correction, chain verification, DB-level append-only, and the citizen/officer boundary.
- Browser journey on the test stack: officer records a parcel, citizen files a claim, officer verifies it, the land appears in My lands, then an encumbrance is recorded and the ledger check passes.
