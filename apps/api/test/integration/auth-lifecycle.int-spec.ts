/**
 * Login reliability: end-to-end against a REAL PostgreSQL schema (nlams_test).
 * Covers docs/audit/AUTH_LOGIN_ROOT_CAUSE.md RC1–RC6 with the legacy
 * (email + password + NLAMS JWT) identity provider.
 *
 * Run: npm run test:integration --prefix apps/api
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'child_process';
import * as path from 'path';
import { PrismaClient } from '@prisma/client';
import request = require('supertest');
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { assertSafeTestTarget } from './test-database';

const API_ROOT = path.resolve(__dirname, '..', '..');
const SEED_PASSWORD = 'DevAdmin@NLAMS2026!';
const KA_ADMIN = { email: 'ka.superadmin@nlams.gov.in', password: 'NLAMS@KA2026#Admin' };
const MH_ADMIN = { email: 'mh.superadmin@nlams.gov.in', password: 'NLAMS@MH2026#Admin' };
const CENTRAL_ADMIN = { email: 'superadmin@nlams.gov.in', password: SEED_PASSWORD };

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
  execFileSync(tsNode, ['prisma/seed.ts'], {
    cwd: API_ROOT,
    env: { ...process.env },
    shell: process.platform === 'win32',
    stdio: 'ignore',
  });
}

describe('Login reliability (real database integration)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let http: ReturnType<typeof request>;

  const login = (email: string, password: string, loginType?: string) =>
    request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password, loginType });

  const tokenFor = async (creds: { email: string; password: string }, loginType = 'ADMIN') => {
    const res = await login(creds.email, creds.password, loginType).expect(200);
    return res.body.accessToken as string;
  };

  const registerOfficer = (email: string, overrides: Record<string, unknown> = {}) =>
    request(app.getHttpServer())
      .post('/api/v1/organizations/officer/register')
      .send({
        fullName: 'Integration Test Officer',
        email,
        phone: '+91-9000011111',
        employeeId: `EMP-${Date.now()}`,
        designation: 'Special Land Acquisition Officer',
        departmentName: 'District Collectorate Bengaluru Urban - Land Acquisition Division',
        organizationType: 'DISTRICT_AUTHORITY',
        state: 'Karnataka',
        district: 'Bengaluru',
        officeAddress: 'Integration Test Office',
        requestedRole: 'LAND_ACQUISITION_OFFICER',
        password: 'Officer@Test2026!',
        ...overrides,
      });

  const approvalIdFor = async (email: string) =>
    (
      await prisma.approvalRequest.findFirstOrThrow({
        where: { requesterUser: { email } },
        orderBy: { submittedAt: 'desc' },
      })
    ).id;

  beforeAll(async () => {
    assertSafeTestTarget(process.env.DATABASE_URL!);
    prisma = new PrismaClient();
    runSeed();
    app = await bootApp();
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  // ---------------------------------------------------------------- RC3: seed
  describe('seed safety (RC3)', () => {
    it('re-running the seed never changes existing credentials or account state', async () => {
      const officer = await prisma.user.findUniqueOrThrow({ where: { email: 'lao.officer@nlams.gov.in' } });
      // Simulate an administrator's later decisions on seeded accounts.
      await prisma.user.update({ where: { id: officer.id }, data: { isActive: false, passwordHash: 'changed-by-admin' } });
      const before = await prisma.user.findMany({ orderBy: { email: 'asc' } });

      runSeed();

      const after = await prisma.user.findMany({ orderBy: { email: 'asc' } });
      expect(after.length).toBe(before.length); // no duplicates
      for (const u of before) {
        const a = after.find((x) => x.id === u.id)!;
        expect({ hash: a.passwordHash, active: a.isActive, role: a.role, org: a.organizationId, type: a.accountType })
          .toEqual({ hash: u.passwordHash, active: u.isActive, role: u.role, org: u.organizationId, type: u.accountType });
      }
      const restored = await prisma.user.findUniqueOrThrow({ where: { id: officer.id } });
      expect(restored.passwordHash).toBe('changed-by-admin');
      expect(restored.isActive).toBe(false);
    });

    it('seeded PIA users are PIA_USER accounts and can use the Agency portal', async () => {
      const pias = await prisma.user.findMany({ where: { role: 'PROJECT_IMPLEMENTING_AGENCY' } });
      expect(pias.length).toBeGreaterThan(0);
      pias.forEach((u) => expect(u.accountType).toBe('PIA_USER'));
      await login('pia.officer@nlams.gov.in', SEED_PASSWORD, 'AGENCY').expect(200);
      await login('pia.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(401);
    });
  });

  // ------------------------------------------------- portals & bad credentials
  describe('portal separation and credential checks', () => {
    it('Super Admin logs in only through the Admin portal', async () => {
      await login(CENTRAL_ADMIN.email, CENTRAL_ADMIN.password, 'ADMIN').expect(200);
      await login(CENTRAL_ADMIN.email, CENTRAL_ADMIN.password, 'OFFICER').expect(401);
      await login(CENTRAL_ADMIN.email, CENTRAL_ADMIN.password, 'AGENCY').expect(401);
    });

    it('officer cannot use the Admin portal', async () => {
      await login('district.officer@nlams.gov.in', SEED_PASSWORD, 'ADMIN').expect(401);
    });

    it('unknown account and wrong password give the same generic error', async () => {
      const a = await login('nobody@nlams.gov.in', 'Whatever@123', 'OFFICER').expect(401);
      const b = await login('district.officer@nlams.gov.in', 'Wrong@Pass123', 'OFFICER').expect(401);
      expect(a.body.message).toBe('Invalid credentials');
      expect(b.body.message).toBe('Invalid credentials');
    });

    it('failed and successful logins are audited without secrets', async () => {
      const failed = await prisma.auditLog.findMany({ where: { action: 'LOGIN_FAILED' } });
      expect(failed.length).toBeGreaterThan(0);
      expect(JSON.stringify(failed)).not.toContain('Wrong@Pass123');
      expect(await prisma.auditLog.count({ where: { action: 'LOGIN_SUCCESS' } })).toBeGreaterThan(0);
    });

    it('email is matched case-insensitively and trimmed', async () => {
      await login('  District.Officer@NLAMS.gov.in ', SEED_PASSWORD, 'OFFICER').expect(200);
    });
  });

  // ------------------------------------- RC4/RC5: officer onboarding lifecycle
  describe('government officer registration → approval → repeated login', () => {
    const email = 'int.officer.one@karnataka.gov.in';
    let userId: string;

    it('registration creates one pending account; duplicates (any case) are refused', async () => {
      const res = await registerOfficer(email).expect(201);
      userId = res.body.user.id;
      expect(res.body.user.isActive).toBe(false);
      await registerOfficer(email).expect(409);
      await registerOfficer(email.toUpperCase()).expect(409);
      expect(await prisma.user.count({ where: { email } })).toBe(1);
    });

    it('pending officer is told the request is pending and cannot reach protected APIs', async () => {
      const res = await login(email, 'Officer@Test2026!', 'OFFICER').expect(401);
      expect(res.body.message).toMatch(/pending administrative approval/);
      await http.get('/api/v1/jurisdiction/my-scope').expect(401);
    });

    it('approval activates login; the same account then works repeatedly', async () => {
      const token = await tokenFor(KA_ADMIN);
      await request(app.getHttpServer())
        .post(`/api/v1/approval-requests/${await approvalIdFor(email)}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .send({ remarks: 'Verified employee ID' })
        .expect((r) => expect([200, 201]).toContain(r.status));

      for (let i = 0; i < 3; i++) {
        const res = await login(email, 'Officer@Test2026!', 'OFFICER').expect(200);
        expect(res.body.user.id).toBe(userId);
      }
    });

    it('the same officer still logs in after a backend restart', async () => {
      await app.close();
      app = await bootApp();
      http = request(app.getHttpServer());
      const res = await login(email, 'Officer@Test2026!', 'OFFICER').expect(200);
      expect(res.body.user.id).toBe(userId);
    });

    it('/jurisdiction/my-scope works with the officer token', async () => {
      const res = await login(email, 'Officer@Test2026!', 'OFFICER').expect(200);
      const scope = await request(app.getHttpServer())
        .get('/api/v1/jurisdiction/my-scope')
        .set('Authorization', `Bearer ${res.body.accessToken}`)
        .expect(200);
      expect(scope.body.state).toBe('Karnataka');
    });
  });

  describe('ON_HOLD requests are no longer a dead end (RC4)', () => {
    const email = 'int.officer.hold@karnataka.gov.in';

    it('hold then approve lets the applicant log in', async () => {
      await registerOfficer(email).expect(201);
      const id = await approvalIdFor(email);
      const token = await tokenFor(KA_ADMIN);
      const auth = { Authorization: `Bearer ${token}` };
      await request(app.getHttpServer()).post(`/api/v1/approval-requests/${id}/hold`).set(auth).send({ remarks: 'Need ID copy' })
        .expect((r) => expect([200, 201]).toContain(r.status));
      const pending = await login(email, 'Officer@Test2026!', 'OFFICER').expect(401);
      expect(pending.body.message).toMatch(/pending/);
      await request(app.getHttpServer()).post(`/api/v1/approval-requests/${id}/approve`).set(auth).send({})
        .expect((r) => expect([200, 201]).toContain(r.status));
      await login(email, 'Officer@Test2026!', 'OFFICER').expect(200);
    });
  });

  describe('rejected applicants', () => {
    it('are told their request was rejected', async () => {
      const email = 'int.officer.rejected@karnataka.gov.in';
      await registerOfficer(email).expect(201);
      const token = await tokenFor(KA_ADMIN);
      await request(app.getHttpServer())
        .post(`/api/v1/approval-requests/${await approvalIdFor(email)}/reject`)
        .set('Authorization', `Bearer ${token}`)
        .send({ rejectionReason: 'Employee ID not found' })
        .expect((r) => expect([200, 201]).toContain(r.status));
      const res = await login(email, 'Officer@Test2026!', 'OFFICER').expect(401);
      expect(res.body.message).toMatch(/rejected/);
    });
  });

  // ------------------------------------------------------ PIA onboarding (RC4)
  describe('PIA onboarding', () => {
    const email = 'int.pia.admin@infra-test.in';

    it('pending PIA cannot log in; approval activates only the applicant; Agency portal only', async () => {
      const reg = await request(app.getHttpServer())
        .post('/api/v1/organizations/pia/register')
        .send({
          organizationName: 'Integration Test Infra Ltd',
          state: 'Karnataka',
          district: 'Bengaluru',
          adminEmail: email,
          adminPassword: 'Pia@Test2026!',
          adminFullName: 'PIA Test Admin',
          adminDesignation: 'Director',
        })
        .expect(201);
      const orgId = reg.body.organization.id;

      await login(email, 'Pia@Test2026!', 'AGENCY').expect(401);

      // A second, deliberately deactivated user in the same organisation.
      const bystander = await prisma.user.create({
        data: {
          email: 'int.pia.deactivated@infra-test.in', passwordHash: 'x', fullName: 'Deactivated',
          role: 'PROJECT_IMPLEMENTING_AGENCY', accountType: 'PIA_USER', designation: 'Staff',
          organizationId: orgId, isActive: false,
        },
      });

      const token = await tokenFor(KA_ADMIN);
      await request(app.getHttpServer())
        .post(`/api/v1/approval-requests/${await approvalIdFor(email)}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .send({})
        .expect((r) => expect([200, 201]).toContain(r.status));

      await login(email, 'Pia@Test2026!', 'AGENCY').expect(200);
      await login(email, 'Pia@Test2026!', 'OFFICER').expect(401);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: bystander.id } })).isActive).toBe(false);
    });
  });

  // ----------------------------------------- RC4/RC5: suspension & re-activation
  describe('organisation suspension and re-activation', () => {
    it('suspension blocks login and live tokens; re-activation restores the same accounts', async () => {
      const officerToken = (await login('ka.survey.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(200)).body.accessToken;
      const org = await prisma.organization.findUniqueOrThrow({ where: { code: 'ORG-DIST-BLR' } });
      const admin = await tokenFor(CENTRAL_ADMIN);
      const auth = { Authorization: `Bearer ${admin}` };

      await request(app.getHttpServer()).post(`/api/v1/organizations/${org.id}/suspend`).set(auth).send({ suspensionReason: 'Audit' })
        .expect((r) => expect([200, 201]).toContain(r.status));

      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${officerToken}`).expect(401);
      const blocked = await login('ka.survey.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(401);
      expect(blocked.body.message).toMatch(/suspended/);

      await request(app.getHttpServer()).post(`/api/v1/organizations/${org.id}/activate`).set(auth).send({})
        .expect((r) => expect([200, 201]).toContain(r.status));
      await login('ka.survey.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(200);
    });

    it('a deactivated user is rejected at login and on existing tokens', async () => {
      const res = await login('ka.revenue.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(200);
      await prisma.user.update({ where: { email: 'ka.revenue.officer@nlams.gov.in' }, data: { isActive: false } });
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`).expect(401);
      await login('ka.revenue.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(401);
      await prisma.user.update({ where: { email: 'ka.revenue.officer@nlams.gov.in' }, data: { isActive: true } });
    });
  });

  // ------------------------------------------------- tokens & sessions (RC1/RC6)
  describe('tokens and sessions', () => {
    it('invalid and expired access tokens are rejected', async () => {
      await http.get('/api/v1/auth/me').set('Authorization', 'Bearer not-a-jwt').expect(401);
      const officer = await prisma.user.findUniqueOrThrow({ where: { email: 'district.officer@nlams.gov.in' } });
      const expired = app.get(JwtService).sign(
        { sub: officer.id, userId: officer.id, role: officer.role, tokenType: 'access' },
        { expiresIn: -60 },
      );
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${expired}`).expect(401);
    });

    it('refresh rotates the session; replaying an old refresh token revokes all sessions', async () => {
      const first = await login('district.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(200);
      const rotated = await http.post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(200);
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${rotated.body.accessToken}`).expect(200);
      await request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401);
      await request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken: rotated.body.refreshToken }).expect(401);
      // A fresh login still works after the reuse lock-out.
      await login('district.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(200);
    });

    it('logout revokes the refresh session; re-login works', async () => {
      const res = await login('district.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(200);
      await request(app.getHttpServer()).post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${res.body.accessToken}`)
        .send({ refreshToken: res.body.refreshToken })
        .expect(200);
      await request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken: res.body.refreshToken }).expect(401);
      await login('district.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(200);
    });

    it('a role change takes effect server-side on the existing token', async () => {
      const res = await login('ka.district.officer@nlams.gov.in', SEED_PASSWORD, 'OFFICER').expect(200);
      const auth = { Authorization: `Bearer ${res.body.accessToken}` };
      await request(app.getHttpServer()).get('/api/v1/approval-requests').set(auth).expect(200);
      await prisma.user.update({ where: { email: 'ka.district.officer@nlams.gov.in' }, data: { role: 'VIEWER' } });
      await request(app.getHttpServer()).get('/api/v1/approval-requests').set(auth).expect(403);
      await prisma.user.update({ where: { email: 'ka.district.officer@nlams.gov.in' }, data: { role: 'DISTRICT_OFFICER' } });
    });
  });

  // -------------------------------------------------------------- jurisdiction
  describe('jurisdiction isolation', () => {
    it('my-scope reflects each area admin', async () => {
      const ka = await request(app.getHttpServer()).get('/api/v1/jurisdiction/my-scope')
        .set('Authorization', `Bearer ${await tokenFor(KA_ADMIN)}`).expect(200);
      const mh = await request(app.getHttpServer()).get('/api/v1/jurisdiction/my-scope')
        .set('Authorization', `Bearer ${await tokenFor(MH_ADMIN)}`).expect(200);
      expect(ka.body.state).toBe('Karnataka');
      expect(mh.body.state).toBe('Maharashtra');
    });

    it('a Maharashtra admin cannot view or approve a Karnataka request', async () => {
      const email = 'int.officer.cross@karnataka.gov.in';
      await registerOfficer(email).expect(201);
      const id = await approvalIdFor(email);
      const mh = { Authorization: `Bearer ${await tokenFor(MH_ADMIN)}` };
      await request(app.getHttpServer()).get(`/api/v1/approval-requests/${id}`).set(mh).expect(403);
      await request(app.getHttpServer()).post(`/api/v1/approval-requests/${id}/approve`).set(mh).send({}).expect(403);
      const list = await request(app.getHttpServer()).get('/api/v1/approval-requests').set(mh).expect(200);
      expect(list.body.items.map((r: { id: string }) => r.id)).not.toContain(id);
    });
  });
});
