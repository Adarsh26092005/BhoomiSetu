import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AdminUnitLevel, LandRecordIntegrationStatus, Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../database/prisma.service';
import { displayStateName } from './lgd-mapping';

const LEVELS = Object.values(AdminUnitLevel) as AdminUnitLevel[];
const MAX_LIMIT = 200;

/** Which child levels LGD publishes under each level. States differ in which of these they use. */
const CHILD_LEVELS: Partial<Record<AdminUnitLevel, AdminUnitLevel[]>> = {
  STATE: ['DISTRICT', 'URBAN_LOCAL_BODY', 'PANCHAYAT'],
  DISTRICT: ['SUBDISTRICT', 'BLOCK'],
  SUBDISTRICT: ['VILLAGE'],
  PANCHAYAT: ['PANCHAYAT'],
  URBAN_LOCAL_BODY: ['WARD'],
};

const unitSelect = {
  id: true,
  level: true,
  lgdCode: true,
  name: true,
  nameLocal: true,
  stateCode: true,
  districtCode: true,
  subdistrictCode: true,
  blockCode: true,
  panchayatCode: true,
  parentId: true,
  census2011Code: true,
  category: true,
  isActive: true,
  lastSeenOn: true,
} satisfies Prisma.AdminUnitSelect;

type UnitRow = Prisma.AdminUnitGetPayload<{ select: typeof unitSelect }>;

export interface UnitQuery {
  level?: string;
  parent?: string;
  state?: string;
  district?: string;
  subdistrict?: string;
  q?: string;
  limit?: string;
  includeRetired?: string;
}

export interface IntegrationUpdate {
  status?: string;
  recordSystem?: string | null;
  portalUrl?: string | null;
  authorizationReference?: string | null;
  coverageNotes?: string | null;
}

@Injectable()
export class GeographyService {
  constructor(private readonly prisma: PrismaService) {}

  /** The geography tables exist only after the 20261213000000_lgd_geography migration. */
  private async guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2021') {
        throw new ServiceUnavailableException('LGD geography has not been installed on this database yet');
      }
      throw e;
    }
  }

  private present(u: UnitRow) {
    return { ...u, name: u.level === 'STATE' ? displayStateName(u.name) : u.name, lgdName: u.name };
  }

  states() {
    return this.guard(async () => {
      const rows = await this.prisma.adminUnit.findMany({ where: { level: 'STATE', isActive: true }, select: unitSelect, orderBy: { name: 'asc' } });
      return rows.map((r) => this.present(r));
    });
  }

  /** Units of one level, filtered by parent or by LGD codes, with optional name search. */
  list(query: UnitQuery) {
    return this.guard(async () => {
      const level = this.level(query.level);
      const where: Prisma.AdminUnitWhereInput = { level };
      if (query.includeRetired !== 'true') where.isActive = true;
      if (query.parent) where.parentId = query.parent;
      const state = this.code(query.state, 'state');
      const district = this.code(query.district, 'district');
      const subdistrict = this.code(query.subdistrict, 'subdistrict');
      if (state) where.stateCode = state;
      if (district) where.districtCode = district;
      if (subdistrict) where.subdistrictCode = subdistrict;
      const q = query.q?.trim();
      if (q) where.OR = [{ name: { contains: q, mode: 'insensitive' } }, { nameLocal: { contains: q } }];

      // Villages, wards and panchayats run to hundreds of thousands: require a narrowing filter.
      const large = level === 'VILLAGE' || level === 'WARD' || level === 'PANCHAYAT';
      if (large && !query.parent && !subdistrict && !district && !(state && q && q.length >= 2)) {
        throw new BadRequestException(`Listing ${level.toLowerCase()} units needs a parent, district or sub-district, or a state with a search of 2+ characters`);
      }
      const limit = Math.min(Math.max(Number(query.limit) || 100, 1), MAX_LIMIT);
      const rows = await this.prisma.adminUnit.findMany({ where, select: unitSelect, orderBy: [{ name: 'asc' }, { lgdCode: 'asc' }], take: limit + 1 });
      return { items: rows.slice(0, limit).map((r) => this.present(r)), truncated: rows.length > limit };
    });
  }

  /** One unit with its ancestry (state first) and the child levels LGD publishes under it. */
  get(id: string) {
    return this.guard(async () => {
      const unit = await this.prisma.adminUnit.findUnique({ where: { id }, select: { ...unitSelect, census2001Code: true, version: true, firstSeenOn: true, retiredAt: true, source: { select: { id: true, name: true, url: true, upstreamUrl: true, licence: true } } } });
      if (!unit) throw new NotFoundException('No such LGD unit');
      const ancestors: UnitRow[] = [];
      let parentId = unit.parentId;
      for (let i = 0; parentId && i < 8; i++) {
        const p = await this.prisma.adminUnit.findUnique({ where: { id: parentId }, select: unitSelect });
        if (!p) break;
        ancestors.unshift(p);
        parentId = p.parentId;
      }
      const counts = await this.prisma.adminUnit.groupBy({ by: ['level'], where: { parentId: id, isActive: true }, _count: { _all: true } });
      return {
        ...unit,
        name: unit.level === 'STATE' ? displayStateName(unit.name) : unit.name,
        lgdName: unit.name,
        ancestors: ancestors.map((a) => this.present(a)),
        children: (CHILD_LEVELS[unit.level] ?? []).map((level) => ({ level, count: counts.find((c) => c.level === level)?._count._all ?? 0 })),
      };
    });
  }

  /** What is loaded, from where and when, and which land-record systems are (not) connected. */
  coverage() {
    return this.guard(async () => {
      const [byLevel, sources, runs, integrations] = await Promise.all([
        this.prisma.adminUnit.groupBy({ by: ['level', 'isActive'], _count: { _all: true } }),
        this.prisma.dataSource.findMany({ orderBy: { id: 'asc' } }),
        this.prisma.dataSyncRun.findMany({ orderBy: { startedAt: 'desc' }, take: 60 }),
        this.prisma.landRecordIntegration.findMany({ orderBy: { stateName: 'asc' } }),
      ]);
      const levels = LEVELS.map((level) => ({
        level,
        active: byLevel.find((b) => b.level === level && b.isActive)?._count._all ?? 0,
        retired: byLevel.find((b) => b.level === level && !b.isActive)?._count._all ?? 0,
      }));
      const latest = new Map<string, (typeof runs)[number]>();
      for (const r of runs) if (r.status !== 'SKIPPED' && !latest.has(r.dataset)) latest.set(r.dataset, r);
      return {
        levels,
        sources,
        latestRuns: [...latest.values()],
        recentRuns: runs.slice(0, 30),
        landRecordIntegrations: integrations.map((i) => ({ ...i, stateName: displayStateName(i.stateName) })),
        gaps: [
          'Village, survey-number and parcel boundaries: no nationwide open dataset; Bhuvan and state cadastral maps are restricted or view-only.',
          'Records of Rights (ownership, survey/khasra numbers, land classes): held by each State/UT under DILRMP; readable only through an authorised integration.',
          'Officer names and postings: not published as open data; officers are created by administrators in NLAMS.',
          'Acquisition notifications (SIA, Sections 11/19 gazettes): published per State/UT without a common open feed.',
        ],
      };
    });
  }

  updateIntegration(stateCode: number, dto: IntegrationUpdate, actor: AuthenticatedUser) {
    return this.guard(async () => {
      const current = await this.prisma.landRecordIntegration.findUnique({ where: { lgdStateCode: stateCode } });
      if (!current) throw new NotFoundException('No land-record register entry for that LGD state code');
      const status = dto.status === undefined ? current.status : (dto.status as LandRecordIntegrationStatus);
      if (!Object.values(LandRecordIntegrationStatus).includes(status)) throw new BadRequestException('Unknown integration status');
      const clean = (v: string | null | undefined, max: number) => (v === undefined ? undefined : v === null || v.trim() === '' ? null : v.trim().slice(0, max));
      const authorizationReference = clean(dto.authorizationReference, 300);
      const effectiveRef = authorizationReference === undefined ? current.authorizationReference : authorizationReference;
      if ((status === 'AUTHORIZED' || status === 'ACTIVE') && !effectiveRef) {
        throw new BadRequestException('An authorised or active integration needs the authorisation reference (MoU, order or API agreement)');
      }
      const portalUrl = clean(dto.portalUrl, 500);
      if (portalUrl && !/^https:\/\/[^\s]+$/i.test(portalUrl)) throw new BadRequestException('Portal URL must be an https:// address');

      return this.prisma.$transaction(async (tx) => {
        const updated = await tx.landRecordIntegration.update({
          where: { lgdStateCode: stateCode },
          data: {
            status,
            recordSystem: clean(dto.recordSystem, 200),
            portalUrl,
            authorizationReference,
            coverageNotes: clean(dto.coverageNotes, 2000),
            updatedById: actor.id,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            organizationId: actor.organizationId,
            action: 'LAND_RECORD_INTEGRATION_UPDATED',
            entityType: 'LandRecordIntegration',
            entityId: updated.id,
            previousState: { status: current.status, recordSystem: current.recordSystem, portalUrl: current.portalUrl, authorizationReference: current.authorizationReference },
            newState: { status: updated.status, recordSystem: updated.recordSystem, portalUrl: updated.portalUrl, authorizationReference: updated.authorizationReference },
          },
        });
        return updated;
      });
    });
  }

  private summaryCache: { at: number; data: unknown } | null = null;

  /** Units per level for every State/UT (the national atlas). Cached for 10 minutes. */
  summary() {
    return this.guard(async () => {
      if (this.summaryCache && Date.now() - this.summaryCache.at < 10 * 60 * 1000) return this.summaryCache.data;
      const [states, counts] = await Promise.all([
        this.prisma.adminUnit.findMany({ where: { level: 'STATE', isActive: true }, select: { lgdCode: true, name: true, category: true, nameLocal: true } }),
        this.prisma.adminUnit.groupBy({ by: ['stateCode', 'level'], where: { isActive: true }, _count: { _all: true } }),
      ]);
      const data = states
        .map((s) => {
          const c = (level: AdminUnitLevel) => counts.find((x) => x.stateCode === s.lgdCode && x.level === level)?._count._all ?? 0;
          return {
            lgdCode: s.lgdCode,
            name: displayStateName(s.name),
            nameLocal: s.nameLocal,
            type: s.category === 'UNION_TERRITORY' ? 'UT' : 'STATE',
            districts: c('DISTRICT'),
            subdistricts: c('SUBDISTRICT'),
            blocks: c('BLOCK'),
            panchayats: c('PANCHAYAT'),
            villages: c('VILLAGE'),
            urbanLocalBodies: c('URBAN_LOCAL_BODY'),
            wards: c('WARD'),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      this.summaryCache = { at: Date.now(), data };
      return data;
    });
  }

  /** One State/UT: its districts and sub-districts with unit counts, and its urban local bodies. */
  stateSummary(stateCode: number) {
    return this.guard(async () => {
      const state = await this.prisma.adminUnit.findUnique({ where: { id: `STATE:${stateCode}` }, select: unitSelect });
      if (!state) throw new NotFoundException('No such LGD State/UT');
      const [districts, subdistricts, byDistrict, villagesBySub, ulbs, wardsByUlb, panchayats] = await Promise.all([
        this.prisma.adminUnit.findMany({ where: { level: 'DISTRICT', stateCode, isActive: true }, select: { lgdCode: true, name: true, census2011Code: true }, orderBy: { name: 'asc' } }),
        this.prisma.adminUnit.findMany({ where: { level: 'SUBDISTRICT', stateCode, isActive: true }, select: { lgdCode: true, name: true, districtCode: true }, orderBy: { name: 'asc' } }),
        this.prisma.adminUnit.groupBy({ by: ['districtCode', 'level'], where: { stateCode, isActive: true, level: { in: ['SUBDISTRICT', 'BLOCK', 'VILLAGE'] } }, _count: { _all: true } }),
        this.prisma.adminUnit.groupBy({ by: ['subdistrictCode'], where: { stateCode, isActive: true, level: 'VILLAGE' }, _count: { _all: true } }),
        this.prisma.adminUnit.findMany({ where: { level: 'URBAN_LOCAL_BODY', stateCode, isActive: true }, select: { id: true, lgdCode: true, name: true, localBodyTypeCode: true } }),
        this.prisma.adminUnit.groupBy({ by: ['parentId'], where: { stateCode, isActive: true, level: 'WARD' }, _count: { _all: true } }),
        this.prisma.adminUnit.groupBy({ by: ['category'], where: { stateCode, isActive: true, level: 'PANCHAYAT' }, _count: { _all: true } }),
      ]);
      const n = (d: number, level: AdminUnitLevel) => byDistrict.find((x) => x.districtCode === d && x.level === level)?._count._all ?? 0;
      const villagesOf = new Map(villagesBySub.map((v) => [v.subdistrictCode, v._count._all]));
      const wardsOf = new Map(wardsByUlb.map((w) => [w.parentId, w._count._all]));
      return {
        state: this.present(state),
        districts: districts.map((d) => ({
          lgdCode: d.lgdCode,
          name: d.name,
          census2011Code: d.census2011Code,
          subdistricts: n(d.lgdCode, 'SUBDISTRICT'),
          blocks: n(d.lgdCode, 'BLOCK'),
          villages: n(d.lgdCode, 'VILLAGE'),
          subdistrictList: subdistricts.filter((s) => s.districtCode === d.lgdCode).map((s) => ({ lgdCode: s.lgdCode, name: s.name, villages: villagesOf.get(s.lgdCode) ?? 0 })),
        })),
        urbanLocalBodies: ulbs.map((u) => ({ lgdCode: u.lgdCode, name: u.name, wards: wardsOf.get(u.id) ?? 0 })).sort((a, b) => b.wards - a.wards || a.name.localeCompare(b.name)),
        panchayatsByType: panchayats.map((p) => ({ type: p.category ?? 'Unspecified', count: p._count._all })).sort((a, b) => b.count - a.count),
      };
    });
  }

  private level(v: string | undefined): AdminUnitLevel {
    const l = (v ?? '').toUpperCase() as AdminUnitLevel;
    if (!LEVELS.includes(l)) throw new BadRequestException(`level must be one of ${LEVELS.join(', ')}`);
    return l;
  }

  private code(v: string | undefined, name: string): number | undefined {
    if (v === undefined || v === '') return undefined;
    if (!/^\d{1,9}$/.test(v)) throw new BadRequestException(`${name} must be an LGD code`);
    return Number(v);
  }
}
