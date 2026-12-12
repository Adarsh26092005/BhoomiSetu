/**
 * Project records: documents (upload, officer verification, corrected versions, download), the
 * affected land on the GIS cadastre (surveyed parcels and land-register parcels) and the readiness
 * gate that stops a project from moving on before its records are verified. Real API calls against
 * the nlams_test schema, for every role, including the attempts that must be refused.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PrismaClient, ProjectStatus, WorkflowTaskStatus } from '@prisma/client';
import request = require('supertest');
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { assertSafeTestTarget } from './test-database';

const API_ROOT = path.resolve(__dirname, '..', '..');
const PASSWORD = 'DevAdmin@NLAMS2026!';
const PASSWORD_FOR: Record<string, string> = { 'ka.superadmin@nlams.gov.in': 'NLAMS@KA2026#Admin' };

const U = {
  kaAdmin: ['ka.superadmin@nlams.gov.in', 'ADMIN'],
  state: ['ka.state.officer@nlams.gov.in', 'OFFICER'],
  district: ['ka.district.officer@nlams.gov.in', 'OFFICER'],
  lao: ['ka.lao.officer@nlams.gov.in', 'OFFICER'],
  survey: ['ka.survey.officer@nlams.gov.in', 'OFFICER'],
  revenue: ['ka.revenue.officer@nlams.gov.in', 'OFFICER'],
  verifier: ['ka.verification.officer@nlams.gov.in', 'OFFICER'],
  finance: ['ka.finance.officer@nlams.gov.in', 'OFFICER'],
  pia: ['ka.pia.officer@nlams.gov.in', 'AGENCY'],
  mhPia: ['pia.officer@nlams.gov.in', 'AGENCY'],
  mhOfficer: ['survey.officer@nlams.gov.in', 'OFFICER'],
  viewer: ['viewer.officer@nlams.gov.in', 'OFFICER'],
} as const;
type Who = keyof typeof U;

const PDF = (label: string) => Buffer.concat([Buffer.from(`%PDF-1.4\n% ${label}\n`), Buffer.alloc(256, 0x20)]);
const PLOT = (lng: number, lat: number) => ({
  type: 'Polygon',
  coordinates: [[[lng, lat], [lng + 0.002, lat], [lng + 0.002, lat + 0.002], [lng, lat + 0.002], [lng, lat]]],
});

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

describe('Project records — documents, land on the cadastre, readiness gate (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let storageDir: string;
  const token: Partial<Record<Who, string>> = {};
  const code = `REC-${Date.now().toString(36).toUpperCase()}`;
  let projectId: string;
  let proposalId: string;
  let registerParcelId: string;

  const api = (who: Who) => {
    const srv = app.getHttpServer();
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token[who]}`);
    return {
      get: (url: string) => auth(request(srv).get(`/api/v1${url}`)),
      post: (url: string, body: object = {}) => auth(request(srv).post(`/api/v1${url}`)).send(body),
      patch: (url: string, body: object = {}) => auth(request(srv).patch(`/api/v1${url}`)).send(body),
      upload: (url: string, fields: Record<string, string>, file?: Buffer, name = 'record.pdf') => {
        let r = auth(request(srv).post(`/api/v1${url}`));
        for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
        return file ? r.attach('file', file, { filename: name, contentType: 'application/pdf' }) : r;
      },
    };
  };
  const move = (who: Who, status: ProjectStatus) => api(who).patch(`/projects/${projectId}/status`, { status, remarks: `records test by ${who}` });
  const uploadDoc = (who: Who, category: string, title: string) =>
    api(who).upload('/documents', { projectId, category, title }, PDF(title));
  const verify = (who: Who, id: string) => api(who).post(`/documents/${id}/decision`, { decision: 'VERIFIED' });
  const openTask = (type: string) =>
    prisma.workflowTask.findFirstOrThrow({ where: { projectId, taskType: type, status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.IN_REVIEW] } } });

  beforeAll(async () => {
    assertSafeTestTarget(process.env.DATABASE_URL!);
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nlams-project-records-'));
    process.env.CITIZEN_STORAGE_DRIVER = 'local';
    process.env.CITIZEN_STORAGE_DIR = storageDir;
    prisma = new PrismaClient();
    runSeed();
    app = await bootApp();
    for (const who of Object.keys(U) as Who[]) {
      const [email, loginType] = U[who];
      const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASSWORD_FOR[email] ?? PASSWORD, loginType });
      expect({ who, status: res.status }).toEqual({ who, status: 200 });
      token[who] = res.body.accessToken;
    }
    const res = await api('pia')
      .post('/projects', { code, title: 'Records test corridor', state: 'Karnataka', districts: ['Bengaluru Urban'], totalAreaHectares: 4 })
      .expect(201);
    projectId = res.body.id;
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    if (storageDir) fs.rmSync(storageDir, { recursive: true, force: true });
  });

  it('a project cannot be created already submitted (its land must be selected first)', async () => {
    const res = await api('pia').post('/projects', { code: `${code}-X`, title: 'Straight to submitted', state: 'Karnataka', districts: ['Bengaluru Urban'], status: 'SUBMITTED' });
    expect(res.status).toBe(409);
  });

  it('submission needs the land selected on the map; the proposal document is advisory', async () => {
    const res = await move('pia', ProjectStatus.SUBMITTED).expect(409);
    expect(res.body.message).toMatch(/Land for the project selected/);
    const r = await api('pia').get(`/projects/${projectId}/readiness?target=SUBMITTED`).expect(200);
    expect(r.body.ready).toBe(false);
    expect(r.body.checks.find((c: { key: string }) => c.key === 'proposal-uploaded').blocking).toBe(false);
  });

  it('upload rules: agency proposal yes; agency gazette, administrator, viewer, other state no; files are checked', async () => {
    await api('pia').upload('/documents', { projectId, category: 'GAZETTE_NOTIFICATION', title: 'Gazette' }, PDF('g')).expect(403);
    await api('kaAdmin').upload('/documents', { projectId, category: 'OTHER', title: 'x' }, PDF('x')).expect(403);
    expect([403, 404]).toContain((await api('viewer').upload('/documents', { projectId, category: 'OTHER', title: 'x' }, PDF('x'))).status);
    await api('mhPia').upload('/documents', { projectId, category: 'PROJECT_PROPOSAL', title: 'x' }, PDF('x')).expect(404);
    await api('pia').upload('/documents', { projectId, category: 'PROJECT_PROPOSAL', title: 'Not a PDF' }, Buffer.from('plain text pretending'), 'fake.pdf').expect(400);
    await api('pia').upload('/documents', { projectId, category: 'PROJECT_PROPOSAL', title: 'No file' }).expect(400);
    const res = await uploadDoc('pia', 'PROJECT_PROPOSAL', 'Detailed project report').expect(201);
    proposalId = res.body.id;
    expect(res.body.verificationStatus).toBe('PENDING');
    expect(res.body).not.toHaveProperty('storageKey');
  });

  it('download: in-jurisdiction users get the file, other states do not', async () => {
    const res = await api('lao').get(`/documents/${proposalId}/content`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    await api('mhOfficer').get(`/documents/${proposalId}/content`).expect(404);
  });

  it('the agency selects its land in the draft: recorded land inside the area is included, other agencies and wrong districts are refused', async () => {
    // A land-register parcel recorded by the revenue officer, lying inside the area the agency will select.
    const reg = await api('revenue')
      .post('/citizen-services/land-register', {
        surveyNumber: `R-${code}`, state: 'Karnataka', district: 'Bengaluru Urban', tehsil: 'Anekal', village: 'Neriga', landType: 'AGRICULTURAL',
        areaHectares: 1.2, recordSource: 'RTC_PAHANI', recordRefNumber: `RTC-${code}`, spatialGeometry: PLOT(77.7005, 12.7105),
        owners: [{ fullName: 'Register Owner', sharePercent: 100 }],
      })
      .expect(201);
    registerParcelId = reg.body.id;
    const area = {
      surveyNumber: 'Area 1', district: 'Bengaluru Urban', tehsil: 'Anekal', village: 'Adur', landType: 'AGRICULTURAL', areaHectares: 24.6,
      spatialGeometry: { type: 'Polygon', coordinates: [[[77.70, 12.71], [77.705, 12.71], [77.705, 12.715], [77.70, 12.715], [77.70, 12.71]]] },
    };
    await api('mhPia').post(`/projects/${projectId}/parcels`, area).expect(404);
    await api('kaAdmin').post(`/projects/${projectId}/parcels`, area).expect(403);
    await api('pia').post(`/projects/${projectId}/parcels`, { ...area, district: 'Mysuru' }).expect(400);
    await api('pia').post(`/projects/${projectId}/parcels`, { ...area, spatialGeometry: { type: 'Point', coordinates: [77, 12] } }).expect(400);
    const res = await api('pia').post(`/projects/${projectId}/parcels`, area).expect(201);
    expect(res.body.recordedLandIncluded).toBe(1);
    expect((await prisma.parcel.findUniqueOrThrow({ where: { id: registerParcelId } })).projectId).toBe(projectId);
    await api('pia').post(`/projects/${projectId}/parcels`, area).expect(409); // same name / survey number

    const list = await api('lao').get(`/parcels?projectId=${projectId}`).expect(200);
    expect(list.body.items).toHaveLength(2);
    const ledger = await api('lao').get(`/parcels/${res.body.id}/ledger`).expect(200);
    expect(ledger.body.chainValid).toBe(true);
    expect(ledger.body.entries.map((e: { eventType: string }) => e.eventType)).toEqual(['ACQUISITION_LAND_SELECTED']);
  });

  it('with land selected the agency submits (no verified documents needed); after submission the agency can no longer change the land', async () => {
    await move('pia', ProjectStatus.SUBMITTED).expect(200);
    await api('pia').post(`/projects/${projectId}/parcels`, { surveyNumber: 'Area 2', district: 'Bengaluru Urban', village: 'Adur', landType: 'AGRICULTURAL', areaHectares: 1, spatialGeometry: PLOT(77.72, 12.72) }).expect(409);
    await move('lao', ProjectStatus.UNDER_SCRUTINY).expect(200);
    await move('verifier', ProjectStatus.DOCUMENT_VERIFICATION).expect(200);
  });

  it('records are advisory: the checklist lists what is open, and the officer may still approve directly', async () => {
    const r = await api('verifier').get(`/projects/${projectId}/readiness?target=DISTRICT_APPROVAL`).expect(200);
    expect(r.body.ready).toBe(true);
    expect(r.body.complete).toBe(false);
    const open = r.body.checks.filter((c: { ok: boolean }) => !c.ok).map((c: { key: string }) => c.key);
    expect(open).toEqual(expect.arrayContaining(['proposal-verified', 'survey_verification', 'revenue_verification', 'documents-decided']));
  });

  it('document decisions: only verifying officers, never the uploader, rejection needs a reason, corrected versions', async () => {
    await verify('pia', proposalId).expect(403);
    await verify('survey', proposalId).expect(403);
    await verify('kaAdmin', proposalId).expect(403);
    await api('verifier').post(`/documents/${proposalId}/decision`, { decision: 'REJECTED' }).expect(400);
    await api('verifier').post(`/documents/${proposalId}/decision`, { decision: 'REJECTED', remarks: 'Alignment map missing' }).expect(200);
    await verify('verifier', proposalId).expect(409);
    const v2 = await api('pia').upload(`/documents/${proposalId}/versions`, { remarks: 'Map added' }, PDF('v2')).expect(201);
    expect(v2.body.currentVersion).toBe(2);
    expect(v2.body.verificationStatus).toBe('PENDING');
    const pia = await prisma.user.findUniqueOrThrow({ where: { email: 'ka.pia.officer@nlams.gov.in' } });
    expect(await prisma.notification.count({ where: { recipientId: pia.id, entityId: proposalId } })).toBeGreaterThan(0);
    expect((await verify('verifier', proposalId).expect(200)).body.verificationStatus).toBe('VERIFIED');
    await api('pia').upload(`/documents/${proposalId}/versions`, {}, PDF('v3')).expect(409);
    const own = await uploadDoc('verifier', 'SURVEY_RECORD', 'Joint measurement sheet').expect(201);
    await verify('verifier', own.body.id).expect(403);
    await verify('lao', own.body.id).expect(200);
  });

  it('survey and revenue officers complete their checks against the selected land', async () => {
    await api('survey').post(`/workflow/tasks/${(await openTask('SURVEY_VERIFICATION')).id}/complete`, { remarks: 'Boundaries checked' }).expect(200);
    await api('revenue').post(`/workflow/tasks/${(await openTask('REVENUE_VERIFICATION')).id}/complete`, { remarks: 'Records checked' }).expect(200);
  });

  it('every stage moves the land on the cadastre and adds a block to each parcel’s ledger, through to completion', async () => {
    const statusOfLand = async () => [...new Set((await prisma.parcel.findMany({ where: { projectId } })).map((p) => p.status))];
    await move('district', ProjectStatus.DISTRICT_APPROVAL).expect(200);
    expect(await statusOfLand()).toEqual(['VERIFIED']);
    await move('district', ProjectStatus.STATE_APPROVAL).expect(200);
    await move('state', ProjectStatus.NOTIFICATION_ISSUED).expect(200);
    expect(await statusOfLand()).toEqual(['UNDER_ACQUISITION']);
    await move('lao', ProjectStatus.AWARD_DECLARED).expect(200); // no gazette uploaded: advisory only
    expect(await statusOfLand()).toEqual(['AWARD_DECLARED']);
    await move('finance', ProjectStatus.COMPENSATION_ASSESSED).expect(200);
    expect(await statusOfLand()).toEqual(['COMPENSATION_PENDING']);

    // The assessing officer cannot also pay (maker-checker): a second finance officer disburses.
    const org = await prisma.organization.findFirstOrThrow({ where: { code: 'ORG-DIST-BLR' } });
    const treasury = await prisma.user.upsert({
      where: { email: `treasury.${code.toLowerCase()}@nlams.gov.in` },
      update: {},
      create: {
        email: `treasury.${code.toLowerCase()}@nlams.gov.in`,
        passwordHash: (await prisma.user.findUniqueOrThrow({ where: { email: 'ka.finance.officer@nlams.gov.in' } })).passwordHash,
        fullName: 'Test Treasury Officer', role: 'FINANCE_OFFICER', designation: 'District Treasury Officer (Bengaluru Urban)', organizationId: org.id,
      },
    });
    const task = await openTask('COMPENSATION_DISBURSEMENT');
    if (!task.assignedOfficerId) await api('kaAdmin').post(`/workflow/tasks/${task.id}/assign`, { officerId: treasury.id, remarks: 'Second finance officer' }).expect(200);
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: treasury.email, password: PASSWORD, loginType: 'OFFICER' }).expect(200);
    await request(app.getHttpServer()).patch(`/api/v1/projects/${projectId}/status`).set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ status: 'COMPENSATION_DISBURSED', remarks: 'Paid' }).expect(200);
    expect(await statusOfLand()).toEqual(['COMPENSATION_PAID']);

    await move('lao', ProjectStatus.POSSESSION_COMPLETED).expect(200);
    expect(await statusOfLand()).toEqual(['POSSESSION_TAKEN']);
    await move('lao', ProjectStatus.R_AND_R_IN_PROGRESS).expect(200);
    await move('lao', ProjectStatus.COMPLETED).expect(200);

    const ledger = await api('state').get(`/parcels/${registerParcelId}/ledger`).expect(200);
    expect(ledger.body.chainValid).toBe(true);
    const stages = ledger.body.entries.map((e: { stage: string | null; eventType: string }) => e.stage ?? e.eventType);
    expect(stages).toEqual([
      'PARCEL_RECORDED', 'SUBMITTED', 'DISTRICT_APPROVAL', 'STATE_APPROVAL', 'NOTIFICATION_ISSUED', 'AWARD_DECLARED',
      'COMPENSATION_ASSESSED', 'COMPENSATION_DISBURSED', 'POSSESSION_COMPLETED', 'R_AND_R_IN_PROGRESS', 'COMPLETED',
    ]);
    for (let i = 1; i < ledger.body.entries.length; i++) expect(ledger.body.entries[i].prevHash).not.toBe('0'.repeat(64));
  });

  it('rejecting or holding a project is never checked', async () => {
    const r = await api('lao').get(`/projects/${projectId}/readiness?target=ON_HOLD`).expect(200);
    expect(r.body.checks).toEqual([]);
    expect(r.body.ready).toBe(true);
  });
});
