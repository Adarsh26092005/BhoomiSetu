import { createReadStream, existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { createInterface } from 'readline';
import { createGunzip } from 'zlib';
import { PrismaClient } from '@prisma/client';
import {
  AdminLevel,
  AdminUnitRow,
  LGD_DATASET_LEVELS,
  LgdRecord,
  buildVillageBlockIndex,
  mapDataset,
} from './lgd-mapping';

/**
 * Loads a verified LGD snapshot (written by scripts/lgd/lgd_tool.py fetch) into admin_units.
 *
 * - Validation: codes must be positive integers, names non-empty, and the parent must exist.
 * - Deduplication: one row per (level, LGD code); the highest LGD version wins.
 * - Change detection: a content hash per row; unchanged rows only have lastSeenOn moved.
 * - Retirement: a unit that is no longer published is marked inactive, never deleted.
 * - Source tracking: every dataset run is recorded in data_sync_runs with counts and rejects.
 */

export interface LgdManifest {
  source: {
    id: string;
    name: string;
    publisher: string;
    url: string;
    upstream_url?: string;
    licence?: string;
  };
  datasets: Record<
    string,
    { observed_on: string; identity: string; sha256: string; source_url: string; rows: number; columns: string[]; file: string }
  >;
}

export interface LgdLoadOptions {
  /** Directory holding manifest.json and the *.ndjson.gz files. */
  dir: string;
  /** Load only these LGD state codes. Retirement is then limited to units of these States/UTs. */
  stateCodes?: number[];
  /** Load only these datasets (in the fixed parent-first order). */
  datasets?: string[];
  /** Re-load a dataset even when the same snapshot identity was already loaded. */
  force?: boolean;
  /** Allow one run to retire more than MAX_RETIRE_FRACTION of a level's active units. */
  allowMassRetire?: boolean;
  triggeredById?: string;
  log?: (line: string) => void;
}

export interface DatasetResult {
  dataset: string;
  status: 'SUCCEEDED' | 'FAILED' | 'SKIPPED';
  rowsRead: number;
  inserted: number;
  updated: number;
  unchanged: number;
  retired: number;
  rejected: number;
  error?: string;
}

const BATCH = 2000;
const MAX_RETIRE_FRACTION = 0.05;

const PARENT_LEVELS: Record<AdminLevel, AdminLevel[]> = {
  STATE: [],
  DISTRICT: ['STATE'],
  SUBDISTRICT: ['DISTRICT'],
  BLOCK: ['DISTRICT'],
  PANCHAYAT: ['STATE', 'PANCHAYAT'],
  VILLAGE: ['SUBDISTRICT'],
  URBAN_LOCAL_BODY: ['STATE'],
  WARD: ['URBAN_LOCAL_BODY'],
};

export function readManifest(dir: string): LgdManifest {
  const path = join(resolve(dir), 'manifest.json');
  if (!existsSync(path)) throw new Error(`No LGD manifest at ${path}; run "python scripts/lgd/lgd_tool.py fetch --out <dir>" first`);
  const m = JSON.parse(readFileSync(path, 'utf8')) as LgdManifest;
  if (!m?.source?.id || !m.datasets) throw new Error('LGD manifest is malformed');
  return m;
}

export async function readNdjsonGz(path: string, keep?: (r: LgdRecord) => boolean): Promise<LgdRecord[]> {
  const out: LgdRecord[] = [];
  const rl = createInterface({ input: createReadStream(path).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    const r = JSON.parse(line) as LgdRecord;
    if (!keep || keep(r)) out.push(r);
  }
  return out;
}

export async function loadLgdSnapshot(prisma: PrismaClient, opts: LgdLoadOptions): Promise<DatasetResult[]> {
  const log = opts.log ?? (() => undefined);
  const manifest = readManifest(opts.dir);
  const src = manifest.source;
  await prisma.dataSource.upsert({
    where: { id: src.id },
    create: { id: src.id, name: src.name, publisher: src.publisher, url: src.url, upstreamUrl: src.upstream_url ?? null, licence: src.licence ?? null },
    update: { name: src.name, publisher: src.publisher, url: src.url, upstreamUrl: src.upstream_url ?? null, licence: src.licence ?? null },
  });

  const states = opts.stateCodes?.length ? new Set(opts.stateCodes.map(String)) : null;
  const keep = states ? (r: LgdRecord) => states.has(String(r.state_code ?? '')) : undefined;
  const wanted = opts.datasets?.length ? new Set(opts.datasets) : null;
  const results: DatasetResult[] = [];

  for (const { dataset, level } of LGD_DATASET_LEVELS) {
    if (wanted && !wanted.has(dataset)) continue;
    const meta = manifest.datasets[dataset];
    if (!meta) throw new Error(`Manifest has no "${dataset}" dataset`);
    const observedOn = new Date(`${meta.observed_on}T00:00:00Z`);

    if (!opts.force && !states) {
      const last = await prisma.dataSyncRun.findFirst({
        where: { sourceId: src.id, dataset, status: 'SUCCEEDED', identity: meta.identity },
        select: { id: true },
      });
      if (last) {
        await prisma.dataSyncRun.create({
          data: { sourceId: src.id, dataset, observedOn, identity: meta.identity, sha256: meta.sha256, status: 'SKIPPED', triggeredById: opts.triggeredById ?? null, finishedAt: new Date() },
        });
        log(`${dataset}: snapshot ${meta.identity.slice(0, 12)} already loaded; skipped`);
        results.push({ dataset, status: 'SKIPPED', rowsRead: 0, inserted: 0, updated: 0, unchanged: 0, retired: 0, rejected: 0 });
        continue;
      }
    }

    // A per-state load is recorded under its own identity, so it never counts as a full load.
    const runIdentity = states ? `${meta.identity}#states=${[...states].sort().join(',')}` : meta.identity;
    const run = await prisma.dataSyncRun.create({
      data: { sourceId: src.id, dataset, observedOn, identity: runIdentity, sha256: meta.sha256, status: 'RUNNING', triggeredById: opts.triggeredById ?? null },
    });
    try {
      const records = await readNdjsonGz(join(resolve(opts.dir), meta.file), keep);
      let villageIndex;
      if (dataset === 'villages') {
        const vbMeta = manifest.datasets['villages_by_blocks'];
        if (vbMeta) villageIndex = buildVillageBlockIndex(await readNdjsonGz(join(resolve(opts.dir), vbMeta.file), keep));
      }
      const parents = await knownIds(prisma, PARENT_LEVELS[level]);
      const mapped = mapDataset(dataset, records, parents, villageIndex);
      if (!states && meta.rows && mapped.read !== meta.rows) {
        throw new Error(`${dataset}: read ${mapped.read} rows but the manifest lists ${meta.rows}`);
      }
      const counts = await writeLevel(prisma, level, mapped.rows, observedOn, src.id, {
        retire: true,
        stateCodes: opts.stateCodes?.length ? opts.stateCodes : undefined,
        allowMassRetire: !!opts.allowMassRetire,
      });
      const result: DatasetResult = {
        dataset,
        status: 'SUCCEEDED',
        rowsRead: mapped.read,
        ...counts,
        rejected: mapped.rejected.length,
      };
      await prisma.dataSyncRun.update({
        where: { id: run.id },
        data: {
          status: 'SUCCEEDED',
          rowsRead: result.rowsRead,
          inserted: result.inserted,
          updated: result.updated,
          unchanged: result.unchanged,
          retired: result.retired,
          rejected: result.rejected,
          rejectSample: mapped.rejected.length ? (mapped.rejected.slice(0, 50) as never) : undefined,
          finishedAt: new Date(),
        },
      });
      log(`${dataset}: read ${result.rowsRead}, inserted ${result.inserted}, updated ${result.updated}, unchanged ${result.unchanged}, retired ${result.retired}, rejected ${result.rejected}${mapped.duplicates ? `, duplicate codes ${mapped.duplicates}` : ''}`);
      results.push(result);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await prisma.dataSyncRun.update({ where: { id: run.id }, data: { status: 'FAILED', error: message.slice(0, 4000), finishedAt: new Date() } });
      log(`${dataset}: FAILED: ${message}`);
      results.push({ dataset, status: 'FAILED', rowsRead: 0, inserted: 0, updated: 0, unchanged: 0, retired: 0, rejected: 0, error: message });
      // Children depend on this level: stop rather than load them against a stale parent set.
      break;
    }
  }

  if (!wanted || wanted.has('states')) await ensureIntegrationRegister(prisma);
  return results;
}

async function knownIds(prisma: PrismaClient, levels: AdminLevel[]): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const level of levels) {
    const rows = await prisma.adminUnit.findMany({ where: { level }, select: { id: true } });
    for (const r of rows) ids.add(r.id);
  }
  return ids;
}

async function writeLevel(
  prisma: PrismaClient,
  level: AdminLevel,
  rows: AdminUnitRow[],
  observedOn: Date,
  sourceId: string,
  opts: { retire: boolean; allowMassRetire: boolean; stateCodes?: number[] },
): Promise<{ inserted: number; updated: number; unchanged: number; retired: number }> {
  const existing = new Map<string, { contentHash: string; isActive: boolean }>();
  for (const e of await prisma.adminUnit.findMany({ where: { level, ...(opts.stateCodes ? { stateCode: { in: opts.stateCodes } } : {}) }, select: { id: true, contentHash: true, isActive: true } })) {
    existing.set(e.id, { contentHash: e.contentHash, isActive: e.isActive });
  }

  const toWrite: AdminUnitRow[] = [];
  const unchangedIds: string[] = [];
  let inserted = 0;
  let updated = 0;
  for (const r of rows) {
    const prev = existing.get(r.id);
    if (!prev) {
      inserted++;
      toWrite.push(r);
    } else if (prev.contentHash !== r.contentHash || !prev.isActive) {
      updated++;
      toWrite.push(r);
    } else {
      unchangedIds.push(r.id);
    }
  }

  const seen = new Set(rows.map((r) => r.id));
  const toRetire = opts.retire ? [...existing.entries()].filter(([id, e]) => e.isActive && !seen.has(id)).map(([id]) => id) : [];
  const active = [...existing.values()].filter((e) => e.isActive).length;
  if (toRetire.length && active && toRetire.length / active > MAX_RETIRE_FRACTION && !opts.allowMassRetire) {
    throw new Error(
      `${level}: this snapshot would retire ${toRetire.length} of ${active} active units (over ${MAX_RETIRE_FRACTION * 100}%). ` +
        'Check the snapshot; re-run with --allow-mass-retire if it is genuine.',
    );
  }

  for (let i = 0; i < toWrite.length; i += BATCH) {
    const batch = toWrite.slice(i, i + BATCH);
    await withRetry(() => upsertBatch(prisma, batch, observedOn, sourceId));
  }
  for (let i = 0; i < unchangedIds.length; i += BATCH * 5) {
    const ids = unchangedIds.slice(i, i + BATCH * 5);
    await withRetry(() => prisma.$executeRaw`UPDATE "admin_units" SET "lastSeenOn" = ${observedOn}::date WHERE "id" = ANY(${ids}::text[]) AND "lastSeenOn" < ${observedOn}::date`);
  }
  for (let i = 0; i < toRetire.length; i += BATCH * 5) {
    const ids = toRetire.slice(i, i + BATCH * 5);
    await withRetry(() => prisma.$executeRaw`UPDATE "admin_units" SET "isActive" = false, "retiredAt" = now(), "updatedAt" = now() WHERE "id" = ANY(${ids}::text[]) AND "isActive" = true`);
  }
  return { inserted, updated, unchanged: unchangedIds.length, retired: toRetire.length };
}

/** Every write here is idempotent, so a dropped pooler connection is retried a few times. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const transient = /closed the connection|Can't reach database server|Connection terminated|ECONNRESET|P1001|P1017|EMAXCONN/i.test(msg);
      if (!transient || i >= attempts) throw e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

async function upsertBatch(prisma: PrismaClient, rows: AdminUnitRow[], observedOn: Date, sourceId: string): Promise<void> {
  const col = <K extends keyof AdminUnitRow>(k: K) => rows.map((r) => r[k]);
  await prisma.$executeRaw`
    INSERT INTO "admin_units" ("id","level","lgdCode","version","name","nameLocal","stateCode","districtCode","subdistrictCode","blockCode","panchayatCode","parentId","census2001Code","census2011Code","category","localBodyTypeCode","contentHash","isActive","firstSeenOn","lastSeenOn","retiredAt","sourceId","updatedAt")
    SELECT u.id, u.level::"AdminUnitLevel", u.lgd, u.ver, u.name, u.name_local, u.state, u.district, u.subdistrict, u.block, u.panchayat, u.parent, u.c2001, u.c2011, u.category, u.lbtype, u.hash, true, ${observedOn}::date, ${observedOn}::date, NULL, ${sourceId}, now()
    FROM unnest(
      ${col('id')}::text[], ${col('level')}::text[], ${col('lgdCode')}::int[], ${col('version')}::int[], ${col('name')}::text[], ${col('nameLocal')}::text[],
      ${col('stateCode')}::int[], ${col('districtCode')}::int[], ${col('subdistrictCode')}::int[], ${col('blockCode')}::int[], ${col('panchayatCode')}::int[],
      ${col('parentId')}::text[], ${col('census2001Code')}::text[], ${col('census2011Code')}::text[], ${col('category')}::text[], ${col('localBodyTypeCode')}::int[], ${col('contentHash')}::text[]
    ) AS u(id, level, lgd, ver, name, name_local, state, district, subdistrict, block, panchayat, parent, c2001, c2011, category, lbtype, hash)
    ON CONFLICT ("id") DO UPDATE SET
      "version" = EXCLUDED."version", "name" = EXCLUDED."name", "nameLocal" = EXCLUDED."nameLocal", "stateCode" = EXCLUDED."stateCode",
      "districtCode" = EXCLUDED."districtCode", "subdistrictCode" = EXCLUDED."subdistrictCode", "blockCode" = EXCLUDED."blockCode",
      "panchayatCode" = EXCLUDED."panchayatCode", "parentId" = EXCLUDED."parentId", "census2001Code" = EXCLUDED."census2001Code",
      "census2011Code" = EXCLUDED."census2011Code", "category" = EXCLUDED."category", "localBodyTypeCode" = EXCLUDED."localBodyTypeCode",
      "contentHash" = EXCLUDED."contentHash", "isActive" = true, "retiredAt" = NULL, "lastSeenOn" = EXCLUDED."lastSeenOn",
      "sourceId" = EXCLUDED."sourceId", "updatedAt" = now()`;
}

/**
 * One availability row per State/UT. Created as NOT_INTEGRATED with no portal or system named:
 * those are filled in by an administrator when an authorised integration actually exists.
 */
async function ensureIntegrationRegister(prisma: PrismaClient): Promise<void> {
  const states = await prisma.adminUnit.findMany({ where: { level: 'STATE', isActive: true }, select: { lgdCode: true, name: true } });
  for (const s of states) {
    await prisma.landRecordIntegration.upsert({
      where: { lgdStateCode: s.lgdCode },
      create: { lgdStateCode: s.lgdCode, stateName: s.name },
      update: { stateName: s.name },
    });
  }
}
