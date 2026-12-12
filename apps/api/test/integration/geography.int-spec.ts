/**
 * LGD geography against a REAL PostgreSQL schema (nlams_test): loading a snapshot, re-sync
 * (skip / update / retire, never delete), validation rejects, the mass-retirement guard, the
 * public lookups and the officer-only coverage and land-record integration register.
 *
 * The fixture holds genuine LGD rows (Karnataka → Bengaluru Urban → Bengaluru North, its gram
 * panchayat chain, and two wards of Kalaburagi City Corporation) from the 2026-12-08 snapshot.
 * The "v2" snapshot below is a deliberate test variation of it, not published data.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { gzipSync } from 'zlib';
import { PrismaClient } from '@prisma/client';
import request = require('supertest');
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { loadLgdSnapshot } from '../../src/geography/lgd-loader';
import { assertSafeTestTarget } from './test-database';

const API_ROOT = path.resolve(__dirname, '..', '..');
const PASSWORD = 'DevAdmin@NLAMS2026!';
type Rec = Record<string, string | null>;
const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'lgd-karnataka-sample.json'), 'utf8')) as Record<string, Rec[]>;

async function bootApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true } }),
  );
  app.useGlobalFilters(new AllExceptionsFilter(), new HttpExceptionFilter());
  await app.init();
  return app;
}

function runSeed(): void {
  const tsNode = path.join(API_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'ts-node.cmd' : 'ts-node');
  execFileSync(tsNode, ['prisma/seed.ts'], { cwd: API_ROOT, env: { ...process.env }, shell: process.platform === 'win32', stdio: 'ignore' });
}

/** Writes a snapshot directory in the layout lgd_tool.py produces. */
function writeSnapshot(data: Record<string, Rec[]>, observedOn: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nlams-lgd-'));
  const datasets: Record<string, object> = {};
  for (const [name, rows] of Object.entries(data)) {
    const body = rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
    fs.writeFileSync(path.join(dir, `${name}.ndjson.gz`), gzipSync(body));
    const identity = createHash('sha256').update(observedOn + body).digest('hex');
    datasets[name] = { observed_on: observedOn, identity, sha256: identity, source_url: `test://${name}`, rows: rows.length, columns: Object.keys(rows[0] ?? {}), file: `${name}.ndjson.gz` };
  }
  const source = { id: 'lgd-opendata-mirror', name: 'Local Government Directory (LGD), Ministry of Panchayati Raj', publisher: 'Ministry of Panchayati Raj (test fixture)', url: 'https://github.com/ramSeraph/opendata/releases/tag/lgd-parquet-latest', upstream_url: 'https://lgdirectory.gov.in/', licence: 'Public government data' };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ source, datasets }));
  return dir;
}

describe('LGD geography (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const dirs: string[] = [];
  const token: Record<string, string> = {};
  const VILLAGES = FIXTURE.villages.map((v) => v.village_code as string);
  const SUB = FIXTURE.subdistricts[0].subdistrict_code as string;

  const as = (bearer?: string) => {
    const srv = app.getHttpServer();
    const auth = (r: request.Test) => (bearer ? r.set('Authorization', `Bearer ${bearer}`) : r);
    return {
      get: (url: string) => auth(request(srv).get(`/api/v1${url}`)),
      patch: (url: string, body: object = {}) => auth(request(srv).patch(`/api/v1${url}`)).send(body),
      post: (url: string, body: object = {}) => auth(request(srv).post(`/api/v1${url}`)).send(body),
    };
  };
  const snapshot = (data: Record<string, Rec[]>, observedOn: string) => {
    const d = writeSnapshot(data, observedOn);
    dirs.push(d);
    return d;
  };
  const count = (level: string, isActive?: boolean) =>
    prisma.adminUnit.count({ where: { level: level as never, ...(isActive === undefined ? {} : { isActive }) } });

  beforeAll(async () => {
    assertSafeTestTarget(process.env.DATABASE_URL!);
    prisma = new PrismaClient();
    runSeed();
    app = await bootApp();
    for (const [who, mail, loginType] of [
      ['admin', 'superadmin@nlams.gov.in', 'ADMIN'],
      ['kaDistrict', 'ka.district.officer@nlams.gov.in', 'OFFICER'],
      ['kaRevenue', 'ka.revenue.officer@nlams.gov.in', 'OFFICER'],
    ]) {
      const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: mail, password: PASSWORD, loginType });
      expect(res.status).toBe(200);
      token[who] = res.body.accessToken;
    }
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  });

  it('loads a snapshot parent-first with validation, linking villages to block and gram panchayat', async () => {
    const results = await loadLgdSnapshot(prisma, { dir: snapshot(FIXTURE, '2026-12-08') });
    expect(results.map((r) => [r.dataset, r.status])).toEqual([
      ['states', 'SUCCEEDED'],
      ['districts', 'SUCCEEDED'],
      ['subdistricts', 'SUCCEEDED'],
      ['blocks', 'SUCCEEDED'],
      ['pri_local_bodies', 'SUCCEEDED'],
      ['villages', 'SUCCEEDED'],
      ['urban_local_bodies', 'SUCCEEDED'],
      ['urban_local_body_wards', 'SUCCEEDED'],
    ]);
    expect(results.every((r) => r.rejected === 0)).toBe(true);
    expect([await count('STATE'), await count('DISTRICT'), await count('SUBDISTRICT'), await count('BLOCK'), await count('PANCHAYAT'), await count('VILLAGE'), await count('URBAN_LOCAL_BODY'), await count('WARD')]).toEqual([1, 1, 1, 1, 3, 3, 1, 2]);

    const village = await prisma.adminUnit.findUniqueOrThrow({ where: { id: `VILLAGE:${VILLAGES[0]}` } });
    const vb = FIXTURE.villages_by_blocks.find((r) => r.village_code === VILLAGES[0])!;
    expect(village).toMatchObject({ parentId: `SUBDISTRICT:${SUB}`, stateCode: 29, districtCode: 525, blockCode: Number(vb.block_code), panchayatCode: Number(vb.local_body_code), isActive: true, sourceId: 'lgd-opendata-mirror' });

    const runs = await prisma.dataSyncRun.findMany({ where: { status: 'SUCCEEDED' } });
    expect(runs).toHaveLength(8);
    const register = await prisma.landRecordIntegration.findUniqueOrThrow({ where: { lgdStateCode: 29 } });
    // Nothing invented: no record system or portal until an administrator records an authorised one.
    expect(register).toMatchObject({ stateName: 'Karnataka', status: 'NOT_INTEGRATED', recordSystem: null, portalUrl: null });
  });

  it('skips datasets whose snapshot was already loaded', async () => {
    const results = await loadLgdSnapshot(prisma, { dir: snapshot(FIXTURE, '2026-12-08') });
    expect(results.every((r) => r.status === 'SKIPPED')).toBe(true);
    expect(await count('VILLAGE')).toBe(3);
  });

  describe('re-sync with a changed snapshot', () => {
    const [keep, rename, drop] = VILLAGES;
    const v2 = () => ({
      ...FIXTURE,
      villages: [
        ...FIXTURE.villages.filter((v) => v.village_code === keep),
        { ...FIXTURE.villages.find((v) => v.village_code === rename)!, village_name: 'Renamed In Test', village_version: '9' },
        { ...FIXTURE.villages[0], village_code: '99999901', village_name: 'Orphan', subdistrict_code: '99999' },
      ],
    });

    it('refuses to retire a large share of a level without explicit approval, and stops before children', async () => {
      const results = await loadLgdSnapshot(prisma, { dir: snapshot(v2(), '2026-12-15'), datasets: ['villages', 'urban_local_bodies'] });
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({ dataset: 'villages', status: 'FAILED' });
      expect(results[0].error).toContain('--allow-mass-retire');
      expect(await prisma.adminUnit.findUnique({ where: { id: `VILLAGE:${rename}` } })).toMatchObject({ name: FIXTURE.villages.find((v) => v.village_code === rename)!.village_name });
      const failed = await prisma.dataSyncRun.findFirstOrThrow({ where: { dataset: 'villages', status: 'FAILED' } });
      expect(failed.error).toContain('would retire 1 of 3');
    });

    it('updates changed units, retires missing ones (never deletes) and records rejects', async () => {
      const results = await loadLgdSnapshot(prisma, { dir: snapshot(v2(), '2026-12-15'), datasets: ['villages'], allowMassRetire: true });
      expect(results[0]).toMatchObject({ status: 'SUCCEEDED', rowsRead: 3, inserted: 0, updated: 1, unchanged: 1, retired: 1, rejected: 1 });
      expect(await prisma.adminUnit.findUniqueOrThrow({ where: { id: `VILLAGE:${rename}` } })).toMatchObject({ name: 'Renamed In Test', version: 9, isActive: true });
      const retired = await prisma.adminUnit.findUniqueOrThrow({ where: { id: `VILLAGE:${drop}` } });
      expect(retired.isActive).toBe(false);
      expect(retired.retiredAt).not.toBeNull();
      expect(await prisma.adminUnit.findUnique({ where: { id: 'VILLAGE:99999901' } })).toBeNull();
      const run = await prisma.dataSyncRun.findFirstOrThrow({ where: { dataset: 'villages', status: 'SUCCEEDED', observedOn: new Date('2026-12-15') } });
      expect(run.rejectSample).toEqual([{ code: '99999901', reason: 'parent SUBDISTRICT:99999 is not a known LGD unit' }]);
      const kept = await prisma.adminUnit.findUniqueOrThrow({ where: { id: `VILLAGE:${keep}` } });
      expect(kept.lastSeenOn.toISOString().slice(0, 10)).toBe('2026-12-15');
    });

    it('never deletes an administrative unit, even directly in SQL', async () => {
      await expect(prisma.$executeRawUnsafe(`DELETE FROM "admin_units" WHERE "id" = 'VILLAGE:${drop}'`)).rejects.toThrow(/never deleted/);
    });

    it('restores units on a per-state load', async () => {
      const results = await loadLgdSnapshot(prisma, { dir: snapshot(FIXTURE, '2026-12-16'), datasets: ['villages'], stateCodes: [29] });
      expect(results[0]).toMatchObject({ status: 'SUCCEEDED', retired: 0, updated: 2 });
      expect(await count('VILLAGE', true)).toBe(3);
    });

    it('retires, on a per-state load, only units of that State/UT that LGD dropped', async () => {
      const v3 = { ...FIXTURE, villages: FIXTURE.villages.filter((v) => v.village_code !== drop) };
      const other = await loadLgdSnapshot(prisma, { dir: snapshot(v3, '2026-12-17'), datasets: ['villages'], stateCodes: [27], allowMassRetire: true });
      expect(other[0]).toMatchObject({ status: 'SUCCEEDED', rowsRead: 0, retired: 0 });
      const own = await loadLgdSnapshot(prisma, { dir: snapshot(v3, '2026-12-17'), datasets: ['villages'], stateCodes: [29], allowMassRetire: true });
      expect(own[0]).toMatchObject({ status: 'SUCCEEDED', retired: 1 });
      const back = await loadLgdSnapshot(prisma, { dir: snapshot(FIXTURE, '2026-12-18'), datasets: ['villages'], stateCodes: [29] });
      expect(back[0]).toMatchObject({ status: 'SUCCEEDED', updated: 1, retired: 0 });
      // A per-state run never counts as a full load of the dataset.
      const run = await prisma.dataSyncRun.findFirstOrThrow({ where: { dataset: 'villages', observedOn: new Date('2026-12-18') } });
      expect(run.identity).toMatch(/#states=29$/);
    });
  });

  describe('API', () => {
    it('serves States/UTs and units publicly, with names as people write them', async () => {
      const states = await as().get('/geography/states');
      expect(states.status).toBe(200);
      expect(states.body.map((s: { name: string; lgdCode: number }) => [s.lgdCode, s.name])).toEqual([[29, 'Karnataka']]);

      const subs = await as().get('/geography/units?level=SUBDISTRICT&district=525');
      expect(subs.status).toBe(200);
      expect(subs.body.items.map((s: { id: string }) => s.id)).toEqual([`SUBDISTRICT:${SUB}`]);

      const villages = await as().get(`/geography/units?level=VILLAGE&parent=SUBDISTRICT:${SUB}&q=${encodeURIComponent(FIXTURE.villages[0].village_name!.slice(0, 4))}`);
      expect(villages.status).toBe(200);
      expect(villages.body.items.length).toBeGreaterThanOrEqual(1);
    });

    it('requires a narrowing filter for very large levels', async () => {
      const res = await as().get('/geography/units?level=VILLAGE');
      expect(res.status).toBe(400);
      expect((await as().get('/geography/units?level=COUNTRY')).status).toBe(400);
    });

    it('returns a unit with its ancestry and child counts', async () => {
      const res = await as().get(`/geography/units/VILLAGE:${VILLAGES[0]}`);
      expect(res.status).toBe(200);
      expect(res.body.ancestors.map((a: { id: string }) => a.id)).toEqual(['STATE:29', 'DISTRICT:525', `SUBDISTRICT:${SUB}`]);
      expect(res.body.source).toMatchObject({ id: 'lgd-opendata-mirror', upstreamUrl: 'https://lgdirectory.gov.in/' });
      const sub = await as().get(`/geography/units/SUBDISTRICT:${SUB}`);
      expect(sub.body.children).toEqual([{ level: 'VILLAGE', count: 3 }]);
      expect((await as().get('/geography/units/VILLAGE:1')).status).toBe(404);
    });

    it('shows coverage, sync runs and data gaps to senior officers only', async () => {
      expect((await as().get('/geography/coverage')).status).toBe(401);
      expect((await as(token.kaRevenue).get('/geography/coverage')).status).toBe(403);
      const res = await as(token.kaDistrict).get('/geography/coverage');
      expect(res.status).toBe(200);
      expect(res.body.levels.find((l: { level: string }) => l.level === 'VILLAGE')).toEqual({ level: 'VILLAGE', active: 3, retired: 0 });
      expect(res.body.latestRuns.length).toBeGreaterThanOrEqual(8);
      expect(res.body.gaps.length).toBeGreaterThan(0);
      expect(res.body.landRecordIntegrations).toEqual([expect.objectContaining({ lgdStateCode: 29, status: 'NOT_INTEGRATED' })]);
    });

    it('lets only a Super Admin record an integration, and only with an authorisation reference', async () => {
      expect((await as(token.kaDistrict).patch('/geography/land-record-integrations/29', { status: 'REQUESTED' })).status).toBe(403);
      const noRef = await as(token.admin).patch('/geography/land-record-integrations/29', { status: 'ACTIVE' });
      expect(noRef.status).toBe(400);
      const http = await as(token.admin).patch('/geography/land-record-integrations/29', { portalUrl: 'http://example.invalid' });
      expect(http.status).toBe(400);
      const requested = await as(token.admin).patch('/geography/land-record-integrations/29', { status: 'REQUESTED', coverageNotes: 'Access requested from the State revenue department.' });
      expect(requested.status).toBe(200);
      expect(requested.body).toMatchObject({ status: 'REQUESTED', authorizationReference: null });
      const audit = await prisma.auditLog.findFirst({ where: { action: 'LAND_RECORD_INTEGRATION_UPDATED', entityId: requested.body.id } });
      expect(audit?.previousState).toMatchObject({ status: 'NOT_INTEGRATED' });
      expect((await as(token.admin).patch('/geography/land-record-integrations/99', { status: 'REQUESTED' })).status).toBe(404);
      expect((await as(token.admin).patch('/geography/land-record-integrations/29', { status: 'DONE' })).status).toBe(400);
    });

    describe('per-State verification and sync', () => {
      beforeAll(() => {
        process.env.LGD_SNAPSHOT_DIR = snapshot(FIXTURE, '2026-12-18');
      });
      afterAll(() => {
        delete process.env.LGD_SNAPSHOT_DIR;
      });

      it('shows every level of a State/UT matching the LGD snapshot', async () => {
        expect((await as(token.kaRevenue).get('/geography/states/29/reconciliation')).status).toBe(403);
        const res = await as(token.kaDistrict).get('/geography/states/29/reconciliation');
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ stateCode: 29, stateName: 'Karnataka', matches: true, villageLinks: { villages: 3, withBlock: 3, withGramPanchayat: 3 } });
        const village = res.body.levels.find((l: { level: string }) => l.level === 'VILLAGE');
        expect(village).toMatchObject({ published: 3, expected: 3, loaded: 3, missing: 0, outdated: 0, extra: 0, brokenParents: 0, matches: true });
        expect(res.body.levels).toHaveLength(8);
        expect((await as(token.kaDistrict).get('/geography/states/99/reconciliation')).status).toBe(404);
      });

      it('detects a unit that no longer matches LGD, and a Super Admin sync repairs it', async () => {
        const id = `VILLAGE:${VILLAGES[1]}`;
        await prisma.adminUnit.update({ where: { id }, data: { name: 'Edited Outside LGD', contentHash: 'x' } });
        const before = await as(token.kaDistrict).get('/geography/states/29/reconciliation');
        expect(before.body.matches).toBe(false);
        expect(before.body.levels.find((l: { level: string }) => l.level === 'VILLAGE')).toMatchObject({ outdated: 1, matches: false, samples: expect.objectContaining({ outdated: [id] }) });

        expect((await as(token.kaDistrict).post('/geography/states/29/sync')).status).toBe(403);
        const started = await as(token.admin).post('/geography/states/29/sync');
        expect(started.status).toBe(202);
        expect(started.body).toMatchObject({ running: true, stateCode: 29, stateName: 'Karnataka' });
        let status = started.body;
        for (let i = 0; i < 120 && status.running; i++) {
          await new Promise((r) => setTimeout(r, 500));
          status = (await as(token.kaDistrict).get('/geography/sync-status')).body;
        }
        expect(status).toMatchObject({ running: false, stateCode: 29 });
        expect(status.error).toBeUndefined();
        expect(status.results.every((r: { status: string }) => r.status === 'SUCCEEDED')).toBe(true);
        expect(await prisma.adminUnit.findUniqueOrThrow({ where: { id } })).toMatchObject({ name: FIXTURE.villages[1].village_name });
        const after = await as(token.kaDistrict).get('/geography/states/29/reconciliation');
        expect(after.body.matches).toBe(true);
        expect(await prisma.auditLog.count({ where: { action: 'LGD_STATE_SYNC_STARTED', entityId: 'STATE:29' } })).toBe(1);
      });
    });
  });
});
