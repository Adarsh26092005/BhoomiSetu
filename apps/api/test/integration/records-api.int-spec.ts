/**
 * Read-only record registers (documents, compensation, possession, R&R, audit,
 * notifications) and the audit/notification side-effects of workflow decisions,
 * against a REAL PostgreSQL schema (nlams_test) seeded with the synthetic demo data.
 *
 * Run: npm run test:integration --prefix apps/api
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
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
const PASSWORD = 'DevAdmin@NLAMS2026!';
const CENTRAL = 'superadmin@nlams.gov.in';
const KA_LAO = 'ka.lao.officer@nlams.gov.in';
const KA_PIA = 'ka.pia.officer@nlams.gov.in';

async function bootApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('api/v1');
  // Same pipe options as src/main.ts.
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

describe('Read-only record registers + workflow audit/notifications (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const token: Record<string, string> = {};

  const get = (who: string, url: string) =>
    request(app.getHttpServer()).get(`/api/v1${url}`).set('Authorization', `Bearer ${token[who]}`);
  const post = (who: string, url: string, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1${url}`).set('Authorization', `Bearer ${token[who]}`).send(body);

  beforeAll(async () => {
    assertSafeTestTarget(process.env.DATABASE_URL!);
    prisma = new PrismaClient();
    runSeed();
    app = await bootApp();
    for (const [email, portal] of [[CENTRAL, 'ADMIN'], [KA_LAO, 'OFFICER'], [KA_PIA, 'AGENCY']]) {
      const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASSWORD, loginType: portal });
      expect(res.status).toBe(200);
      token[email] = res.body.accessToken;
    }
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('authentication', () => {
    it.each(['/documents', '/compensation', '/possession', '/rehabilitation', '/audit-logs', '/notifications'])(
      '%s requires a token',
      async (url) => {
        await request(app.getHttpServer()).get(`/api/v1${url}`).expect(401);
      },
    );
  });

  describe('documents', () => {
    it('central user sees documents; no storage location is ever returned', async () => {
      const res = await get(CENTRAL, '/documents?limit=100').expect(200);
      expect(res.body.total).toBeGreaterThan(0);
      const json = JSON.stringify(res.body);
      expect(json).not.toMatch(/storageKey|storageBucket|storageProvider/);
      expect(res.body.statusCounts).toBeDefined();
    });

    it('a Karnataka district officer sees only Karnataka documents and cannot open a Maharashtra one', async () => {
      const ka = await get(KA_LAO, '/documents?limit=100').expect(200);
      expect(ka.body.items.length).toBeGreaterThan(0);
      for (const d of ka.body.items) expect(d.project.code).toMatch(/^DEMO-KA-/);
      const mhDoc = await prisma.document.findFirstOrThrow({ where: { project: { code: { startsWith: 'DEMO-MH-' } } } });
      await get(KA_LAO, `/documents/${mhDoc.id}`).expect(404);
    });

    it('detail returns version history without storage keys', async () => {
      const doc = await prisma.document.findFirstOrThrow({ where: { project: { code: { startsWith: 'DEMO-KA-' } } } });
      const res = await get(KA_LAO, `/documents/${doc.id}`).expect(200);
      expect(Array.isArray(res.body.versions)).toBe(true);
      expect(JSON.stringify(res.body)).not.toMatch(/storageKey|storageBucket/);
    });

    it('a PIA never sees documents marked internal-only', async () => {
      const own = await prisma.document.findFirstOrThrow({
        where: { project: { implementingAgencyOrg: { users: { some: { email: KA_PIA } } } } },
      });
      await prisma.document.update({ where: { id: own.id }, data: { isInternalOnly: true } });
      try {
        const list = await get(KA_PIA, '/documents?limit=100').expect(200);
        expect(list.body.items.map((d: { id: string }) => d.id)).not.toContain(own.id);
        await get(KA_PIA, `/documents/${own.id}`).expect(404);
        // A government officer in scope still sees it.
        await get(CENTRAL, `/documents/${own.id}`).expect(200);
      } finally {
        await prisma.document.update({ where: { id: own.id }, data: { isInternalOnly: false } });
      }
    });

    it('rejects unknown filter values without a server error', async () => {
      const res = await get(CENTRAL, '/documents?status=NOT_A_STATUS').expect(200);
      expect(res.body.total).toBe(0);
      await get(CENTRAL, '/documents?limit=1000').expect(400);
      await get(CENTRAL, '/documents?storageKey=x').expect(400);
    });
  });

  describe('parcels project filter', () => {
    it('accepts non-UUID project ids (seeded slugs) and rejects malformed ids', async () => {
      const parcel = await prisma.parcel.findFirst({
        where: { projectId: { not: null } },
        select: { projectId: true },
      });
      if (parcel?.projectId) {
        const res = await get(CENTRAL, `/parcels?projectId=${encodeURIComponent(parcel.projectId)}&limit=100`).expect(200);
        expect(res.body.total).toBeGreaterThan(0);
        for (const r of res.body.items) expect(r.projectId).toBe(parcel.projectId);
      }
      await get(CENTRAL, '/parcels?projectId=bad%20id%27%3B').expect(400);
    });
  });

  describe('compensation / possession / R&R', () => {
    it.each([
      ['/compensation', 'compensationAssessment'],
      ['/possession', 'possessionRecord'],
    ] as const)('%s is scoped to the Karnataka officer and returns numbers, not strings', async (url, model) => {
      const res = await get(KA_LAO, `${url}?limit=100`).expect(200);
      for (const r of res.body.items) expect(r.project.code).toMatch(/^DEMO-KA-/);
      const mh = await (prisma[model] as unknown as { findFirst: (a: object) => Promise<{ id: string } | null> }).findFirst({
        where: { project: { code: { startsWith: 'DEMO-MH-' } } },
      });
      if (mh) await get(KA_LAO, `${url}/${mh.id}`).expect(404);
      const all = await get(CENTRAL, `${url}?limit=100`).expect(200);
      expect(all.body.total).toBeGreaterThanOrEqual(res.body.total);
      // National scope must see every record (regression: an empty relation filter inside OR matched nothing).
      const dbTotal = await (prisma[model] as unknown as { count: () => Promise<number> }).count();
      expect(all.body.total).toBe(dbTotal);
      if (all.body.items[0]) expect(typeof all.body.items[0].landAreaHectares).toBe('number');
    });

    it('compensation detail includes entitlements and payment history; totals are numeric', async () => {
      const list = await get(CENTRAL, '/compensation?limit=1').expect(200);
      expect(typeof list.body.totals.totalPayableAmountInr).toBe('number');
      const res = await get(CENTRAL, `/compensation/${list.body.items[0].id}`).expect(200);
      expect(Array.isArray(res.body.entitlements)).toBe(true);
      expect(Array.isArray(res.body.transactions)).toBe(true);
      expect(JSON.stringify(res.body)).not.toMatch(/contactPhone/);
    });

    it('R&R list is available to central users and scoped for others', async () => {
      const all = await get(CENTRAL, '/rehabilitation').expect(200);
      expect(all.body.total).toBeGreaterThanOrEqual(1);
      const ka = await get(KA_LAO, '/rehabilitation').expect(200);
      for (const r of ka.body.items) expect(r.project.code).toMatch(/^DEMO-KA-/);
    });
  });

  describe('audit trail', () => {
    it('central users get the national log; credential-like fields are redacted', async () => {
      const res = await get(CENTRAL, '/audit-logs?limit=100').expect(200);
      expect(res.body.scope).toBe('NATIONAL');
      const json = JSON.stringify(res.body);
      expect(json).not.toMatch(/ipAddress|userAgent/);
      expect(json).not.toMatch(/"emailHash":"[0-9a-f]{16,}/);
    });

    it('a district officer sees only own and own-organisation entries', async () => {
      const me = await prisma.user.findUniqueOrThrow({ where: { email: KA_LAO } });
      const res = await get(KA_LAO, '/audit-logs?limit=100').expect(200);
      expect(res.body.scope).toBe('OWN_AND_ORGANIZATION');
      for (const r of res.body.items) {
        expect(r.actor?.id === me.id || r.organizationId === me.organizationId).toBe(true);
      }
    });
  });

  describe('workflow decision → audit row + notifications', () => {
    it('placing a task on hold (by its assigned officer) writes an audit entry and notifies the PIA', async () => {
      const piaUser = await prisma.user.findUniqueOrThrow({ where: { email: KA_PIA } });
      const officer = await prisma.user.findUniqueOrThrow({ where: { email: KA_LAO } });
      const project = await prisma.project.findFirstOrThrow({ where: { implementingAgencyOrgId: piaUser.organizationId } });
      // A fresh PENDING task in the isolated test schema (demo tasks may already be closed).
      const task = await prisma.workflowTask.create({
        data: {
          projectId: project.id,
          currentStage: project.status,
          taskType: 'SCRUTINY',
          title: 'Integration test scrutiny',
          assignedRoleId: officer.role,
          assignedOfficerId: officer.id,
          assignedOrgId: officer.organizationId,
          dueAt: new Date(Date.now() + 7 * 86400000),
        },
      });
      const before = await get(KA_PIA, '/notifications').expect(200);

      // Administrators take no workflow decisions; only the assignee may.
      await post(CENTRAL, `/workflow/tasks/${task.id}/hold`, { remarks: 'x' }).expect(403);
      await post(KA_LAO, `/workflow/tasks/${task.id}/hold`, { remarks: 'Integration test: awaiting revenue extract' }).expect((r) =>
        expect([200, 201]).toContain(r.status),
      );

      const audit = await get(CENTRAL, `/audit-logs?entityType=WorkflowTask&entityId=${task.id}`).expect(200);
      expect(audit.body.items[0]).toMatchObject({ action: 'WORKFLOW_ON_HOLD', entityId: task.id });
      expect(audit.body.items[0].newState.status).toBe('ON_HOLD');

      expect(audit.body.items[0].actorId ?? audit.body.items[0].actor?.id).toBe(officer.id);

      const after = await get(KA_PIA, '/notifications').expect(200);
      expect(after.body.unreadCount).toBe(before.body.unreadCount + 1);
      const piaNote = after.body.items.find((n: { entityId: string }) => n.entityId === task.projectId);
      expect(piaNote).toBeDefined();
      // Officer remarks may be internal: never copied to the agency.
      expect(piaNote.message).not.toMatch(/awaiting revenue extract/);

      // Mark read: only the owner can, and the count drops.
      await post(KA_LAO, `/notifications/${piaNote.id}/read`).expect(404);
      const read = await post(KA_PIA, `/notifications/${piaNote.id}/read`).expect(200);
      expect(read.body.unreadCount).toBe(before.body.unreadCount);
    });
  });
});
