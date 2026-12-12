/**
 * Citizen module P2 against a REAL PostgreSQL schema (nlams_test): the land register kept by the
 * Revenue Officer, ownership claims (citizen → officer-verified link to a recorded owner), My Lands,
 * encumbrances and the tamper-evident ownership ledger.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PrismaClient } from '@prisma/client';
import request = require('supertest');
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { assertSafeTestTarget } from './test-database';

const API_ROOT = path.resolve(__dirname, '..', '..');
const PASSWORD = 'DevAdmin@NLAMS2026!';
const CITIZEN_PASSWORD = 'Citizen#Test2026';

const OFFICERS = {
  admin: ['superadmin@nlams.gov.in', 'ADMIN'],
  kaRevenue: ['ka.revenue.officer@nlams.gov.in', 'OFFICER'],
  kaDistrict: ['ka.district.officer@nlams.gov.in', 'OFFICER'],
  mhRevenue: ['revenue.officer@nlams.gov.in', 'OFFICER'],
  kaPia: ['ka.pia.officer@nlams.gov.in', 'AGENCY'],
} as const;
type Officer = keyof typeof OFFICERS;

const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n% record of rights extract (test)\n'), Buffer.alloc(256, 0x20)]);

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

describe('Land register, ownership claims and My Lands (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let storageDir: string;
  const token: Partial<Record<Officer, string>> = {};
  const run = Date.now().toString(36);
  const village = `Testpura ${run}`;
  const ulpin = `KA${run.toUpperCase()}`.padEnd(14, '7').slice(0, 14);
  let parcelId: string;
  let owners: Array<{ landownerId: string; fullName: string; sharePercent: number }>;
  let citizenA: string;
  let citizenB: string;
  let claimA: string;

  const as = (bearer: string | undefined) => {
    const srv = app.getHttpServer();
    const auth = (r: request.Test) => (bearer ? r.set('Authorization', `Bearer ${bearer}`) : r);
    return {
      get: (url: string) => auth(request(srv).get(`/api/v1${url}`)),
      post: (url: string, body: object = {}) => auth(request(srv).post(`/api/v1${url}`)).send(body),
      patch: (url: string, body: object = {}) => auth(request(srv).patch(`/api/v1${url}`)).send(body),
    };
  };

  const login = (mail: string, loginType: string, password = CITIZEN_PASSWORD) =>
    request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: mail, password, loginType });

  /** Registers a citizen in Bengaluru Urban and has the Revenue Officer verify them; returns a token. */
  async function verifiedCitizen(tag: string, fullName: string) {
    const mail = `citizen.${tag}.${run}@example.in`;
    let r = request(app.getHttpServer()).post('/api/v1/citizen/register');
    const data: Record<string, string> = {
      fullName,
      email: mail,
      phone: '9876543210',
      password: CITIZEN_PASSWORD,
      idProofType: 'PAN',
      idProofNumber: 'ABCDE1234F',
      state: 'Karnataka',
      district: 'Bengaluru Urban',
      tehsil: 'Anekal',
      village: 'Sarjapura',
      addressLine: 'House 4, Main Road, Sarjapura',
      pincode: '562125',
      declaration: 'true',
    };
    for (const [k, v] of Object.entries(data)) r = r.field(k, v);
    const reg = await r.attach('idProof', PDF, 'pan.pdf');
    expect({ status: reg.status, body: reg.status === 201 ? null : reg.body }).toEqual({ status: 201, body: null });
    const profile = await prisma.citizenProfile.findFirstOrThrow({ where: { user: { email: mail } } });
    const dec = await as(token.kaRevenue).post(`/citizen-services/registrations/${profile.id}/decision`, {
      decision: 'VERIFY',
      remarks: 'Identity proof checked against the original.',
    });
    expect(dec.status).toBe(200);
    const res = await login(mail, 'CITIZEN');
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  }

  const fileClaim = (bearer: string, data: Record<string, string>, file: Buffer | null = PDF) => {
    let r = request(app.getHttpServer()).post('/api/v1/citizen/ownership-claims').set('Authorization', `Bearer ${bearer}`);
    for (const [k, v] of Object.entries(data)) r = r.field(k, v);
    if (file) r = r.attach('evidence', file, 'rtc.pdf');
    return r;
  };

  const square = [
    [77.6, 12.9],
    [77.601, 12.9],
    [77.601, 12.901],
    [77.6, 12.901],
    [77.6, 12.9],
  ];
  const newParcel = (overrides: object = {}) => ({
    surveyNumber: '45/2',
    ulpin,
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    tehsil: 'Anekal',
    village,
    landType: 'AGRICULTURAL',
    areaHectares: 2,
    recordSource: 'RTC_PAHANI',
    recordRefNumber: `RTC-${run}`,
    spatialGeometry: { type: 'Polygon', coordinates: [square] },
    owners: [
      { fullName: 'Lakshmi Gowda', fatherOrSpouseName: 'Ramesh Gowda', aadhaarLast4: '4321', sharePercent: 60 },
      { fullName: 'Suresh Gowda', sharePercent: 40 },
    ],
    ...overrides,
  });

  beforeAll(async () => {
    assertSafeTestTarget(process.env.DATABASE_URL!);
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nlams-citizen-lands-'));
    process.env.CITIZEN_STORAGE_DRIVER = 'local';
    process.env.CITIZEN_STORAGE_DIR = storageDir;
    prisma = new PrismaClient();
    runSeed();
    app = await bootApp();
    for (const who of Object.keys(OFFICERS) as Officer[]) {
      const [mail, loginType] = OFFICERS[who];
      const res = await login(mail, loginType, PASSWORD);
      expect(res.status).toBe(200);
      token[who] = res.body.accessToken;
    }
    citizenA = await verifiedCitizen('lakshmi', 'Lakshmi Gowda');
    citizenB = await verifiedCitizen('other', 'Someone Else');
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  describe('land register', () => {
    it('lets the Revenue Officer of the district record a parcel from a government record', async () => {
      const res = await as(token.kaRevenue).post('/citizen-services/land-register', newParcel());
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ isRegisterParcel: true, status: 'VERIFIED', areaHectares: 2, recordSource: 'RTC_PAHANI' });
      expect(res.body.owners).toHaveLength(2);
      expect(res.body.owners.map((o: { areaHectares: number }) => o.areaHectares).sort()).toEqual([0.8, 1.2]);
      expect(res.body.centroid).toEqual({ lat: 12.9005, lng: 77.6005 });
      expect(res.body.ledger.map((e: { eventType: string }) => e.eventType)).toEqual(['PARCEL_RECORDED']);
      parcelId = res.body.id;
      owners = res.body.owners;
      const row = await prisma.parcel.findUniqueOrThrow({ where: { id: parcelId } });
      expect(row.projectId).toBeNull();
    });

    it('refuses duplicates, bad shares and bad boundaries', async () => {
      expect((await as(token.kaRevenue).post('/citizen-services/land-register', newParcel({ ulpin: undefined }))).status).toBe(409);
      const shares = newParcel({ surveyNumber: '46', ulpin: undefined, owners: [{ fullName: 'A Person', sharePercent: 70 }] });
      expect((await as(token.kaRevenue).post('/citizen-services/land-register', shares)).status).toBe(400);
      const geo = newParcel({ surveyNumber: '47', ulpin: undefined, spatialGeometry: { type: 'Polygon', coordinates: [square.slice(0, 4)] } });
      expect((await as(token.kaRevenue).post('/citizen-services/land-register', geo)).status).toBe(400);
    });

    it('refuses anyone but a Revenue Officer whose office covers the land', async () => {
      const body = newParcel({ surveyNumber: '48', ulpin: undefined });
      expect((await as(token.mhRevenue).post('/citizen-services/land-register', body)).status).toBe(403);
      expect((await as(token.kaDistrict).post('/citizen-services/land-register', body)).status).toBe(403);
      expect((await as(token.admin).post('/citizen-services/land-register', body)).status).toBe(403);
      expect((await as(token.kaPia).post('/citizen-services/land-register', body)).status).toBe(403);
      expect((await as(citizenA).post('/citizen-services/land-register', body)).status).toBe(403);
      expect(await prisma.parcel.count({ where: { village, surveyNumber: '48' } })).toBe(0);
    });

    it('hides the parcel from officers outside its jurisdiction and from the acquisition parcel list', async () => {
      expect((await as(token.mhRevenue).get(`/citizen-services/land-register/${parcelId}`)).status).toBe(404);
      expect((await as(token.kaDistrict).get(`/citizen-services/land-register/${parcelId}`)).status).toBe(200);
      const acq = await as(token.kaRevenue).get('/parcels?limit=100');
      expect(acq.status).toBe(200);
      expect(JSON.stringify(acq.body)).not.toContain(parcelId);
      expect((await as(token.kaRevenue).get(`/parcels/${parcelId}`)).status).toBe(404);
    });
  });

  describe('ownership claims', () => {
    it('lets a verified citizen claim the parcel by survey number with evidence; routes it to the Revenue Officer', async () => {
      expect((await fileClaim(citizenA, { state: 'Karnataka', district: 'Bengaluru Urban', village, surveyNumber: '45/2' }, null)).status).toBe(400);
      expect((await fileClaim(citizenA, { state: 'Karnataka', district: 'Bengaluru Urban', village, surveyNumber: '999' })).status).toBe(404);

      const res = await fileClaim(citizenA, {
        state: 'Karnataka',
        district: 'Bengaluru Urban',
        village: village.toUpperCase(),
        surveyNumber: '45/2',
        claimantNote: 'Inherited from my father Ramesh Gowda',
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: 'PENDING', routed: true });
      expect(JSON.stringify(res.body)).not.toMatch(/claims\/|storageKey/);
      claimA = res.body.id;
      const kaRevenue = await prisma.user.findUniqueOrThrow({ where: { email: OFFICERS.kaRevenue[0] } });
      expect((await prisma.ownershipClaim.findUniqueOrThrow({ where: { id: claimA } })).assignedOfficerId).toBe(kaRevenue.id);

      expect((await fileClaim(citizenA, { ulpin })).status).toBe(409);
    });

    it('shows nothing in My Lands before verification', async () => {
      const res = await as(citizenA).get('/citizen/lands');
      expect(res.status).toBe(200);
      expect(res.body.items).toEqual([]);
      expect((await as(citizenA).get(`/citizen/lands/${parcelId}`)).status).toBe(404);
    });

    it('lets the citizen see and download their own evidence, and nobody else', async () => {
      const list = await as(citizenA).get('/citizen/ownership-claims');
      expect(list.status).toBe(200);
      const doc = list.body[0].documents[0];
      const own = await as(citizenA).get(`/citizen/documents/${doc.id}/content`);
      expect(own.status).toBe(200);
      expect(own.headers['cache-control']).toBe('private, no-store');
      expect((await as(citizenB).get(`/citizen/documents/${doc.id}/content`)).status).toBe(404);
    });

    it('keeps the queue inside jurisdiction and lets only the assigned Revenue Officer decide', async () => {
      expect((await as(token.mhRevenue).get(`/citizen-services/ownership-claims/${claimA}`)).status).toBe(404);
      expect((await as(token.kaPia).get(`/citizen-services/ownership-claims/${claimA}`)).status).toBe(403);
      const mhList = await as(token.mhRevenue).get('/citizen-services/ownership-claims');
      expect(JSON.stringify(mhList.body)).not.toContain(claimA);

      const detail = await as(token.kaDistrict).get(`/citizen-services/ownership-claims/${claimA}`);
      expect(detail.status).toBe(200);
      expect(detail.body).toMatchObject({ canDecide: false, canAssign: true });
      expect(detail.body.recordedOwners).toHaveLength(2);
      const decision = { decision: 'VERIFY', landownerId: owners[0].landownerId, remarks: 'Matches the RTC extract and ID proof.' };
      expect((await as(token.kaDistrict).post(`/citizen-services/ownership-claims/${claimA}/decision`, decision)).status).toBe(403);
      expect((await as(token.admin).post(`/citizen-services/ownership-claims/${claimA}/decision`, decision)).status).toBe(403);
    });

    it('refuses to match the claimant to someone who is not a current owner', async () => {
      const other = await prisma.landowner.findFirstOrThrow({ where: { NOT: { id: { in: owners.map((o) => o.landownerId) } } } });
      const res = await as(token.kaRevenue).post(`/citizen-services/ownership-claims/${claimA}/decision`, {
        decision: 'VERIFY',
        landownerId: other.id,
        remarks: 'Matches the RTC extract and ID proof.',
      });
      expect(res.status).toBe(400);
    });

    it('verifies the claim: links the citizen to the recorded owner and writes the ledger', async () => {
      const lakshmi = owners.find((o) => o.fullName === 'Lakshmi Gowda')!;
      const res = await as(token.kaRevenue).post(`/citizen-services/ownership-claims/${claimA}/decision`, {
        decision: 'VERIFY',
        landownerId: lakshmi.landownerId,
        remarks: 'Matches the RTC extract and ID proof.',
      });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('VERIFIED');
      const link = await prisma.citizenLandownerLink.findFirstOrThrow({ where: { landownerId: lakshmi.landownerId } });
      expect(link).toMatchObject({ status: 'ACTIVE', claimId: claimA });
      const entry = await prisma.ownershipLedger.findFirstOrThrow({ where: { entityId: link.id } });
      expect(entry.eventType).toBe('OWNERSHIP_LINKED');
      expect(JSON.stringify(entry.payload)).not.toMatch(/Lakshmi|4321/);

      // A second decision is refused.
      const again = await as(token.kaRevenue).post(`/citizen-services/ownership-claims/${claimA}/decision`, {
        decision: 'REJECT',
        remarks: 'Trying to decide twice on the same claim.',
      });
      expect(again.status).toBe(400);
    });

    it('shows the land in My Lands with the citizen’s share, co-owner names and the recorded boundary', async () => {
      const list = await as(citizenA).get('/citizen/lands');
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0]).toMatchObject({ parcelId, sharePercent: 60, shareAreaHectares: 1.2, ownerCount: 2, hasBoundary: true });
      const detail = await as(citizenA).get(`/citizen/lands/${parcelId}`);
      expect(detail.status).toBe(200);
      expect(detail.body.owners).toEqual(
        expect.arrayContaining([
          { fullName: 'Lakshmi Gowda', sharePercent: 60, isYou: true },
          { fullName: 'Suresh Gowda', sharePercent: 40, isYou: false },
        ]),
      );
      expect(detail.body.spatialGeometry.type).toBe('Polygon');
      expect(JSON.stringify(detail.body)).not.toMatch(/aadhaar|4321|landownerId/i);
      expect((await as(citizenB).get(`/citizen/lands/${parcelId}`)).status).toBe(404);
    });

    it('never links one recorded owner to two citizens', async () => {
      const res = await fileClaim(citizenB, { ulpin });
      expect(res.status).toBe(201);
      const lakshmi = owners.find((o) => o.fullName === 'Lakshmi Gowda')!;
      const dec = await as(token.kaRevenue).post(`/citizen-services/ownership-claims/${res.body.id}/decision`, {
        decision: 'VERIFY',
        landownerId: lakshmi.landownerId,
        remarks: 'Attempting to link the same owner twice.',
      });
      expect(dec.status).toBe(409);
      expect((await prisma.ownershipClaim.findUniqueOrThrow({ where: { id: res.body.id } })).status).toBe('PENDING');

      const withdraw = await as(citizenB).post(`/citizen/ownership-claims/${res.body.id}/withdraw`);
      expect(withdraw.status).toBe(200);
      expect((await as(citizenB).post(`/citizen/ownership-claims/${res.body.id}/withdraw`)).status).toBe(404);
    });
  });

  describe('encumbrances, corrections and the ledger', () => {
    it('records and releases an encumbrance, visible to the owner', async () => {
      const rec = await as(token.kaRevenue).post(`/citizen-services/land-register/${parcelId}/encumbrances`, {
        type: 'MORTGAGE',
        holder: 'Canara Bank, Anekal',
        referenceNumber: `MTG-${run}`,
      });
      expect(rec.status).toBe(201);
      expect((await as(token.kaDistrict).post(`/citizen-services/land-register/${parcelId}/encumbrances`, { type: 'LIEN', referenceNumber: 'X1' })).status).toBe(403);
      const mine = await as(citizenA).get(`/citizen/lands/${parcelId}`);
      expect(mine.body.encumbrances).toHaveLength(1);

      const enc = await prisma.parcelEncumbrance.findFirstOrThrow({ where: { parcelId, isActive: true } });
      const rel = await as(token.kaRevenue).post(`/citizen-services/land-register/encumbrances/${enc.id}/release`, {
        remarks: 'Loan closed; bank no-dues certificate seen.',
      });
      expect(rel.status).toBe(200);
      expect((await as(citizenA).get(`/citizen/lands/${parcelId}`)).body.encumbrances).toHaveLength(0);
    });

    it('corrects the area and recomputes the owners’ areas, keeping the record in the ledger', async () => {
      const res = await as(token.kaRevenue).patch(`/citizen-services/land-register/${parcelId}`, {
        areaHectares: 3,
        remarks: 'Re-survey order RS-12 corrected the extent.',
      });
      expect(res.status).toBe(200);
      expect(res.body.owners.map((o: { areaHectares: number }) => o.areaHectares).sort()).toEqual([1.2, 1.8]);
      expect(res.body.ledger.map((e: { eventType: string }) => e.eventType)).toEqual([
        'PARCEL_RECORDED',
        'OWNERSHIP_LINKED',
        'ENCUMBRANCE_RECORDED',
        'ENCUMBRANCE_RELEASED',
        'PARCEL_CORRECTED',
      ]);
    });

    it('verifies the whole ledger chain, and the database refuses to edit it', async () => {
      const res = await as(token.kaDistrict).get('/citizen-services/ledger/verify');
      expect(res.status).toBe(200);
      expect(res.body.valid).toBe(true);
      expect(res.body.entriesChecked).toBeGreaterThanOrEqual(5);
      expect((await as(token.kaRevenue).get('/citizen-services/ledger/verify')).status).toBe(403);
      await expect(prisma.$executeRawUnsafe(`UPDATE ownership_ledger SET "eventType" = 'X' WHERE sequence = 1`)).rejects.toThrow();
      await expect(prisma.$executeRawUnsafe(`DELETE FROM ownership_ledger WHERE sequence = 1`)).rejects.toThrow();
    });

    it('keeps citizens and officers on their own side', async () => {
      expect((await as(citizenA).get('/citizen-services/land-register')).status).toBe(403);
      expect((await as(citizenA).get('/citizen-services/ownership-claims')).status).toBe(403);
      expect((await as(token.kaRevenue).get('/citizen/lands')).status).toBe(403);
      expect((await as(undefined).get('/citizen/lands')).status).toBe(401);
    });
  });
});
