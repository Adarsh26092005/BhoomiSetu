import { Injectable } from '@nestjs/common';
import { ProjectStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

/**
 * Public, aggregate-only portfolio figures for the landing page.
 *
 * Disclosure rules:
 *  - Only counts and sums per state. No project titles or codes, no people, no parcel identifiers,
 *    no villages, nothing that identifies a landowner.
 *  - DRAFT projects (an agency's unsubmitted work) and REJECTED projects are excluded.
 *  - `includesDemoData` tells the page when any counted project is a seeded demo record, so the
 *    figures are never presented as real acquisition data.
 */

export type StageBucket = 'proposal' | 'approval' | 'acquisition' | 'possession' | 'completed' | 'onHold';

const STAGE_BUCKET: Partial<Record<ProjectStatus, StageBucket>> = {
  SUBMITTED: 'proposal',
  UNDER_SCRUTINY: 'proposal',
  DOCUMENT_VERIFICATION: 'proposal',
  DISTRICT_APPROVAL: 'approval',
  STATE_APPROVAL: 'approval',
  CENTRAL_APPROVAL: 'approval',
  NOTIFICATION_ISSUED: 'acquisition',
  AWARD_DECLARED: 'acquisition',
  COMPENSATION_ASSESSED: 'acquisition',
  COMPENSATION_DISBURSED: 'acquisition',
  POSSESSION_PENDING: 'possession',
  POSSESSION_COMPLETED: 'possession',
  R_AND_R_IN_PROGRESS: 'possession',
  COMPLETED: 'completed',
  ON_HOLD: 'onHold',
};

const PUBLIC_STATUSES = Object.keys(STAGE_BUCKET) as ProjectStatus[];

export interface StateStats {
  state: string;
  projects: number;
  districts: number;
  parcels: number;
  areaHectares: number;
  compensationDisbursedInr: number;
  stages: Record<StageBucket, number>;
  categories: Record<string, number>;
}

export interface PublicOverview {
  generatedAt: string;
  includesDemoData: boolean;
  national: Omit<StateStats, 'state' | 'categories'> & { states: number };
  states: StateStats[];
}

const CACHE_TTL_MS = 60_000;

const emptyStages = (): Record<StageBucket, number> => ({
  proposal: 0,
  approval: 0,
  acquisition: 0,
  possession: 0,
  completed: 0,
  onHold: 0,
});

const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;

@Injectable()
export class PublicStatsService {
  private cache: { at: number; value: PublicOverview } | null = null;
  private inflight: Promise<PublicOverview> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async getOverview(now = Date.now()): Promise<PublicOverview> {
    if (this.cache && now - this.cache.at < CACHE_TTL_MS) return this.cache.value;
    // Concurrent requests share one computation instead of each querying the database.
    this.inflight ??= this.compute()
      .then((value) => {
        this.cache = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  private async compute(): Promise<PublicOverview> {
    const projectWhere = { isActive: true, status: { in: PUBLIC_STATUSES } };

    const [projects, parcelGroups, demoCount] = await Promise.all([
      this.prisma.project.findMany({
        where: projectWhere,
        select: { state: true, districts: true, status: true, category: true, disbursedCompensationInr: true },
      }),
      this.prisma.parcel.groupBy({
        by: ['state'],
        where: { isActive: true, project: projectWhere },
        _count: { _all: true },
        _sum: { areaHectares: true },
      }),
      this.prisma.project.count({
        where: { ...projectWhere, metadata: { path: ['isDemoProject'], equals: true } },
      }),
    ]);

    const byState = new Map<string, StateStats & { districtSet: Set<string> }>();
    const keyOf = (state: string) => state.trim().toLowerCase();
    const entry = (state: string) => {
      const key = keyOf(state);
      let s = byState.get(key);
      if (!s) {
        s = {
          state: state.trim(),
          projects: 0,
          districts: 0,
          parcels: 0,
          areaHectares: 0,
          compensationDisbursedInr: 0,
          stages: emptyStages(),
          categories: {},
          districtSet: new Set(),
        };
        byState.set(key, s);
      }
      return s;
    };

    for (const p of projects) {
      if (!p.state?.trim()) continue;
      const s = entry(p.state);
      s.projects += 1;
      const bucket = STAGE_BUCKET[p.status];
      if (bucket) s.stages[bucket] += 1;
      s.categories[p.category] = (s.categories[p.category] ?? 0) + 1;
      s.compensationDisbursedInr += Number(p.disbursedCompensationInr ?? 0);
      if (Array.isArray(p.districts)) {
        for (const d of p.districts) if (typeof d === 'string' && d.trim()) s.districtSet.add(d.trim().toLowerCase());
      }
    }

    for (const g of parcelGroups) {
      if (!g.state?.trim()) continue;
      const s = entry(g.state);
      s.parcels += g._count._all;
      s.areaHectares += Number(g._sum.areaHectares ?? 0);
    }

    const states: StateStats[] = [...byState.values()]
      .map(({ districtSet, ...s }) => ({
        ...s,
        districts: districtSet.size,
        areaHectares: round(s.areaHectares),
        compensationDisbursedInr: round(s.compensationDisbursedInr),
      }))
      .sort((a, b) => b.projects - a.projects || a.state.localeCompare(b.state));

    const national = states.reduce(
      (acc, s) => {
        acc.projects += s.projects;
        acc.districts += s.districts;
        acc.parcels += s.parcels;
        acc.areaHectares += s.areaHectares;
        acc.compensationDisbursedInr += s.compensationDisbursedInr;
        for (const k of Object.keys(acc.stages) as StageBucket[]) acc.stages[k] += s.stages[k];
        if (s.projects > 0) acc.states += 1;
        return acc;
      },
      {
        projects: 0,
        districts: 0,
        parcels: 0,
        areaHectares: 0,
        compensationDisbursedInr: 0,
        stages: emptyStages(),
        states: 0,
      },
    );
    national.areaHectares = round(national.areaHectares);
    national.compensationDisbursedInr = round(national.compensationDisbursedInr);

    return {
      generatedAt: new Date().toISOString(),
      includesDemoData: demoCount > 0,
      national,
      states,
    };
  }
}
