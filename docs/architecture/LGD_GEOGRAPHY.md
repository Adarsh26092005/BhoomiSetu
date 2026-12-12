# LGD geography and land-record data sources

NLAMS uses India's official administrative geography from the **Local Government Directory (LGD)**,
Ministry of Panchayati Raj (<https://lgdirectory.gov.in/>). Nothing in it is invented: every unit,
name and code is taken as LGD publishes it. A record that fails validation is rejected and reported;
it is never repaired by guesswork.

## Source

| | |
|---|---|
| Publisher | Ministry of Panchayati Raj, Government of India |
| Mirror read by NLAMS | `ramSeraph/opendata` GitHub release `lgd-parquet-latest` (daily Parquet snapshots of LGD, Unlicense) |
| Integrity | each file's sha256 from the release `metadata.json` is verified before use |
| Snapshot in this build | 8 Dec 2026 (`LGD_SNAPSHOT_DATE`) |

| Level (`AdminUnitLevel`) | LGD dataset | Rows (8 Dec 2026) | Parent |
|---|---|---:|---|
| STATE | states | 36 (28 States, 8 UTs) | — |
| DISTRICT | districts | 790 | State |
| SUBDISTRICT (tehsil / taluk / mandal / circle …) | subdistricts | 7,112 | District |
| BLOCK | blocks | 7,407 (7,391 unique codes) | District |
| PANCHAYAT (all PRI tiers) | pri_local_bodies | 266,342 | higher panchayat, or State |
| VILLAGE | villages (+ villages_by_blocks for block and gram panchayat) | 677,843 | Sub-district |
| URBAN_LOCAL_BODY | urban_local_bodies | 5,050 | State |
| WARD | urban_local_body_wards | 97,741 | Urban local body |

States differ in which levels they use and what they call them. NLAMS keeps each unit's own LGD
parent, so no single uniform structure is imposed.

## Pipeline

1. **Fetch**: `python scripts/lgd/lgd_tool.py fetch --out <dir>` (needs pandas + pyarrow).
   It downloads the snapshot, verifies the sha256 values and writes `<dataset>.ndjson.gz` and
   `manifest.json` (source, snapshot date, identity, sha256 and row count per dataset).
2. **Load**: `npm run lgd:load -- --dir <dir> [--states 29,27] [--datasets …] [--force] [--allow-mass-retire] [--yes]`
   (`src/geography/lgd-sync.cli.ts`, which uses `lgd-loader.ts` and `lgd-mapping.ts`):
   - **validation**: codes must be positive integers and names non-empty; the parent must exist,
     and a panchayat whose parent panchayat was rejected is rejected too;
   - **deduplication**: one row per (level, LGD code); the highest LGD version wins;
   - **change detection**: a content hash per row, so unchanged rows only have `lastSeenOn` moved;
   - **retirement**: a unit LGD stops publishing is set `isActive = false` with `retiredAt`.
     A database trigger forbids deleting `admin_units` rows. A run that would retire more than 5% of
     a level stops, unless `--allow-mass-retire` is given;
   - **source tracking**: one `data_sync_runs` row per dataset per run (counts, up to 50 sample
     rejects, error). A dataset whose snapshot identity was already loaded is `SKIPPED`;
   - writing to the `public` schema needs `--yes`. The target host and schema are printed;
     credentials never are.
3. **Periodic sync**: schedule both commands (Windows Task Scheduler or cron), weekly for example.
   An unchanged LGD snapshot costs only a few `SKIPPED` rows.

`scripts/lgd/lgd_tool.py static --src <dir> --repo <root>` regenerates the built-in lists of
States/UTs and districts: `apps/web/src/data/indiaAdministrativeData.ts` and
`apps/api/src/common/india/india-admin-areas.data.ts`. Forms use these lists even when the
database has no geography loaded.

### Size: choose what to load

A nationwide load of every level is about **430 MB** (table plus indexes, measured on `nlams_test`).
Villages alone are about 170 MB of rows. On a 500 MB Supabase plan, load:

- **nationwide**: `--datasets states,districts,subdistricts,blocks,urban_local_bodies` (about 20k rows);
- **per operating State**: `--datasets pri_local_bodies,villages,urban_local_body_wards --states 29,27`.

A per-State load never retires anything; only a full nationwide load of a dataset does.

## API (`/api/v1/geography`)

| Endpoint | Access |
|---|---|
| `GET states` | public (reference data, as on lgdirectory.gov.in) |
| `GET units?level=&parent=&state=&district=&subdistrict=&q=&limit=` | public; villages, wards and panchayats need a narrowing filter; at most 200 rows |
| `GET units/:id` (for example `VILLAGE:612749`) | public; includes ancestry, child counts and source |
| `GET coverage` | Super Admin, Central, State and District officers |
| `PATCH land-record-integrations/:lgdStateCode` | Super Admin only; audited. AUTHORIZED or ACTIVE requires an authorisation reference; the portal must be https |

All endpoints answer **503** until the `20261213000000_lgd_geography` migration is applied.

## Web

- **Administration → Geography & data**: counts per level; an explorer for State → district →
  sub-district → villages; sync runs and the source; the State land-record integration register;
  and known data gaps.
- **Land register → Record a parcel**: the tehsil and village fields suggest official LGD names for
  the chosen district. They stay free text when no geography is loaded.

## Land records: connector framework only

Records of Rights, survey or khasra numbers, land classes and ownership are held by each State/UT
under DILRMP. They are not open data. `src/geography/land-record-connectors.ts` defines the
`LandRecordConnector` interface and a registry. **This build has no connector.** A connector is used
only when:

1. one has been written for that State under an actual authorisation, and
2. the register shows that State as `ACTIVE` with an authorisation reference.

Anything a connector returns still goes through the Revenue Officer's land register. So
verification, the audit trail and the ownership ledger apply unchanged.

## Known gaps (not filled with invented data)

- **Boundaries**: there is no nationwide open dataset of village, survey-number or parcel
  boundaries. Bhuvan and the State cadastral maps are restricted or view-only. Parcel maps show
  only geometry recorded from a government record.
- **Land records**: Records of Rights and ownership are available only per State, through an
  authorised integration.
- **Officers**: officer names and postings are not open data. Administrators create officers in NLAMS.
- **Acquisition notifications**: SIA and Section 11/19 gazettes are published per State, with no
  common open feed.

## Status in this build

- The `admin_units`, `data_sources`, `data_sync_runs` and `land_record_integrations` tables are
  in migration `20261213000000_lgd_geography`. It is **not yet applied to the live database**.
- Not done yet: LGD code columns on organisations, projects, parcels and citizen profiles, and
  routing by LGD code instead of by name. These need a second, additive migration and a reviewed
  backfill of existing rows. Draft DDL:
  `ALTER TABLE organizations ADD lgdStateCode int, lgdDistrictCode int;` and the same pattern for
  `projects` (`lgdDistrictCodes int[]`), `parcels` and `citizen_profiles`
  (state, district, sub-district and village codes).
