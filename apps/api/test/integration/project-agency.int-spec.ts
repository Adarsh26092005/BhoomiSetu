/**
 * Government-officer "Implementing Agency (PIA)" selector, end-to-end against a
 * REAL PostgreSQL schema (nlams_test).
 *
 * The New Project form loads its PIA list from
 *   GET /organizations?type=PROJECT_IMPLEMENTING_AGENCY&status=ACTIVE&limit=100
 * (jurisdiction-scoped) and posts the chosen id to POST /projects.
 * This proves:
 *   - a district officer can find an authorised, active PIA in their district;
 *   - the list hides PIAs outside the jurisdiction and PIAs that are not active;
 *   - the backend rejects a missing, unknown, non-PIA, pending or suspended agency;
 *   - a PIA user can never register a project under another organisation.
 *
 * Run: npm run test:integration --prefix apps/api
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'child_process';
import * as path from 'path';
import * as bcrypt from 'bcrypt';
import { AccountType, OrganizationStatus, OrganizationType, PrismaClient, UserRole } from '@prisma/client';
import request = require('supertest');
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { assertSafeTestTarget } from './test-database';

const API_ROOT = path.resolve(__dirname, '..', '..');
const SEED_PASSWORD = 'DevAdmin@NLAMS2026!';
const KA_LAO = 'ka.lao.officer@nlams.gov.in'; // seeded, ORG-DIST-BLR (Karnataka / Bengaluru)
const OWN_DISTRICT_ORG_ID = 'a1000000-0000-4000-a000-000000000011'; // ORG-DIST-BLR
const PIA_USER_EMAIL = 'it.pia.director@agency.test';
const PIA_USER_PASSWORD = 'PiaDirector@Test2026!';

async function bootApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('api/v1');
  // Same pipe options as src/main.ts (query strings like limit=100 become numbers).
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true } }));
  app.useGlobalFilters(new AllExceptionsFilter(), new HttpExceptionFilter());
  await app.init();
  return app;
}

function runSeed(): void {
  const tsNode = path.join(API_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'ts-node.cmd' : 'ts-node');
  execFileSync(tsNode, ['prisma/seed.ts'], {
    cwd: API_ROOT,
    env: { ...process.env },
    shell: process.platform === 'win32',
    stdio: 'ignore',
  });
}

describe('Officer PIA selector vs jurisdiction-scoped organisation API (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let officerToken: string;
  const orgs: Record<'blrActive' | 'mumActive' | 'blrPending' | 'blrSuspended', string> = {} as any;

  const newOrg = (code: string, data: { status: OrganizationStatus; isActive: boolean; state: string; district: string }) =>
    prisma.organization
      .upsert({
        where: { code },
        update: {},
        create: { code, name: `Integration ${code}`, type: OrganizationType.PROJECT_IMPLEMENTING_AGENCY, ...data },
      })
      .then((o) => o.id);

  const projectBody = (extra: Record<string, unknown> = {}) => ({
    code: `IT-PIA-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'Integration Ring Road Package',
    category: 'HIGHWAY',
    state: 'Karnataka',
    districts: ['Bengaluru Urban'],
    ...extra,
  });

  const createProject = (token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/v1/projects').set('Authorization', `Bearer ${token}`).send(body);

  const login = async (email: string, password: string, loginType: string) =>
    (await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password, loginType }).expect(200))
      .body.accessToken as string;

  beforeAll(async () => {
    assertSafeTestTarget(process.env.DATABASE_URL!);
    prisma = new PrismaClient();
    runSeed(); // create-only + idempotent: safe if another file already seeded
    orgs.blrActive = await newOrg('IT-PIA-BLR-ACTIVE', { status: 'ACTIVE', isActive: true, state: 'Karnataka', district: 'Bengaluru Urban' });
    orgs.mumActive = await newOrg('IT-PIA-MUM-ACTIVE', { status: 'ACTIVE', isActive: true, state: 'Maharashtra', district: 'Mumbai' });
    orgs.blrPending = await newOrg('IT-PIA-BLR-PENDING', { status: 'PENDING_APPROVAL', isActive: false, state: 'Karnataka', district: 'Bengaluru Urban' });
    // Divergent flags (possible through the admin create API): status must win.
    orgs.blrSuspended = await newOrg('IT-PIA-BLR-SUSPENDED', { status: 'SUSPENDED', isActive: true, state: 'Karnataka', district: 'Bengaluru Urban' });
    await prisma.user.upsert({
      where: { email: PIA_USER_EMAIL },
      update: {},
      create: {
        email: PIA_USER_EMAIL,
        passwordHash: await bcrypt.hash(PIA_USER_PASSWORD, 10),
        fullName: 'Integration PIA Director',
        designation: 'Project Director',
        role: UserRole.PROJECT_IMPLEMENTING_AGENCY,
        accountType: AccountType.PIA_USER,
        organizationId: orgs.blrActive,
        isActive: true,
      },
    });
    app = await bootApp();
    officerToken = await login(KA_LAO, SEED_PASSWORD, 'OFFICER');
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('selector list (exact query the New Project form sends)', () => {
    let items: Array<{ id: string; type: string; status: string; state: string; district: string }>;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/organizations')
        .query({ type: 'PROJECT_IMPLEMENTING_AGENCY', status: 'ACTIVE', limit: 100 })
        .set('Authorization', `Bearer ${officerToken}`)
        .expect(200);
      items = res.body.items; // NewProjectModal reads res.items
      expect(Array.isArray(items)).toBe(true);
    });

    it('lets a district officer find the authorised active PIA in their district', () => {
      expect(items.map((o) => o.id)).toContain(orgs.blrActive);
    });

    it('returns only ACTIVE Project Implementing Agencies', () => {
      expect(items.length).toBeGreaterThan(0);
      for (const o of items) {
        expect(o.type).toBe('PROJECT_IMPLEMENTING_AGENCY');
        expect(o.status).toBe('ACTIVE');
      }
      expect(items.map((o) => o.id)).not.toEqual(expect.arrayContaining([orgs.blrPending]));
      expect(items.map((o) => o.id)).not.toEqual(expect.arrayContaining([orgs.blrSuspended]));
    });

    it('hides PIAs outside the officer jurisdiction', () => {
      expect(items.map((o) => o.id)).not.toContain(orgs.mumActive);
      for (const o of items) expect(o.state?.toLowerCase()).toBe('karnataka');
    });
  });

  describe('POST /projects backend validation', () => {
    it('accepts the selected authorised PIA and stores it as implementing agency', async () => {
      const res = await createProject(officerToken, projectBody({ implementingAgencyOrgId: orgs.blrActive })).expect(201);
      const stored = await prisma.project.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(stored.implementingAgencyOrgId).toBe(orgs.blrActive);
    });

    it('rejects a proposal with no implementing agency (no silent own-office default)', async () => {
      const res = await createProject(officerToken, projectBody()).expect(400);
      expect(JSON.stringify(res.body)).toMatch(/Select the Project Implementing Agency/);
    });

    it("rejects the officer's own government office as implementing agency", async () => {
      const res = await createProject(officerToken, projectBody({ implementingAgencyOrgId: OWN_DISTRICT_ORG_ID })).expect(400);
      expect(JSON.stringify(res.body)).toMatch(/cannot be a project's implementing agency/);
    });

    it('rejects an unknown organisation id', async () => {
      await createProject(officerToken, projectBody({ implementingAgencyOrgId: '00000000-0000-4000-a000-00000000dead' })).expect(400);
    });

    it('rejects a malformed organisation id without a server error', async () => {
      await createProject(officerToken, projectBody({ implementingAgencyOrgId: "x' OR '1'='1" })).expect(400);
      await createProject(officerToken, projectBody({ implementingAgencyOrgId: 12345 })).expect(400);
    });

    it('rejects a PIA that is still pending approval', async () => {
      const res = await createProject(officerToken, projectBody({ implementingAgencyOrgId: orgs.blrPending })).expect(400);
      expect(JSON.stringify(res.body)).toMatch(/is not active/);
    });

    it('rejects a suspended PIA even if its legacy isActive flag is still true', async () => {
      const res = await createProject(officerToken, projectBody({ implementingAgencyOrgId: orgs.blrSuspended })).expect(400);
      expect(JSON.stringify(res.body)).toMatch(/is not active/);
    });

    it('creates no project for any rejected request', async () => {
      const bad = [orgs.blrPending, orgs.blrSuspended, OWN_DISTRICT_ORG_ID];
      expect(await prisma.project.count({ where: { implementingAgencyOrgId: { in: bad } } })).toBe(0);
    });
  });

  describe('PIA users', () => {
    it('always register projects under their own organisation, whatever id they send', async () => {
      const piaToken = await login(PIA_USER_EMAIL, PIA_USER_PASSWORD, 'AGENCY');
      const res = await createProject(piaToken, projectBody({ implementingAgencyOrgId: orgs.mumActive }));
      expect(res.status).toBe(201);
      const stored = await prisma.project.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(stored.implementingAgencyOrgId).toBe(orgs.blrActive);
    });
  });
});
