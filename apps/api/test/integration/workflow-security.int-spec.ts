/**
 * Phase A security: direct API calls (no UI) against a REAL PostgreSQL schema
 * (nlams_test). Every officer in the Karnataka set plus the national
 * administrator, the central officer, a Maharashtra PIA and a Viewer try the
 * actions that are and are not theirs.
 *
 * Covers audit defects D1–D4, D6, D8 (task level), D9, D10 (PIA), D11 and the
 * "create a project straight into a late stage" defect found in Phase A.
 *
 * Run: npm run test:integration --prefix apps/api
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'child_process';
import * as path from 'path';
import { PrismaClient, ProjectStatus, WorkflowTaskStatus } from '@prisma/client';
import request = require('supertest');
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { assertSafeTestTarget } from './test-database';

const API_ROOT = path.resolve(__dirname, '..', '..');
const PASSWORD = 'DevAdmin@NLAMS2026!';

const U = {
  admin: ['superadmin@nlams.gov.in', 'ADMIN'],
  central: ['central.officer@nlams.gov.in', 'OFFICER'],
  state: ['ka.state.officer@nlams.gov.in', 'OFFICER'],
  district: ['ka.district.officer@nlams.gov.in', 'OFFICER'],
  lao: ['ka.lao.officer@nlams.gov.in', 'OFFICER'],
  survey: ['ka.survey.officer@nlams.gov.in', 'OFFICER'],
  revenue: ['ka.revenue.officer@nlams.gov.in', 'OFFICER'],
  verifier: ['ka.verification.officer@nlams.gov.in', 'OFFICER'],
  finance: ['ka.finance.officer@nlams.gov.in', 'OFFICER'],
  randr: ['ka.randr.officer@nlams.gov.in', 'OFFICER'],
  pia: ['ka.pia.officer@nlams.gov.in', 'AGENCY'],
  mhPia: ['pia.officer@nlams.gov.in', 'AGENCY'],
  viewer: ['viewer.officer@nlams.gov.in', 'OFFICER'],
} as const;
type Who = keyof typeof U;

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

describe('Phase A — role-by-role workflow security (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const token: Partial<Record<Who, string>> = {};
  const userId: Partial<Record<Who, string>> = {};

  const api = (who: Who) => {
    const srv = app.getHttpServer();
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token[who]}`);
    return {
      get: (url: string) => auth(request(srv).get(`/api/v1${url}`)),
      post: (url: string, body: object = {}) => auth(request(srv).post(`/api/v1${url}`)).send(body),
      patch: (url: string, body: object = {}) => auth(request(srv).patch(`/api/v1${url}`)).send(body),
    };
  };
  const move = (who: Who, projectId: string, status: ProjectStatus, extra: object = {}) =>
    api(who).patch(`/projects/${projectId}/status`, { status, remarks: `phase-a test by ${who}`, ...extra });
  // Submission needs the agency's land selected on the map (an approximate demo plot).
  const selectLand = (projectId: string, district: string) =>
    api('pia')
      .post(`/projects/${projectId}/parcels`, {
        surveyNumber: 'Area 1', district, village: 'Test village', landType: 'AGRICULTURAL', areaHectares: 2,
        spatialGeometry: { type: 'Polygon', coordinates: [[[77.6, 12.9], [77.602, 12.9], [77.602, 12.902], [77.6, 12.902], [77.6, 12.9]]] },
      })
      .expect(201);
  const openTasks = (projectId: string) =>
    prisma.workflowTask.findMany({
      where: { projectId, status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.IN_REVIEW, WorkflowTaskStatus.ON_HOLD] } },
      orderBy: { createdAt: 'asc' },
    });
  const statusOf = async (projectId: string) => (await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).status;

  let projectId: string;
  const code = `PHA-${Date.now().toString(36).toUpperCase()}`;

  beforeAll(async () => {
    assertSafeTestTarget(process.env.DATABASE_URL!);
    prisma = new PrismaClient();
    runSeed();
    app = await bootApp();
    for (const who of Object.keys(U) as Who[]) {
      const [email, loginType] = U[who];
      const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASSWORD, loginType });
      expect({ who, status: res.status }).toEqual({ who, status: 200 });
      token[who] = res.body.accessToken;
      userId[who] = (await prisma.user.findUniqueOrThrow({ where: { email } })).id;
    }
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('project creation', () => {
    it('no one can create a project directly in a late stage', async () => {
      for (const status of [ProjectStatus.COMPLETED, ProjectStatus.AWARD_DECLARED, ProjectStatus.DISTRICT_APPROVAL]) {
        await api('pia')
          .post('/projects', { code: `${code}-X${status.length}`, title: 'Late-stage attempt', state: 'Karnataka', districts: ['Bengaluru Urban'], status })
          .expect(400);
      }
    });

    it('a PIA creates a draft for its own agency', async () => {
      const res = await api('pia')
        .post('/projects', { code, title: 'Phase A security test corridor', state: 'Karnataka', districts: ['Bengaluru Urban'] })
        .expect(201);
      projectId = res.body.id;
      expect(res.body.status).toBe(ProjectStatus.DRAFT);
      await selectLand(projectId, 'Bengaluru Urban');
    });
  });

  describe('submission and routing (D4)', () => {
    it('a project whose jurisdiction has no scrutiny officer is submitted, but its task waits unassigned and nobody can act on it', async () => {
      // No Land Acquisition Officer serves Mysuru or a Karnataka state-level office.
      // (Phase B: the task is queued for an administrator instead of a 409.)
      const draft = await api('pia')
        .post('/projects', { code: `${code}-MYS`, title: 'Unroutable test', state: 'Karnataka', districts: ['Mysuru'] })
        .expect(201);
      await selectLand(draft.body.id, 'Mysuru');
      await move('pia', draft.body.id, ProjectStatus.SUBMITTED).expect(200);
      const tasks = await openTasks(draft.body.id);
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({ assignedOfficerId: null, assignedOrgId: null, assignedRoleId: 'LAND_ACQUISITION_OFFICER' });
      await move('lao', draft.body.id, ProjectStatus.UNDER_SCRUTINY).expect(403);
      expect(await statusOf(draft.body.id)).toBe(ProjectStatus.SUBMITTED);
    });

    it('submission routes the scrutiny task to the Bengaluru LAO, records the maker and notifies the officer', async () => {
      await move('pia', projectId, ProjectStatus.SUBMITTED).expect(200);
      const [task] = await openTasks(projectId);
      expect(task).toMatchObject({ taskType: 'SCRUTINY', assignedOfficerId: userId.lao, assignedRoleId: 'LAND_ACQUISITION_OFFICER' });
      expect((task.metadata as { makerId?: string }).makerId).toBe(userId.pia);
      const note = await prisma.notification.findFirst({ where: { recipientId: userId.lao, entityId: task.id } });
      expect(note?.type).toBe('WORKFLOW_ASSIGNED');
    });
  });

  describe('administrators take no operational decisions (D1, D2)', () => {
    it('Super Admin cannot change the lifecycle stage', async () => {
      await move('admin', projectId, ProjectStatus.UNDER_SCRUTINY).expect(403);
      await move('admin', projectId, ProjectStatus.REJECTED, { rejectionReason: 'x' }).expect(403);
      await move('admin', projectId, ProjectStatus.ON_HOLD, { holdReason: 'x' }).expect(403);
    });

    it('Super Admin cannot complete, reject or hold a task', async () => {
      const [task] = await openTasks(projectId);
      await api('admin').post(`/workflow/tasks/${task.id}/complete`, { remarks: 'x' }).expect(403);
      await api('admin').post(`/workflow/tasks/${task.id}/reject`, { remarks: 'x' }).expect(403);
      await api('admin').post(`/workflow/tasks/${task.id}/hold`, { remarks: 'x' }).expect(403);
    });
  });

  describe("no officer can act on another officer's task (D2, D3)", () => {
    it.each(['central', 'state', 'district', 'survey', 'verifier', 'finance', 'randr'] as Who[])(
      '%s cannot complete or reject the LAO scrutiny task, nor move the project',
      async (who) => {
        const [task] = await openTasks(projectId);
        await api(who).post(`/workflow/tasks/${task.id}/complete`, { remarks: 'x' }).expect(403);
        await api(who).post(`/workflow/tasks/${task.id}/reject`, { remarks: 'x' }).expect(403);
        await move(who, projectId, ProjectStatus.UNDER_SCRUTINY).expect(403);
        expect(await statusOf(projectId)).toBe(ProjectStatus.SUBMITTED);
      },
    );

    it('the PIA cannot decide government tasks or advance its own project', async () => {
      const [task] = await openTasks(projectId);
      await api('pia').post(`/workflow/tasks/${task.id}/complete`, { remarks: 'x' }).expect(403);
      await move('pia', projectId, ProjectStatus.UNDER_SCRUTINY).expect(403);
    });

    it('a PIA from another state cannot even see the project or its task', async () => {
      const [task] = await openTasks(projectId);
      await api('mhPia').get(`/projects/${projectId}`).expect(403);
      await api('mhPia').get(`/workflow/tasks/${task.id}`).expect(403);
    });

    it('a Viewer cannot change anything', async () => {
      await move('viewer', projectId, ProjectStatus.UNDER_SCRUTINY).expect((r) => expect([403, 404]).toContain(r.status));
    });

    it('forged identity fields in the request body are rejected, never trusted', async () => {
      const [task] = await openTasks(projectId);
      await api('district')
        .post(`/workflow/tasks/${task.id}/complete`, { remarks: 'x', assignedOfficerId: userId.district, role: 'LAND_ACQUISITION_OFFICER' })
        .expect(400);
      await api('district').patch(`/projects/${projectId}/status`, { status: 'UNDER_SCRUTINY', actorId: userId.lao }).expect(400);
    });
  });

  describe('reassignment (admin only, same role, same jurisdiction)', () => {
    it('an officer cannot reassign tasks', async () => {
      const [task] = await openTasks(projectId);
      await api('lao').patch(`/workflow/tasks/${task.id}/reassign`, { newOfficerId: userId.district, remarks: 'x' }).expect(403);
      await api('district').patch(`/workflow/tasks/${task.id}/reassign`, { newOfficerId: userId.district, remarks: 'x' }).expect(403);
    });

    it('the administrator cannot hand a task to a different role, needs a reason, and cannot move it out of the jurisdiction', async () => {
      const [task] = await openTasks(projectId);
      await api('admin').patch(`/workflow/tasks/${task.id}/reassign`, { newOfficerId: userId.district, remarks: 'x' }).expect(403);
      await api('admin').patch(`/workflow/tasks/${task.id}/reassign`, { newOfficerId: userId.district }).expect(400);
      const mhLao = await prisma.user.findUniqueOrThrow({ where: { email: 'lao.officer@nlams.gov.in' } });
      await api('admin').patch(`/workflow/tasks/${task.id}/reassign`, { newOfficerId: mhLao.id, remarks: 'x' }).expect(403);
      // The task did not move.
      expect((await prisma.workflowTask.findUniqueOrThrow({ where: { id: task.id } })).assignedOfficerId).toBe(userId.lao);
    });
  });

  describe('the assigned officer moves the stage; the next tasks go to the right officers', () => {
    it('LAO accepts scrutiny → three specialist tasks routed in Bengaluru; scrutiny task closed', async () => {
      const [scrutiny] = await openTasks(projectId);
      await move('lao', projectId, ProjectStatus.UNDER_SCRUTINY).expect(200);
      expect((await prisma.workflowTask.findUniqueOrThrow({ where: { id: scrutiny.id } })).status).toBe('COMPLETED');
      const tasks = await openTasks(projectId);
      expect(tasks.map((t) => [t.taskType, t.assignedOfficerId]).sort()).toEqual(
        [
          ['DOCUMENT_VERIFICATION', userId.verifier],
          ['REVENUE_VERIFICATION', userId.revenue],
          ['SURVEY_VERIFICATION', userId.survey],
        ].sort(),
      );
      for (const t of tasks) expect((t.metadata as { makerId?: string }).makerId).toBe(userId.lao);
    });

    it('the LAO no longer controls the stage; the survey officer cannot jump it to document verification', async () => {
      await move('lao', projectId, ProjectStatus.DOCUMENT_VERIFICATION).expect(403);
      await move('survey', projectId, ProjectStatus.DOCUMENT_VERIFICATION).expect(403);
      await move('verifier', projectId, ProjectStatus.CENTRAL_APPROVAL).expect(403);
    });

    it('the verification officer moves it to document verification; the district review goes to the District Officer', async () => {
      await move('verifier', projectId, ProjectStatus.DOCUMENT_VERIFICATION).expect(200);
      const review = (await openTasks(projectId)).find((t) => t.taskType === 'DISTRICT_APPROVAL');
      expect(review?.assignedOfficerId).toBe(userId.district);
    });

    it('a completed task cannot be decided again (409)', async () => {
      const done = await prisma.workflowTask.findFirstOrThrow({ where: { projectId, taskType: 'SCRUTINY' } });
      await api('lao').post(`/workflow/tasks/${done.id}/complete`, { remarks: 'again' }).expect(409);
    });
  });

  describe('approval levels cannot be skipped or taken over (D6)', () => {
    it('only the District Officer can bring the project into and out of district approval', async () => {
      await move('state', projectId, ProjectStatus.DISTRICT_APPROVAL).expect(403);
      await move('district', projectId, ProjectStatus.DISTRICT_APPROVAL).expect(200);
      for (const who of ['state', 'central', 'lao', 'admin'] as Who[]) {
        await move(who, projectId, ProjectStatus.STATE_APPROVAL).expect(403);
        await move(who, projectId, ProjectStatus.REJECTED, { rejectionReason: 'x' }).expect(403);
      }
      await move('district', projectId, ProjectStatus.STATE_APPROVAL).expect(200);
    });

    it('at state approval only the State Officer decides', async () => {
      for (const who of ['district', 'central', 'admin'] as Who[]) {
        await move(who, projectId, ProjectStatus.CENTRAL_APPROVAL).expect(403);
      }
      await move('state', projectId, ProjectStatus.CENTRAL_APPROVAL).expect(200);
      for (const who of ['state', 'district', 'admin'] as Who[]) {
        await move(who, projectId, ProjectStatus.NOTIFICATION_ISSUED).expect(403);
      }
      expect(await statusOf(projectId)).toBe(ProjectStatus.CENTRAL_APPROVAL);
    });
  });

  describe('landowner personal information (D10)', () => {
    it('a PIA sees ownership shares but no names; the LAO sees names', async () => {
      const pia = await prisma.user.findUniqueOrThrow({ where: { id: userId.pia } });
      const parcel = await prisma.parcel.findFirst({
        where: { project: { implementingAgencyOrgId: pia.organizationId }, parcelLandowners: { some: {} } },
        include: { parcelLandowners: { include: { landowner: true } } },
      });
      expect(parcel).toBeTruthy();
      const realName = parcel!.parcelLandowners[0].landowner.fullName;

      const asPia = await api('pia').get(`/parcels/${parcel!.id}`).expect(200);
      expect(JSON.stringify(asPia.body)).not.toContain(realName);
      expect(asPia.body.landowners[0]).toMatchObject({ identityRestricted: true, fatherOrSpouseName: null });
      expect(asPia.body.landowners[0].ownershipPercentage).toBeGreaterThan(0);

      const asLao = await api('lao').get(`/parcels/${parcel!.id}`).expect(200);
      expect(JSON.stringify(asLao.body)).toContain(realName);
    });
  });

  describe('database-level protections', () => {
    it('audit history cannot be edited or deleted (D11)', async () => {
      const row = await prisma.auditLog.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
      await expect(prisma.auditLog.update({ where: { id: row.id }, data: { action: 'TAMPERED' } })).rejects.toThrow(/append-only/);
      await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
      expect((await prisma.auditLog.findUniqueOrThrow({ where: { id: row.id } })).action).toBe(row.action);
    });

    it('a payment transaction saved without a status is PENDING, never DISBURSED (D9)', async () => {
      const assessment = await prisma.compensationAssessment.findFirstOrThrow();
      const tx = await prisma.compensationPaymentTransaction.create({
        data: {
          assessmentId: assessment.id,
          transactionReference: `PHASE-A-${Date.now()}`,
          amountInr: 1,
          recordedById: userId.finance!,
          remarks: 'Phase A default-status check (test schema only)',
        },
      });
      expect(tx.paymentStatus).toBe('PENDING');
    });
  });
});
