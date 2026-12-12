import { Prisma, ProjectStatus } from '@prisma/client';
import { PublicStatsService } from './public-stats.service';

const dec = (n: number) => new Prisma.Decimal(n);

function makePrisma(overrides: { demoCount?: number } = {}) {
  return {
    project: {
      findMany: jest.fn().mockResolvedValue([
        { state: 'Maharashtra', districts: ['Pune', 'Raigad'], status: ProjectStatus.SUBMITTED, category: 'HIGHWAY', disbursedCompensationInr: dec(0) },
        { state: 'maharashtra ', districts: ['pune'], status: ProjectStatus.AWARD_DECLARED, category: 'RAILWAY', disbursedCompensationInr: dec(1500.5) },
        { state: 'Karnataka', districts: ['Bengaluru Urban'], status: ProjectStatus.COMPLETED, category: 'HIGHWAY', disbursedCompensationInr: dec(100) },
      ]),
      count: jest.fn().mockResolvedValue(overrides.demoCount ?? 0),
    },
    parcel: {
      groupBy: jest.fn().mockResolvedValue([
        { state: 'Maharashtra', _count: { _all: 4 }, _sum: { areaHectares: dec(2.5) } },
        { state: 'Karnataka', _count: { _all: 1 }, _sum: { areaHectares: dec(0.75) } },
      ]),
    },
  };
}

describe('PublicStatsService', () => {
  it('only queries public statuses (no DRAFT or REJECTED) and selects no identifying fields', async () => {
    const prisma = makePrisma();
    await new PublicStatsService(prisma as never).getOverview();

    const args = prisma.project.findMany.mock.calls[0][0];
    expect(args.where.status.in).not.toContain(ProjectStatus.DRAFT);
    expect(args.where.status.in).not.toContain(ProjectStatus.REJECTED);
    expect(Object.keys(args.select).sort()).toEqual(['category', 'disbursedCompensationInr', 'districts', 'state', 'status']);
  });

  it('aggregates per state, merging case/whitespace variants and de-duplicating districts', async () => {
    const overview = await new PublicStatsService(makePrisma() as never).getOverview();

    const mh = overview.states.find((s) => s.state === 'Maharashtra')!;
    expect(mh.projects).toBe(2);
    expect(mh.districts).toBe(2);
    expect(mh.stages.proposal).toBe(1);
    expect(mh.stages.acquisition).toBe(1);
    expect(mh.categories).toEqual({ HIGHWAY: 1, RAILWAY: 1 });
    expect(mh.parcels).toBe(4);
    expect(mh.areaHectares).toBe(2.5);
    expect(mh.compensationDisbursedInr).toBe(1500.5);

    expect(overview.national).toMatchObject({ projects: 3, states: 2, parcels: 5, areaHectares: 3.25, districts: 3 });
    expect(overview.national.stages.completed).toBe(1);
    expect(overview.includesDemoData).toBe(false);
  });

  it('flags demo data', async () => {
    const overview = await new PublicStatsService(makePrisma({ demoCount: 2 }) as never).getOverview();
    expect(overview.includesDemoData).toBe(true);
  });

  it('serves cached figures for 60 seconds', async () => {
    const prisma = makePrisma();
    const svc = new PublicStatsService(prisma as never);
    const t0 = Date.now();
    await svc.getOverview(t0);
    await svc.getOverview(t0 + 30_000);
    expect(prisma.project.findMany).toHaveBeenCalledTimes(1);
    await svc.getOverview(Date.now() + 61_000);
    expect(prisma.project.findMany).toHaveBeenCalledTimes(2);
  });
});
