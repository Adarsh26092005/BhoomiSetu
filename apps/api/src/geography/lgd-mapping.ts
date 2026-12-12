import { createHash } from 'crypto';

/**
 * Pure mapping from Local Government Directory (LGD) records, exactly as published, to
 * NLAMS administrative units. Nothing here invents data: a record that fails validation is
 * rejected and reported, never repaired by guesswork.
 */

export type AdminLevel =
  | 'STATE'
  | 'DISTRICT'
  | 'SUBDISTRICT'
  | 'BLOCK'
  | 'VILLAGE'
  | 'PANCHAYAT'
  | 'URBAN_LOCAL_BODY'
  | 'WARD';

export interface AdminUnitRow {
  id: string;
  level: AdminLevel;
  lgdCode: number;
  version: number | null;
  name: string;
  nameLocal: string | null;
  stateCode: number;
  districtCode: number | null;
  subdistrictCode: number | null;
  blockCode: number | null;
  panchayatCode: number | null;
  parentId: string | null;
  census2001Code: string | null;
  census2011Code: string | null;
  category: string | null;
  localBodyTypeCode: number | null;
  contentHash: string;
}

export type LgdRecord = Record<string, string | null>;

export interface Rejection {
  code: string | null;
  reason: string;
}

export const unitId = (level: AdminLevel, code: number) => `${level}:${code}`;

/** Load order: parents before children. */
export const LGD_DATASET_LEVELS: { dataset: string; level: AdminLevel }[] = [
  { dataset: 'states', level: 'STATE' },
  { dataset: 'districts', level: 'DISTRICT' },
  { dataset: 'subdistricts', level: 'SUBDISTRICT' },
  { dataset: 'blocks', level: 'BLOCK' },
  { dataset: 'pri_local_bodies', level: 'PANCHAYAT' },
  { dataset: 'villages', level: 'VILLAGE' },
  { dataset: 'urban_local_bodies', level: 'URBAN_LOCAL_BODY' },
  { dataset: 'urban_local_body_wards', level: 'WARD' },
];

const int = (v: string | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) ? n : null;
};
/** Census and parent codes use 0 for "none". */
const optCode = (v: string | null | undefined): string | null => {
  const t = v === null || v === undefined ? '' : String(v).trim();
  return t === '' || t === '0' ? null : t;
};
const text = (v: string | null | undefined): string | null => {
  const t = v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
};

function hashOf(row: Omit<AdminUnitRow, 'contentHash'>): string {
  const { id, level, lgdCode, ...rest } = row;
  return createHash('sha256')
    .update(JSON.stringify([id, level, lgdCode, ...Object.keys(rest).sort().map((k) => (rest as Record<string, unknown>)[k])]))
    .digest('hex')
    .slice(0, 32); // 128 bits is ample to detect a change; keeps a nationwide load smaller
}

function finish(row: Omit<AdminUnitRow, 'contentHash'>): AdminUnitRow {
  return { ...row, contentHash: hashOf(row) };
}

/** Village → (block, gram panchayat) from LGD's villages_by_blocks; lowest block code when a village spans several. */
export function buildVillageBlockIndex(records: Iterable<LgdRecord>): Map<number, { blockCode: number | null; panchayatCode: number | null }> {
  const out = new Map<number, { blockCode: number | null; panchayatCode: number | null }>();
  for (const r of records) {
    const v = int(r.village_code);
    if (v === null) continue;
    const block = int(r.block_code);
    const lb = int(r.local_body_code);
    const cur = out.get(v);
    if (!cur || (block !== null && (cur.blockCode === null || block < cur.blockCode))) {
      out.set(v, { blockCode: block && block > 0 ? block : null, panchayatCode: lb && lb > 0 ? lb : null });
    }
  }
  return out;
}

/**
 * Maps one dataset. `knownParents` holds the ids of units that already exist (in the database or
 * earlier in this run); a record whose parent is unknown is rejected. Duplicate codes keep the
 * highest version.
 */
export function mapDataset(
  dataset: string,
  records: Iterable<LgdRecord>,
  knownParents: Set<string>,
  villageIndex?: Map<number, { blockCode: number | null; panchayatCode: number | null }>,
): { rows: AdminUnitRow[]; rejected: Rejection[]; duplicates: number; read: number } {
  if (!LGD_DATASET_LEVELS.some((d) => d.dataset === dataset)) throw new Error(`Unknown LGD dataset ${dataset}`);
  const byId = new Map<string, AdminUnitRow>();
  const rejected: Rejection[] = [];
  let duplicates = 0;
  let read = 0;
  const pending: { row: Omit<AdminUnitRow, 'contentHash'>; parentLocal?: string }[] = [];

  for (const r of records) {
    read++;
    const reject = (reason: string, code: string | null = null) => rejected.push({ code, reason });
    let row: Omit<AdminUnitRow, 'contentHash'> | null = null;
    switch (dataset) {
      case 'states': {
        const code = int(r.state_code);
        const name = text(r.state_name);
        if (!code || !name) { reject('missing state code or name', r.state_code); continue; }
        if (r.state_or_ut !== 'S' && r.state_or_ut !== 'U') { reject('state_or_ut is neither S nor U', r.state_code); continue; }
        row = base('STATE', code, int(r.state_version), name, r.state_name_local, code, null, {
          census2001Code: optCode(r.state_census_2001_code),
          census2011Code: optCode(r.state_census_2011_code),
          category: r.state_or_ut === 'S' ? 'STATE' : 'UNION_TERRITORY',
        });
        break;
      }
      case 'districts': {
        const code = int(r.district_code);
        const state = int(r.state_code);
        const name = text(r.district_name);
        if (!code || !state || !name) { reject('missing district code, state code or name', r.district_code); continue; }
        row = base('DISTRICT', code, null, name, null, state, unitId('STATE', state), {
          districtCode: code,
          census2001Code: optCode(r.district_census_2001_code),
          census2011Code: optCode(r.district_census_2011_code),
        });
        break;
      }
      case 'subdistricts': {
        const code = int(r.subdistrict_code);
        const district = int(r.district_code);
        const state = int(r.state_code);
        const name = text(r.subdistrict_name);
        if (!code || !district || !state || !name) { reject('missing sub-district code, parent codes or name', r.subdistrict_code); continue; }
        row = base('SUBDISTRICT', code, int(r.subdistrict_version), name, null, state, unitId('DISTRICT', district), {
          districtCode: district,
          subdistrictCode: code,
          census2001Code: optCode(r.subdistrict_census_2001_code),
          census2011Code: optCode(r.subdistrict_census_2011_code),
        });
        break;
      }
      case 'blocks': {
        const code = int(r.block_code);
        const district = int(r.district_code);
        const state = int(r.state_code);
        const name = text(r.block_name);
        if (!code || !district || !state || !name) { reject('missing block code, parent codes or name', r.block_code); continue; }
        row = base('BLOCK', code, int(r.block_version), name, r.block_name_local, state, unitId('DISTRICT', district), {
          districtCode: district,
          blockCode: code,
        });
        break;
      }
      case 'villages': {
        const code = int(r.village_code);
        const sub = int(r.subdistrict_code);
        const district = int(r.district_code);
        const state = int(r.state_code);
        const name = text(r.village_name);
        if (!code || !sub || !district || !state || !name) { reject('missing village code, parent codes or name', r.village_code); continue; }
        const vb = villageIndex?.get(code);
        const status = text(r.village_status);
        const cat = text(r.village_category);
        row = base('VILLAGE', code, int(r.village_version), name, r.village_name_local, state, unitId('SUBDISTRICT', sub), {
          districtCode: district,
          subdistrictCode: sub,
          blockCode: vb?.blockCode ?? null,
          panchayatCode: vb?.panchayatCode ?? null,
          census2001Code: optCode(r.village_census_2001_code),
          census2011Code: optCode(r.village_census_2011_code),
          category: [status, cat].filter(Boolean).join(' / ') || null,
        });
        break;
      }
      case 'pri_local_bodies': {
        const code = int(r.local_body_code);
        const state = int(r.state_code);
        const name = text(r.local_body_name);
        const parent = int(r.parent_local_body_code);
        if (!code || !state || !name) { reject('missing local body code, state code or name', r.local_body_code); continue; }
        row = base('PANCHAYAT', code, int(r.local_body_version), name, r.local_body_name_local, state, null, {
          panchayatCode: code,
          category: text(r.local_body_type_name),
          localBodyTypeCode: int(r.local_body_type_code),
        });
        // Parent is another panchayat (resolved below, after all are read) or the state.
        pending.push({ row, parentLocal: parent && parent > 0 ? unitId('PANCHAYAT', parent) : unitId('STATE', state) });
        continue;
      }
      case 'urban_local_bodies': {
        const code = int(r.local_body_code);
        const state = int(r.state_code);
        const name = text(r.local_body_name);
        if (!code || !state || !name) { reject('missing local body code, state code or name', r.local_body_code); continue; }
        row = base('URBAN_LOCAL_BODY', code, int(r.local_body_version), name, r.local_body_name_local, state, unitId('STATE', state), {
          census2011Code: optCode(r.local_body_census_2011_code),
          localBodyTypeCode: int(r.local_body_type_code),
        });
        break;
      }
      case 'urban_local_body_wards': {
        const code = int(r.ward_code);
        const ulb = int(r.local_body_code);
        const state = int(r.state_code);
        const name = text(r.ward_name);
        if (!code || !ulb || !state || !name) { reject('missing ward code, local body code, state code or name', r.ward_code); continue; }
        row = base('WARD', code, null, name, null, state, unitId('URBAN_LOCAL_BODY', ulb), { category: text(r.ward_number) });
        break;
      }
      default:
        throw new Error(`Unknown LGD dataset ${dataset}`);
    }
    pending.push({ row });
  }

  // Panchayats reference each other: accept parents from this dataset too.
  const localIds = new Set(pending.map((p) => p.row.id));
  for (const p of pending) {
    const parentId = p.parentLocal ?? p.row.parentId;
    if (parentId && !knownParents.has(parentId) && !localIds.has(parentId)) {
      rejected.push({ code: String(p.row.lgdCode), reason: `parent ${parentId} is not a known LGD unit` });
      continue;
    }
    const row = finish({ ...p.row, parentId });
    const prev = byId.get(row.id);
    if (prev) {
      duplicates++;
      if ((row.version ?? 0) <= (prev.version ?? 0)) continue;
    }
    byId.set(row.id, row);
  }

  let rows = [...byId.values()];
  if (dataset === 'pri_local_bodies') {
    // A panchayat whose parent panchayat was itself rejected has no parent to attach to: reject it too.
    for (let changed = true; changed; ) {
      changed = false;
      const ids = new Set(rows.map((r) => r.id));
      const next: AdminUnitRow[] = [];
      for (const r of rows) {
        if (r.parentId && !knownParents.has(r.parentId) && !ids.has(r.parentId)) {
          rejected.push({ code: String(r.lgdCode), reason: `parent ${r.parentId} was rejected` });
          changed = true;
        } else next.push(r);
      }
      rows = next;
    }
    rows = orderParentsFirst(rows);
  }
  return { rows, rejected, duplicates, read };
}

function base(
  level: AdminLevel,
  code: number,
  version: number | null,
  name: string,
  nameLocal: string | null | undefined,
  stateCode: number,
  parentId: string | null,
  extra: Partial<Omit<AdminUnitRow, 'id' | 'level' | 'lgdCode' | 'version' | 'name' | 'nameLocal' | 'stateCode' | 'parentId' | 'contentHash'>>,
): Omit<AdminUnitRow, 'contentHash'> {
  const local = text(nameLocal);
  return {
    id: unitId(level, code),
    level,
    lgdCode: code,
    version,
    name,
    nameLocal: local && local !== name ? local : null,
    stateCode,
    districtCode: null,
    subdistrictCode: null,
    blockCode: null,
    panchayatCode: null,
    parentId,
    census2001Code: null,
    census2011Code: null,
    category: null,
    localBodyTypeCode: null,
    ...extra,
  };
}

/** Topological order so a parent row is always written before its children (self-referencing FK). */
export function orderParentsFirst(rows: AdminUnitRow[]): AdminUnitRow[] {
  const ids = new Set(rows.map((r) => r.id));
  const depth = new Map<string, number>();
  const byId = new Map(rows.map((r) => [r.id, r]));
  const depthOf = (id: string, seen = new Set<string>()): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const r = byId.get(id);
    if (!r || !r.parentId || !ids.has(r.parentId) || seen.has(id)) {
      depth.set(id, 0);
      return 0;
    }
    seen.add(id);
    const d = depthOf(r.parentId, seen) + 1;
    depth.set(id, d);
    return d;
  };
  return [...rows].sort((a, b) => depthOf(a.id) - depthOf(b.id));
}

/** LGD writes conjunctions as "And" and prefixes one UT with "The"; show them as people write them. */
export function displayStateName(lgdName: string): string {
  const n = lgdName.trim().replace(/^the\s+/i, '');
  return n
    .split(/\s+/)
    .map((w) => (w.toLowerCase() === 'and' ? 'and' : w))
    .join(' ');
}
