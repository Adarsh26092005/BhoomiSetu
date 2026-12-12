/**
 * Citizen module P1 against a REAL PostgreSQL schema (nlams_test): citizen self-registration with an
 * identity-proof upload, jurisdiction routing to the Revenue Officer, the officer verification queue,
 * the citizen login portal, and the deny-by-default boundary between citizens and the government system.
 *
 * Files go to a throw-away local storage folder (CITIZEN_STORAGE_DRIVER=local).
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AccountType, CitizenProfileStatus, PrismaClient, UserRole } from '@prisma/client';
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

const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n% citizen identity proof (test)\n'), Buffer.alloc(256, 0x20)]);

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

describe('Citizen registration, verification and access boundary (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let storageDir: string;
  const token: Partial<Record<Officer, string>> = {};
  const run = Date.now().toString(36);
  const email = (tag: string) => `citizen.${tag}.${run}@example.in`;

  const as = (bearer: string | undefined) => {
    const srv = app.getHttpServer();
    const auth = (r: request.Test) => (bearer ? r.set('Authorization', `Bearer ${bearer}`) : r);
    return {
      get: (url: string) => auth(request(srv).get(`/api/v1${url}`)),
      post: (url: string, body: object = {}) => auth(request(srv).post(`/api/v1${url}`)).send(body),
    };
  };

  const fields = (overrides: Record<string, string> = {}) => ({
    fullName: 'Test Citizen',
    email: email('default'),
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
    ...overrides,
  });

  const register = (data: Record<string, string>, file: { buffer: Buffer; name: string } | null = { buffer: PDF, name: 'pan.pdf' }) => {
    let r = request(app.getHttpServer()).post('/api/v1/citizen/register');
    for (const [k, v] of Object.entries(data)) r = r.field(k, v);
    if (file) r = r.attach('idProof', file.buffer, file.name);
    return r;
  };

  const login = (mail: string, loginType: string, password = CITIZEN_PASSWORD) =>
    request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: mail, password, loginType });

  const profileOf = (mail: string) =>
    prisma.citizenProfile.findFirstOrThrow({ where: { user: { email: mail } }, include: { user: true } });

  beforeAll(async () => {
    assertSafeTestTarget(process.env.DATABASE_URL!);
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nlams-citizen-docs-'));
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
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  describe('registration', () => {
    it('creates an inactive citizen, a PENDING profile routed to the district Revenue Officer, and a stored ID proof', async () => {
      const mail = email('ka1');
      const res = await register(fields({ email: mail, fullName: 'Kavya Reddy' }));
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: 'PENDING', routed: true });
      expect(JSON.stringify(res.body)).not.toMatch(/identity\/|storageKey/);

      const profile = await profileOf(mail);
      const kaRevenue = await prisma.user.findUniqueOrThrow({ where: { email: OFFICERS.kaRevenue[0] } });
      expect(profile.user).toMatchObject({ isActive: false, role: UserRole.CITIZEN, accountType: AccountType.CITIZEN });
      expect(profile).toMatchObject({
        status: CitizenProfileStatus.PENDING,
        state: 'Karnataka',
        district: 'Bengaluru Urban',
        assignedOfficerId: kaRevenue.id,
        idProofNumberMasked: 'XXXXXX234F',
      });
      // The full identity number is not stored anywhere on the profile.
      expect(JSON.stringify(profile)).not.toContain('ABCDE1234F');

      const docs = await prisma.citizenDocument.findMany({ where: { contextId: profile.id } });
      expect(docs).toHaveLength(1);
      expect(docs[0]).toMatchObject({ context: 'IDENTITY', mimeType: 'application/pdf', isConfidential: true });
      expect(fs.readFileSync(path.join(storageDir, ...docs[0].storageKey.split('/')))).toEqual(PDF);

      const notice = await prisma.notification.findFirst({ where: { recipientId: kaRevenue.id, entityId: profile.id } });
      expect(notice?.type).toBe('CITIZEN_VERIFICATION');
      expect(await prisma.auditLog.count({ where: { entityId: profile.id, action: 'CITIZEN_REGISTERED' } })).toBe(1);
    });

    it('rejects invalid input and leaves no account behind', async () => {
      const cases: Array<[Record<string, string>, { buffer: Buffer; name: string } | null, number]> = [
        [fields({ email: email('bad1'), state: 'Karnatka' }), { buffer: PDF, name: 'a.pdf' }, 400],
        [fields({ email: email('bad2'), district: 'Pune' }), { buffer: PDF, name: 'a.pdf' }, 400],
        [fields({ email: email('bad3') }), null, 400],
        [fields({ email: email('bad4') }), { buffer: Buffer.from('<html>not a pdf</html>'), name: 'a.pdf' }, 400],
        [fields({ email: email('bad5'), idProofNumber: '12345' }), { buffer: PDF, name: 'a.pdf' }, 400],
        [fields({ email: email('bad6'), idProofType: 'AADHAAR', idProofNumber: '1234567890' }), { buffer: PDF, name: 'a.pdf' }, 400],
        [fields({ email: email('bad7'), declaration: 'false' }), { buffer: PDF, name: 'a.pdf' }, 400],
        [fields({ email: email('bad8'), password: 'short' }), { buffer: PDF, name: 'a.pdf' }, 400],
        [{ ...fields({ email: email('bad9') }), role: 'SUPER_ADMIN' }, { buffer: PDF, name: 'a.pdf' }, 400],
      ];
      for (const [data, file, status] of cases) {
        const res = await register(data, file);
        expect({ email: data.email, status: res.status }).toEqual({ email: data.email, status });
        expect(await prisma.user.count({ where: { email: data.email } })).toBe(0);
      }
    });

    it('refuses a second registration with the same email', async () => {
      const res = await register(fields({ email: email('ka1') }));
      expect(res.status).toBe(409);
    });

    it('keeps only the last four Aadhaar digits', async () => {
      const mail = email('aadhaar');
      const res = await register(fields({ email: mail, idProofType: 'AADHAAR', idProofNumber: '2345 6789 0123' }));
      expect(res.status).toBe(201);
      const profile = await profileOf(mail);
      expect(profile).toMatchObject({ aadhaarLast4: '0123', idProofNumberMasked: 'XXXXXXXX0123' });
    });

    it('queues a registration with no Revenue Officer in its district or state, unassigned', async () => {
      const mail = email('pune');
      const res = await register(fields({ email: mail, state: 'Maharashtra', district: 'Pune', pincode: '411001' }));
      expect(res.status).toBe(201);
      expect(res.body.routed).toBe(false);
      expect((await profileOf(mail)).assignedOfficerId).toBeNull();
    });
  });

  describe('sign-in before verification', () => {
    it('tells an unverified citizen their registration is awaiting verification', async () => {
      const res = await login(email('ka1'), 'CITIZEN');
      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/awaiting verification/);
    });
  });

  describe('officer verification queue', () => {
    let kaProfileId: string;
    let puneProfileId: string;
    beforeAll(async () => {
      kaProfileId = (await profileOf(email('ka1'))).id;
      puneProfileId = (await profileOf(email('pune'))).id;
    });

    it('shows a registration only to officers whose jurisdiction covers the residence', async () => {
      const ka = await as(token.kaRevenue).get('/citizen-services/registrations?assigned=me');
      expect(ka.status).toBe(200);
      expect(ka.body.items.map((i: { id: string }) => i.id)).toContain(kaProfileId);
      expect(ka.body.items.find((i: { id: string }) => i.id === kaProfileId).canDecide).toBe(true);

      const mh = await as(token.mhRevenue).get('/citizen-services/registrations');
      expect(mh.status).toBe(200);
      expect(mh.body.items.map((i: { id: string }) => i.id)).not.toContain(kaProfileId);
      expect((await as(token.mhRevenue).get(`/citizen-services/registrations/${kaProfileId}`)).status).toBe(404);
      expect((await as(token.kaRevenue).get(`/citizen-services/registrations/${puneProfileId}`)).status).toBe(404);

      expect((await as(token.kaPia).get('/citizen-services/registrations')).status).toBe(403);
    });

    it('streams the identity document to an in-jurisdiction officer without exposing its storage path', async () => {
      const detail = await as(token.kaRevenue).get(`/citizen-services/registrations/${kaProfileId}`);
      expect(detail.status).toBe(200);
      expect(JSON.stringify(detail.body)).not.toMatch(/storageKey|identity\//);
      const docId = detail.body.documents[0].id;

      const file = await as(token.kaRevenue)
        .get(`/citizen-services/registrations/${kaProfileId}/documents/${docId}/content`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      expect(file.status).toBe(200);
      expect(file.headers['cache-control']).toBe('private, no-store');
      expect(file.headers['x-content-type-options']).toBe('nosniff');
      expect(Buffer.compare(file.body as Buffer, PDF)).toBe(0);

      expect(
        (await as(token.mhRevenue).get(`/citizen-services/registrations/${kaProfileId}/documents/${docId}/content`)).status,
      ).toBe(404);
    });

    it('routes only to a Revenue Officer whose office covers the residence; routing roles never decide', async () => {
      const mhRevenue = await prisma.user.findUniqueOrThrow({ where: { email: OFFICERS.mhRevenue[0] } });
      const kaRevenue = await prisma.user.findUniqueOrThrow({ where: { email: OFFICERS.kaRevenue[0] } });
      // Pune is not covered by the Thane office, nor by a Karnataka one.
      expect((await as(token.admin).post(`/citizen-services/registrations/${puneProfileId}/assign`, { officerId: mhRevenue.id })).status).toBe(403);
      expect((await as(token.admin).post(`/citizen-services/registrations/${puneProfileId}/assign`, { officerId: kaRevenue.id })).status).toBe(403);
      // Routing choices are only officers whose office covers the residence (none for Pune here).
      const choices = await as(token.admin).get(`/citizen-services/registrations/${puneProfileId}/eligible-officers`);
      expect(choices.status).toBe(200);
      expect(choices.body).toEqual([]);
      const kaChoices = await as(token.kaDistrict).get(`/citizen-services/registrations/${kaProfileId}/eligible-officers`);
      expect(kaChoices.status).toBe(200);
      expect(kaChoices.body.map((o: { id: string }) => o.id)).toEqual([kaRevenue.id]);
      expect((await as(token.kaRevenue).get(`/citizen-services/registrations/${kaProfileId}/eligible-officers`)).status).toBe(403);
      // A Revenue Officer cannot route.
      expect((await as(token.kaRevenue).post(`/citizen-services/registrations/${kaProfileId}/assign`, { officerId: kaRevenue.id })).status).toBe(403);

      const decision = { decision: 'VERIFY', remarks: 'Identity proof checked against the original.' };
      expect((await as(token.admin).post(`/citizen-services/registrations/${kaProfileId}/decision`, decision)).status).toBe(403);
      expect((await as(token.kaDistrict).post(`/citizen-services/registrations/${kaProfileId}/decision`, decision)).status).toBe(403);
      expect((await as(token.mhRevenue).post(`/citizen-services/registrations/${kaProfileId}/decision`, decision)).status).toBe(404);
      expect(
        (await as(token.kaRevenue).post(`/citizen-services/registrations/${kaProfileId}/decision`, { decision: 'VERIFY', remarks: 'ok' })).status,
      ).toBe(400);
    });

    it('lets the assigned Revenue Officer verify, once', async () => {
      const decision = { decision: 'VERIFY', remarks: 'Identity proof checked against the original.' };
      const res = await as(token.kaRevenue).post(`/citizen-services/registrations/${kaProfileId}/decision`, decision);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('VERIFIED');

      const profile = await profileOf(email('ka1'));
      expect(profile.user.isActive).toBe(true);
      expect(profile.decisionRemarks).toBe(decision.remarks);
      expect(await prisma.auditLog.count({ where: { entityId: kaProfileId, action: 'CITIZEN_VERIFIED' } })).toBe(1);

      const again = await as(token.kaRevenue).post(`/citizen-services/registrations/${kaProfileId}/decision`, decision);
      expect(again.status).toBe(400);
    });

    it('a rejected citizen is told so at sign-in', async () => {
      const mail = email('ka2');
      expect((await register(fields({ email: mail, fullName: 'Rejected Applicant' }))).status).toBe(201);
      const id = (await profileOf(mail)).id;
      const res = await as(token.kaRevenue).post(`/citizen-services/registrations/${id}/decision`, {
        decision: 'REJECT',
        remarks: 'The uploaded document is not legible.',
      });
      expect(res.status).toBe(200);
      const signIn = await login(mail, 'CITIZEN');
      expect(signIn.status).toBe(401);
      expect(signIn.body.message).toMatch(/not verified/);
    });
  });

  describe('citizen portal and access boundary', () => {
    let citizenToken: string;
    let citizenId: string;

    beforeAll(async () => {
      const res = await login(email('ka1'), 'CITIZEN');
      expect(res.status).toBe(200);
      citizenToken = res.body.accessToken;
      citizenId = res.body.user.id;
    });

    it('a citizen signs in only through the Citizen portal, and only citizens may use it', async () => {
      expect((await login(email('ka1'), 'OFFICER')).status).toBe(401);
      expect((await login(email('ka1'), 'AGENCY')).status).toBe(401);
      expect((await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: email('ka1'), password: CITIZEN_PASSWORD })).status).toBe(401);
      expect((await login(OFFICERS.kaRevenue[0], 'CITIZEN', PASSWORD)).status).toBe(401);
    });

    it('reaches its own profile, notifications and session routes', async () => {
      const profile = await as(citizenToken).get('/citizen/profile');
      expect(profile.status).toBe(200);
      expect(profile.body).toMatchObject({ status: 'VERIFIED', district: 'Bengaluru Urban' });
      expect(JSON.stringify(profile.body)).not.toMatch(/storageKey|identity\//);

      expect((await as(citizenToken).get('/auth/me')).status).toBe(200);
      const notes = await as(citizenToken).get('/notifications');
      expect(notes.status).toBe(200);
      expect(notes.body.items.some((n: { type: string }) => n.type === 'CITIZEN_VERIFICATION')).toBe(true);
    });

    it('is refused by every government endpoint', async () => {
      for (const url of [
        '/projects',
        '/parcels',
        '/parcels/summary',
        '/users',
        '/organizations',
        '/workflow/tasks',
        '/documents',
        '/compensation',
        '/audit-logs',
        '/approval-requests',
        '/jurisdiction/my-scope',
        '/citizen-services/registrations',
      ]) {
        const res = await as(citizenToken).get(url);
        expect({ url, status: res.status }).toEqual({ url, status: 403 });
      }
    });

    it('citizen accounts are invisible to government user management', async () => {
      const list = await as(token.admin).get('/users?limit=100&search=citizen.');
      expect(list.status).toBe(200);
      expect(list.body.items.map((u: { id: string }) => u.id)).not.toContain(citizenId);
      expect((await as(token.admin).get(`/users/${citizenId}`)).status).toBe(404);
    });
  });
});
