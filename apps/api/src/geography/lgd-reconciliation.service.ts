import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { AdminUnitLevel } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../database/prisma.service';
import { DatasetResult, LgdManifest, loadLgdSnapshot, readManifest, readNdjsonGz } from './lgd-loader';
import { AdminLevel, LGD_DATASET_LEVELS, LgdRecord, buildVillageBlockIndex, displayStateName, mapDataset } from './lgd-mapping';

/** Where the verified LGD snapshot (lgd_tool.py fetch output) is kept: LGD_SNAPSHOT_DIR, else apps/api/data/lgd-snapshot. */
export function lgdSnapshotDir(): string {
  return resolve(process.env.LGD_SNAPSHOT_DIR || join(process.cwd(), 'data', 'lgd-snapshot'));
}

const PARENT_LEVELS: Record<AdminLevel, AdminLevel[]> = {
  STATE: [],
  DISTRICT: ['STATE'],
  SUBDISTRICT: ['DISTRICT'],
  BLOCK: ['DISTRICT'],
  PANCHAYAT: ['STATE', 'PANCHAYAT'],
  VILLAGE: ['SUBDISTRICT'],
  URBAN_LOCAL_BODY: ['STATE'],
  WARD: ['URBAN_LOCAL_BODY'],
};

export interface LevelReconciliation {
  level: AdminLevel;
  dataset: string;
  /** Records LGD publishes for this State/UT in the snapshot. */
  published: number;
  /** Of those, valid and unique (what NLAMS should hold). */
  expected: number;
  rejected: number;
  duplicates: number;
  /** Active units NLAMS holds for this State/UT. */
  loaded: number;
  missing: number;
  outdated: number;
  extra: number;
  brokenParents: number;
  matches: boolean;
  samples: { missing: string[]; outdated: string[]; extra: string[]; rejected: { code: string | null; reason: string }[] };
}

export interface StateSyncStatus {
  running: boolean;
  stateCode?: number;
  stateName?: string;
  startedAt?: string;
  finishedAt?: string;
  results?: DatasetResult[];
  log: string[];
  error?: string;
}

/**
 * Proves, per State/UT, that what NLAMS holds is exactly what LGD publishes: every published unit
 * is present and current, nothing extra is active, every parent link is intact; and runs a sync of
 * one State/UT on request. Reads the verified snapshot on disk; never fetches from the internet.
 */
@Injectable()
export class LgdReconciliationService {
  private readonly logger = new Logger(LgdReconciliationService.name);
  private status: StateSyncStatus = { running: false, log: [] };
  private reconciling = 0;

  constructor(private readonly prisma: PrismaService) {}

  private manifest(): { dir: string; manifest: LgdManifest } {
    const dir = lgdSnapshotDir();
    if (!existsSync(join(dir, 'manifest.json'))) {
      throw new ServiceUnavailableException('No LGD snapshot on the server. Run "npm run lgd:fetch -- data/lgd-snapshot" in apps/api first.');
    }
    return { dir, manifest: readManifest(dir) };
  }

  private async stateName(stateCode: number): Promise<string> {
    const s = await this.prisma.adminUnit.findUnique({ where: { id: `STATE:${stateCode}` }, select: { name: true } });
    if (!s) throw new NotFoundException('No such LGD State/UT');
    return displayStateName(s.name);
  }

  async reconcile(stateCode: number) {
    if (!Number.isInteger(stateCode) || stateCode <= 0) throw new BadRequestException('Invalid LGD state code');
    const name = await this.stateName(stateCode);
    const { dir, manifest } = this.manifest();
    if (this.reconciling >= 2) throw new ConflictException('Another verification is running; try again shortly');
    this.reconciling++;
    try {
      const keep = (r: LgdRecord) => String(r.state_code ?? '') === String(stateCode);
      const vbMeta = manifest.datasets['villages_by_blocks'];
      const levels: LevelReconciliation[] = [];
      for (const { dataset, level } of LGD_DATASET_LEVELS) {
        const meta = manifest.datasets[dataset];
        if (!meta) continue;
        const records = await readNdjsonGz(join(dir, meta.file), keep);
        const villageIndex = dataset === 'villages' && vbMeta ? buildVillageBlockIndex(await readNdjsonGz(join(dir, vbMeta.file), keep)) : undefined;
        const parents = new Set<string>();
        for (const pl of PARENT_LEVELS[level]) {
          for (const p of await this.prisma.adminUnit.findMany({ where: { level: pl as AdminUnitLevel, stateCode, isActive: true }, select: { id: true } })) parents.add(p.id);
        }
        const mapped = mapDataset(dataset, records, parents, villageIndex);
        const held = await this.prisma.adminUnit.findMany({ where: { level: level as AdminUnitLevel, stateCode }, select: { id: true, contentHash: true, isActive: true } });
        const heldById = new Map(held.map((h) => [h.id, h]));
        const expectedIds = new Set(mapped.rows.map((r) => r.id));
        const missing: string[] = [];
        const outdated: string[] = [];
        for (const r of mapped.rows) {
          const h = heldById.get(r.id);
          if (!h || !h.isActive) missing.push(r.id);
          else if (h.contentHash !== r.contentHash) outdated.push(r.id);
        }
        const extra = held.filter((h) => h.isActive && !expectedIds.has(h.id)).map((h) => h.id);
        const [{ broken }] = await this.prisma.$queryRaw<{ broken: number }[]>`
          SELECT count(*)::int AS broken FROM "admin_units" c
          LEFT JOIN "admin_units" p ON p."id" = c."parentId"
          WHERE c."level" = ${level}::"AdminUnitLevel" AND c."stateCode" = ${stateCode} AND c."isActive" = true
            AND (${level} <> 'STATE' AND (p."id" IS NULL OR p."isActive" = false OR p."stateCode" <> c."stateCode"))`;
        levels.push({
          level,
          dataset,
          published: mapped.read,
          expected: mapped.rows.length,
          rejected: mapped.rejected.length,
          duplicates: mapped.duplicates,
          loaded: held.filter((h) => h.isActive).length,
          missing: missing.length,
          outdated: outdated.length,
          extra: extra.length,
          brokenParents: broken,
          matches: missing.length === 0 && outdated.length === 0 && extra.length === 0 && broken === 0,
          samples: { missing: missing.slice(0, 10), outdated: outdated.slice(0, 10), extra: extra.slice(0, 10), rejected: mapped.rejected.slice(0, 10) },
        });
      }
      const villages = await this.prisma.adminUnit.aggregate({ where: { level: 'VILLAGE', stateCode, isActive: true }, _count: { _all: true, blockCode: true, panchayatCode: true } });
      return {
        stateCode,
        stateName: name,
        snapshot: { observedOn: manifest.datasets['states']?.observed_on ?? null, source: manifest.source.name, upstreamUrl: manifest.source.upstream_url ?? null },
        checkedAt: new Date().toISOString(),
        matches: levels.every((l) => l.matches),
        levels,
        villageLinks: { villages: villages._count._all, withBlock: villages._count.blockCode, withGramPanchayat: villages._count.panchayatCode },
      };
    } finally {
      this.reconciling--;
    }
  }

  syncStatus(): StateSyncStatus {
    return this.status;
  }

  /** Starts a sync of one State/UT from the snapshot on disk; progress is read from syncStatus(). */
  async startSync(stateCode: number, actor: AuthenticatedUser): Promise<StateSyncStatus> {
    if (this.status.running) throw new ConflictException(`A sync of ${this.status.stateName} is already running`);
    const name = await this.stateName(stateCode);
    const { dir } = this.manifest();
    this.status = { running: true, stateCode, stateName: name, startedAt: new Date().toISOString(), log: [] };
    await this.prisma.auditLog.create({
      data: { actorId: actor.id, organizationId: actor.organizationId, action: 'LGD_STATE_SYNC_STARTED', entityType: 'AdminUnit', entityId: `STATE:${stateCode}`, newState: { stateCode, snapshotDir: 'server LGD snapshot' } },
    });
    void loadLgdSnapshot(this.prisma, {
      dir,
      stateCodes: [stateCode],
      triggeredById: actor.id,
      log: (l) => {
        this.status.log.push(l);
        this.logger.log(`LGD sync ${name}: ${l}`);
      },
    })
      .then((results) => {
        this.status = { ...this.status, running: false, finishedAt: new Date().toISOString(), results };
      })
      .catch((e: unknown) => {
        this.status = { ...this.status, running: false, finishedAt: new Date().toISOString(), error: e instanceof Error ? e.message : String(e) };
      });
    return this.status;
  }
}
