/**
 * Phase B: submission and acceptance tracking, return-for-correction, the
 * unassigned-task queue and the project timeline. Direct API calls (no UI)
 * against a REAL PostgreSQL schema (nlams_test), for every role, including
 * the attempts that must be refused.
 *
 * Nothing here decides Q-14 (who besides an administrator may reassign) or
 * Q-16 (government officers creating projects): those paths are untouched.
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
// State-area administrators have their own seeded test passwords (see auth-lifecycle.int-spec.ts).
const PASSWORD_FOR: Record<string, string> = {
  'ka.superadmin@nlams.gov.in': 'NLAMS@KA2026#Admin',
  'mh.superadmin@nlams.gov.in': 'NLAMS@MH2026#Admin',
};

const U = {
  admin: ['superadmin@nlams.gov.in', 'ADMIN'],
  kaAdmin: ['ka.superadmin@nlams.gov.in', 'ADMIN'],
  mhAdmin: ['mh.superadmin@nlams.gov.in', 'ADMIN'],
  central: ['central.officer@nlams.gov.in', 'OFFICER'],
  state: ['ka.state.officer@nlams.gov.in', 'OFFICER'],
  district: ['ka.district.officer@nlams.gov.in', 'OFFICER'],
  lao: ['ka.lao.officer@nlams.gov.in', 'OFFICER'],
  // A Maharashtra officer (not the Maharashtra LAO: auth-lifecycle.int-spec
  // deliberately deactivates that account, so it cannot be logged in here).
  mhOfficer: ['survey.officer@nlams.gov.in', 'OFFICER'],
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

const OPEN = [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.IN_REVIEW, WorkflowTaskStatus.ON_HOLD];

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

describe('Phase B — submissions, return for correction, task queue, timeline (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const token: Partial<Record<Who, string>> = {};
  const userId: Partial<Record<Who, string>> = {};
  let mhLaoId: string; // Maharashtra LAO: an assignment target only, never logged in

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
    api(who).patch(`/projects/${projectId}/status`, { status, remarks: `phase-b test by ${who}`, ...extra });
  // `null` sends no remarks at all (a default parameter would replace undefined).
  const giveBack = (who: Who, projectId: string, remarks: string | null = 'Attach the revised alignment map and correct the area.') =>
    api(who).post(`/projects/${projectId}/return-for-correction`, remarks === null ? {} : { remarks });
  const openTasks = (projectId: string) =>
    prisma.workflowTask.findMany({ where: { projectId, status: { in: OPEN } }, orderBy: { createdAt: 'asc' } });
  const statusOf = async (projectId: string) => (await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).status;
  const submissions = (projectId: string) =>
    prisma.projectSubmission.findMany({ where: { projectId }, orderBy: { version: 'asc' } });
  // Submission needs the agency's land selected on the map (an approximate demo plot).
  const selectLand = (projectId: string, district: string) =>
    api('pia')
      .post(`/projects/${projectId}/parcels`, {
        surveyNumber: 'Area 1', district, village: 'Test village', landType: 'AGRICULTURAL', areaHectares: 2,
        spatialGeometry: { type: 'Polygon', coordinates: [[[77.6, 12.9], [77.602, 12.9], [77.602, 12.902], [77.6, 12.902], [77.6, 12.9]]] },
      })
      .expect(201);
  const newDraft = async (suffix: string, districts = ['Bengaluru Urban']) => {
    const res = await api('pia')
      .post('/projects', { code: `${code}-${suffix}`, title: `Phase B ${suffix} corridor`, state: 'Karnataka', districts, totalAreaHectares: 12.5 })
      .expect(201);
    await selectLand(res.body.id, districts[0]);
    return res.body.id as string;
  };

  const code = `PHB-${Date.now().toString(36).toUpperCase()}`;
  const RETURN_REASON = 'Attach the revised alignment map and correct the area.';

  beforeAll(async () => {
    assertSafeTestTarget(process.env.DATABASE_URL!);
    prisma = new PrismaClient();
    runSeed();
    app = await bootApp();
    for (const who of Object.keys(U) as Who[]) {
      const [email, loginType] = U[who];
      const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASSWORD_FOR[email] ?? PASSWORD, loginType });
      expect({ who, status: res.status }).toEqual({ who, status: 200 });
      token[who] = res.body.accessToken;
      userId[who] = (await prisma.user.findUniqueOrThrow({ where: { email } })).id;
    }
    mhLaoId = (await prisma.user.findUniqueOrThrow({ where: { email: 'lao.officer@nlams.gov.in' } })).id;
  });

  afterAll(async () => {
    // The queue scenario deactivates the Bengaluru LAO briefly (test schema only).
    if (prisma && userId.lao) await prisma.user.update({ where: { id: userId.lao }, data: { isActive: true } });
    await app?.close();
    await prisma?.$disconnect();
  });

  // ---------------------------------------------------------------------------
  describe('submission and acceptance tracking', () => {
    let projectId: string;

    it('a draft has no submission record', async () => {
      projectId = await newDraft('SUB');
      expect(await submissions(projectId)).toHaveLength(0);
      const res = await api('pia').get(`/projects/${projectId}`).expect(200);
      expect(res.body.latestSubmission).toBeNull();
    });

    it('submitting records version 1: who submitted it, when, and the proposal exactly as submitted', async () => {
      await move('pia', projectId, ProjectStatus.SUBMITTED).expect(200);
      const [v1, ...rest] = await submissions(projectId);
      expect(rest).toHaveLength(0);
      expect(v1).toMatchObject({ version: 1, outcome: 'PENDING', submittedById: userId.pia, decidedById: null });
      expect(v1.snapshot).toMatchObject({ title: `Phase B SUB corridor`, state: 'Karnataka', districts: ['Bengaluru Urban'], totalAreaHectares: '12.5' });

      const detail = await api('lao').get(`/projects/${projectId}`).expect(200);
      expect(detail.body.latestSubmission).toMatchObject({ version: 1, outcome: 'PENDING', submittedBy: { id: userId.pia } });
    });

    it('the implementing agency cannot change a proposal after submitting it', async () => {
      await api('pia').patch(`/projects/${projectId}`, { title: 'Changed after submission' }).expect(403);
      await api('pia').patch(`/projects/${projectId}`, { totalAreaHectares: 99 }).expect(403);
      expect((await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).title).toBe('Phase B SUB corridor');
    });

    it("nobody can move a submitted project to another jurisdiction under its open tasks", async () => {
      await api('district').patch(`/projects/${projectId}`, { districts: ['Mysuru'] }).expect(400);
      await api('state').patch(`/projects/${projectId}`, { state: 'Maharashtra' }).expect(400);
      expect((await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).districts).toEqual(['Bengaluru Urban']);
    });

    it('the submission history is visible to the agency and officers in jurisdiction, not to another agency', async () => {
      const own = await api('pia').get(`/projects/${projectId}/submissions`).expect(200);
      expect(own.body).toHaveLength(1);
      await api('lao').get(`/projects/${projectId}/submissions`).expect(200);
      await api('mhPia').get(`/projects/${projectId}/submissions`).expect(403);
      await api('mhOfficer').get(`/projects/${projectId}/submissions`).expect(403);
    });

    it('accepting for scrutiny records who accepted it and when', async () => {
      await move('lao', projectId, ProjectStatus.UNDER_SCRUTINY).expect(200);
      const [v1] = await submissions(projectId);
      expect(v1).toMatchObject({ outcome: 'ACCEPTED', decidedById: userId.lao });
      expect(v1.decidedAt).toBeInstanceOf(Date);
    });

    it('an accepted proposal can no longer be returned, and the agency cannot pull it back to draft', async () => {
      await giveBack('lao', projectId).expect(409);
      const res = await move('pia', projectId, ProjectStatus.DRAFT);
      expect([400, 403]).toContain(res.status);
      expect(await statusOf(projectId)).toBe(ProjectStatus.UNDER_SCRUTINY);
    });
  });

  // ---------------------------------------------------------------------------
  describe('return for correction', () => {
    let projectId: string;

    beforeAll(async () => {
      projectId = await newDraft('RET');
      await move('pia', projectId, ProjectStatus.SUBMITTED).expect(200);
    });

    it.each(['admin', 'kaAdmin', 'central', 'state', 'district', 'survey', 'revenue', 'verifier', 'finance', 'randr', 'viewer', 'pia', 'mhPia', 'mhOfficer'] as Who[])(
      '%s cannot return the proposal (only the officer holding the scrutiny task can)',
      async (who) => {
        await giveBack(who, projectId).expect(403);
        expect(await statusOf(projectId)).toBe(ProjectStatus.SUBMITTED);
        expect((await submissions(projectId))[0].outcome).toBe('PENDING');
      },
    );

    it('a return needs a reason', async () => {
      await giveBack('lao', projectId, null).expect(400);
      await giveBack('lao', projectId, '   ').expect(400);
      expect(await statusOf(projectId)).toBe(ProjectStatus.SUBMITTED);
    });

    it('officers cannot send a project to draft through a plain status change', async () => {
      const res = await move('lao', projectId, ProjectStatus.DRAFT);
      expect([400, 403]).toContain(res.status);
      expect(await statusOf(projectId)).toBe(ProjectStatus.SUBMITTED);
    });

    it('the scrutiny officer returns it: draft again, version 1 RETURNED with the reason, task closed, agency told why', async () => {
      const [scrutiny] = await openTasks(projectId);
      await giveBack('lao', projectId, RETURN_REASON).expect(200);

      expect(await statusOf(projectId)).toBe(ProjectStatus.DRAFT);
      const [v1] = await submissions(projectId);
      expect(v1).toMatchObject({ outcome: 'RETURNED', decidedById: userId.lao, decisionRemarks: RETURN_REASON });

      const task = await prisma.workflowTask.findUniqueOrThrow({ where: { id: scrutiny.id }, include: { history: true } });
      expect(task.status).toBe('COMPLETED');
      expect(task.history.map((h) => h.action)).toContain('RETURNED_FOR_CORRECTION');
      expect(await openTasks(projectId)).toHaveLength(0);

      const note = await prisma.notification.findFirst({ where: { recipientId: userId.pia, entityId: projectId, title: { startsWith: 'Returned for correction' } } });
      expect(note?.message).toContain(RETURN_REASON);

      const audit = await prisma.auditLog.findFirst({ where: { entityId: projectId, action: 'PROJECT_RETURNED_FOR_CORRECTION' } });
      expect(audit?.actorId).toBe(userId.lao);
    });

    it('it cannot be returned twice, and the closed task cannot be decided again', async () => {
      await giveBack('lao', projectId).expect(409);
      const done = await prisma.workflowTask.findFirstOrThrow({ where: { projectId, taskType: 'SCRUTINY' } });
      await api('lao').post(`/workflow/tasks/${done.id}/complete`, { remarks: 'again' }).expect(409);
    });

    it('the agency corrects the draft and submits version 2; version 1 is kept unchanged', async () => {
      await api('pia').patch(`/projects/${projectId}`, { title: 'Phase B RET corridor (corrected)', totalAreaHectares: 11.75 }).expect(200);
      await move('pia', projectId, ProjectStatus.SUBMITTED).expect(200);

      const [v1, v2] = await submissions(projectId);
      expect(v1).toMatchObject({ version: 1, outcome: 'RETURNED', decisionRemarks: RETURN_REASON });
      expect((v1.snapshot as { title: string }).title).toBe('Phase B RET corridor');
      expect(v2).toMatchObject({ version: 2, outcome: 'PENDING', submittedById: userId.pia });
      expect(v2.snapshot).toMatchObject({ title: 'Phase B RET corridor (corrected)', totalAreaHectares: '11.75' });

      const [task] = await openTasks(projectId);
      expect(task).toMatchObject({ taskType: 'SCRUTINY', assignedOfficerId: userId.lao });
      expect((task.metadata as { makerId?: string }).makerId).toBe(userId.pia);
    });

    it('two simultaneous decisions on the same submission: exactly one wins', async () => {
      const [a, b] = await Promise.all([
        move('lao', projectId, ProjectStatus.UNDER_SCRUTINY),
        move('lao', projectId, ProjectStatus.UNDER_SCRUTINY),
      ]);
      const codes = [a.status, b.status].sort();
      expect(codes.filter((c) => c === 200)).toHaveLength(1);
      expect([400, 403, 409]).toContain(codes.find((c) => c !== 200));
      const subs = await submissions(projectId);
      expect(subs.filter((s) => s.outcome === 'ACCEPTED')).toHaveLength(1);
      // One set of specialist tasks, not two.
      expect((await openTasks(projectId)).filter((t) => t.currentStage === 'UNDER_SCRUTINY')).toHaveLength(3);
    });
  });

  // ---------------------------------------------------------------------------
  describe('rejection and the agency taking its own proposal back to draft', () => {
    it('a rejected submission is recorded as REJECTED and its open tasks are closed', async () => {
      const projectId = await newDraft('REJ');
      await move('pia', projectId, ProjectStatus.SUBMITTED).expect(200);
      await move('lao', projectId, ProjectStatus.REJECTED, { rejectionReason: 'Duplicate of an existing proposal' }).expect(200);
      const [v1] = await submissions(projectId);
      expect(v1).toMatchObject({ outcome: 'REJECTED', decidedById: userId.lao, decisionRemarks: 'Duplicate of an existing proposal' });
      expect(await openTasks(projectId)).toHaveLength(0);

      // Only the agency may re-draft its rejected proposal (policy Q-22 flags
      // whether this should be allowed at all); officers may not.
      await move('district', projectId, ProjectStatus.DRAFT).expect(403);
      await move('lao', projectId, ProjectStatus.DRAFT).expect(403);
      await move('mhPia', projectId, ProjectStatus.DRAFT).expect(403);
      await move('pia', projectId, ProjectStatus.DRAFT).expect(200);
      await move('pia', projectId, ProjectStatus.SUBMITTED).expect(200);
      expect((await submissions(projectId)).map((s) => [s.version, s.outcome])).toEqual([
        [1, 'REJECTED'],
        [2, 'PENDING'],
      ]);
    });

    it('a draft paused by its agency comes back to draft; a held submission cannot be pulled back', async () => {
      const draftId = await newDraft('HLD');
      await move('pia', draftId, ProjectStatus.ON_HOLD, { holdReason: 'Awaiting board approval' }).expect(200);
      await move('pia', draftId, ProjectStatus.DRAFT).expect(200);

      const submittedId = await newDraft('HLS');
      await move('pia', submittedId, ProjectStatus.SUBMITTED).expect(200);
      await move('lao', submittedId, ProjectStatus.ON_HOLD, { holdReason: 'Court stay' }).expect(200);
      await move('pia', submittedId, ProjectStatus.DRAFT).expect(409);
      expect((await submissions(submittedId))[0].outcome).toBe('PENDING');
    });
  });

  // ---------------------------------------------------------------------------
  describe('unassigned-task queue', () => {
    let mysuruId: string;
    let queuedId: string;

    it('when nobody in the jurisdiction holds the role, the task is queued and the responsible administrators are told', async () => {
      mysuruId = await newDraft('MYS', ['Mysuru']);
      await move('pia', mysuruId, ProjectStatus.SUBMITTED).expect(200);
      const [task] = await openTasks(mysuruId);
      queuedId = task.id;
      expect(task).toMatchObject({ assignedOfficerId: null, assignedOrgId: null, assignedRoleId: 'LAND_ACQUISITION_OFFICER', status: 'PENDING' });
      const history = await prisma.workflowHistory.findMany({ where: { taskId: task.id } });
      expect(history.map((h) => h.action)).toEqual(['QUEUED']);

      const notified = async (who: Who) => !!(await prisma.notification.findFirst({ where: { recipientId: userId[who], entityId: task.id } }));
      expect(await notified('admin')).toBe(true);
      expect(await notified('kaAdmin')).toBe(true);
      expect(await notified('mhAdmin')).toBe(false);
    });

    it('nobody can decide a queued task or move its project', async () => {
      for (const who of ['lao', 'district', 'state', 'central', 'admin'] as Who[]) {
        await api(who).post(`/workflow/tasks/${queuedId}/complete`, { remarks: 'x' }).expect((r) => expect([403, 404]).toContain(r.status));
        await move(who, mysuruId, ProjectStatus.UNDER_SCRUTINY).expect(403);
        await giveBack(who, mysuruId).expect(403);
      }
      expect(await statusOf(mysuruId)).toBe(ProjectStatus.SUBMITTED);
    });

    it('a queued task is not visible to officers or agencies of another jurisdiction', async () => {
      await api('mhOfficer').get(`/workflow/tasks/${queuedId}`).expect(403);
      await api('mhPia').get(`/workflow/tasks/${queuedId}`).expect(403);
      const list = await api('mhOfficer').get('/workflow/tasks?limit=100').expect(200);
      expect(list.body.items.map((t: { id: string }) => t.id)).not.toContain(queuedId);
    });

    it('only administrators see the queue, each only for their own jurisdiction', async () => {
      const ids = async (who: Who) => (await api(who).get('/workflow/queue').expect(200)).body.items.map((t: { id: string }) => t.id);
      expect(await ids('admin')).toContain(queuedId);
      expect(await ids('kaAdmin')).toContain(queuedId);
      expect(await ids('mhAdmin')).not.toContain(queuedId);
      for (const who of ['central', 'state', 'district', 'lao', 'pia', 'viewer'] as Who[]) {
        await api(who).get('/workflow/queue').expect(403);
      }
    });

    it('assignment from the queue is refused for officers, without a reason, to the wrong role, or outside the jurisdiction', async () => {
      for (const who of ['district', 'state', 'lao', 'central', 'pia'] as Who[]) {
        await api(who).post(`/workflow/tasks/${queuedId}/assign`, { officerId: userId.lao, remarks: 'x' }).expect(403);
      }
      await api('admin').post(`/workflow/tasks/${queuedId}/assign`, { officerId: userId.lao, remarks: '  ' }).expect(400);
      // Wrong role.
      await api('admin').post(`/workflow/tasks/${queuedId}/assign`, { officerId: userId.district, remarks: 'x' }).expect(403);
      // The Bengaluru LAO does not serve Mysuru; the Maharashtra LAO is in another state.
      await api('admin').post(`/workflow/tasks/${queuedId}/assign`, { officerId: userId.lao, remarks: 'x' }).expect(403);
      await api('kaAdmin').post(`/workflow/tasks/${queuedId}/assign`, { officerId: mhLaoId, remarks: 'x' }).expect(403);
      // Another state's administrator cannot reach the task at all.
      await api('mhAdmin').post(`/workflow/tasks/${queuedId}/assign`, { officerId: mhLaoId, remarks: 'x' }).expect(403);
      // Reassignment is for tasks that already have an officer.
      await api('admin').patch(`/workflow/tasks/${queuedId}/reassign`, { newOfficerId: userId.lao, remarks: 'x' }).expect(409);
      expect((await prisma.workflowTask.findUniqueOrThrow({ where: { id: queuedId } })).assignedOfficerId).toBeNull();
    });

    it('the state administrator assigns a queued task to an eligible officer; the officer is notified and can then act', async () => {
      // Make every LAO serving Bengaluru (or Karnataka state-level) unavailable
      // for one submission so the task queues; other suites may have added
      // LAOs there. Exactly those accounts are restored (test schema only).
      const servingLaos = await prisma.user.findMany({
        where: {
          role: 'LAND_ACQUISITION_OFFICER',
          isActive: true,
          organization: { state: { equals: 'Karnataka', mode: 'insensitive' }, OR: [{ district: { equals: 'Bengaluru Urban', mode: 'insensitive' } }, { district: null }, { district: '' }] },
        },
        select: { id: true },
      });
      const paused = servingLaos.map((u) => u.id);
      expect(paused).toContain(userId.lao);
      await prisma.user.updateMany({ where: { id: { in: paused } }, data: { isActive: false } });
      const projectId = await newDraft('QAS');
      try {
        await move('pia', projectId, ProjectStatus.SUBMITTED).expect(200);
      } finally {
        await prisma.user.updateMany({ where: { id: { in: paused } }, data: { isActive: true } });
      }
      const [task] = await openTasks(projectId);
      expect(task.assignedOfficerId).toBeNull();

      const before = Date.now();
      await api('kaAdmin').post(`/workflow/tasks/${task.id}/assign`, { officerId: userId.lao, remarks: 'LAO back from leave' }).expect(200);
      const assigned = await prisma.workflowTask.findUniqueOrThrow({ where: { id: task.id }, include: { history: true } });
      expect(assigned).toMatchObject({ assignedOfficerId: userId.lao, assignedOrgId: expect.any(String) });
      expect(assigned.dueAt.getTime()).toBeGreaterThanOrEqual(before + (assigned.slaDays * 24 * 60 * 60 * 1000) - 60_000);
      const assignEvent = assigned.history.find((h) => h.action === 'ASSIGNED_FROM_QUEUE');
      expect(assignEvent).toMatchObject({ performedById: userId.kaAdmin, remarks: 'LAO back from leave' });
      expect(await prisma.notification.findFirst({ where: { recipientId: userId.lao, entityId: task.id, type: 'WORKFLOW_ASSIGNED' } })).toBeTruthy();

      await api('admin').post(`/workflow/tasks/${task.id}/assign`, { officerId: userId.lao, remarks: 'again' }).expect(409);
      expect((await api('kaAdmin').get('/workflow/queue').expect(200)).body.items.map((t: { id: string }) => t.id)).not.toContain(task.id);

      await move('lao', projectId, ProjectStatus.UNDER_SCRUTINY).expect(200);
      expect((await submissions(projectId))[0]).toMatchObject({ outcome: 'ACCEPTED', decidedById: userId.lao });
    });
  });

  // ---------------------------------------------------------------------------
  describe('project timeline', () => {
    let projectId: string;

    beforeAll(async () => {
      projectId = (await prisma.project.findUniqueOrThrow({ where: { code: `${code}-RET` } })).id;
    });

    it('officers see stage changes, every submission and decision, and task events, in time order', async () => {
      const res = await api('lao').get(`/projects/${projectId}/timeline`).expect(200);
      const events = res.body.events as { at: string; type: string; category: string; remarks: string | null; submissionVersion?: number }[];
      const times = events.map((e) => new Date(e.at).getTime());
      expect(times).toEqual([...times].sort((x, y) => x - y));

      const types = events.map((e) => e.type);
      for (const t of ['CREATED', 'SUBMITTED', 'SUBMISSION_RETURNED', 'RETURNED_FOR_CORRECTION', 'SUBMISSION_ACCEPTED', 'ASSIGNED', 'STATUS_CHANGED']) {
        expect(types).toContain(t);
      }
      expect(events.filter((e) => e.type === 'SUBMITTED').map((e) => e.submissionVersion)).toEqual([1, 2]);
      expect(events.find((e) => e.type === 'SUBMISSION_RETURNED')?.remarks).toBe(RETURN_REASON);
      // Internal task remarks are visible to officers.
      expect(events.some((e) => e.category === 'TASK' && e.remarks)).toBe(true);
    });

    it("the agency sees its proposal's timeline and the reason for the return, but not officers' internal task remarks", async () => {
      const res = await api('pia').get(`/projects/${projectId}/timeline`).expect(200);
      const events = res.body.events as { type: string; category: string; remarks: string | null }[];
      expect(events.find((e) => e.type === 'SUBMISSION_RETURNED')?.remarks).toBe(RETURN_REASON);
      expect(events.filter((e) => e.category === 'TASK').every((e) => e.remarks === null)).toBe(true);
    });

    it('nobody outside the jurisdiction can read it', async () => {
      await api('mhPia').get(`/projects/${projectId}/timeline`).expect(403);
      await api('mhOfficer').get(`/projects/${projectId}/timeline`).expect(403);
      await api('mhAdmin').get(`/projects/${projectId}/timeline`).expect(403);
    });
  });
});
