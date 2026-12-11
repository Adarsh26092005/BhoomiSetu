import { Injectable, NotFoundException } from '@nestjs/common';
import { PossessionStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto, enumValue, pageArgs, paginated, plainNumbers } from '../common/records/record-query.dto';

const PERSON = { select: { id: true, fullName: true, designation: true } } as const;
const DOC = { select: { id: true, title: true, documentNumber: true, verificationStatus: true } } as const;
const LIST_INCLUDE = {
  project: { select: { id: true, code: true, title: true } },
  parcel: { select: { id: true, surveyNumber: true, village: true, district: true, state: true } },
  assignedOfficer: PERSON,
} satisfies Prisma.PossessionRecordInclude;

/** Read-only register of possession records. */
@Injectable()
export class PossessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdiction: JurisdictionService,
  ) {}

  private async scopeWhere(actor: AuthenticatedUser): Promise<Prisma.PossessionRecordWhereInput> {
    const scope = await this.jurisdiction.resolveEffectiveScope(actor);
    return {
      // `is:` is required: inside OR, Prisma treats a bare empty relation filter (`project: {}`,
      // the national scope) as matching nothing, which hid every record from central users.
      OR: [{ project: { is: this.jurisdiction.buildProjectWhere(scope) } }, { assignedOfficerId: scope.userId }],
    };
  }

  async findAll(q: RecordQueryDto, actor: AuthenticatedUser) {
    const { page, limit, skip } = pageArgs(q);
    const and: Prisma.PossessionRecordWhereInput[] = [await this.scopeWhere(actor)];
    if (q.projectId) and.push({ projectId: q.projectId });
    if (q.parcelId) and.push({ parcelId: q.parcelId });
    const countBase = [...and];
    if (q.status) {
      const st = enumValue(PossessionStatus, q.status);
      if (!st) return { ...paginated([], 0, page, limit), statusCounts: {} };
      and.push({ possessionStatus: st });
    }
    if (q.search?.trim()) {
      const s = q.search.trim();
      and.push({
        OR: [
          { noticeReference: { contains: s, mode: 'insensitive' } },
          { certificateId: { contains: s, mode: 'insensitive' } },
          { parcel: { surveyNumber: { contains: s, mode: 'insensitive' } } },
          { parcel: { village: { contains: s, mode: 'insensitive' } } },
        ],
      });
    }
    const where = { AND: and };
    const [total, items, byStatus] = await Promise.all([
      this.prisma.possessionRecord.count({ where }),
      this.prisma.possessionRecord.findMany({ where, skip, take: limit, orderBy: { updatedAt: 'desc' }, include: LIST_INCLUDE }),
      this.prisma.possessionRecord.groupBy({ by: ['possessionStatus'], where: { AND: countBase }, _count: true }),
    ]);
    return {
      ...paginated(plainNumbers(items), total, page, limit),
      statusCounts: Object.fromEntries(byStatus.map((r) => [r.possessionStatus, r._count])),
    };
  }

  async findOne(id: string, actor: AuthenticatedUser) {
    const row = await this.prisma.possessionRecord.findFirst({
      where: { AND: [{ id }, await this.scopeWhere(actor)] },
      include: {
        ...LIST_INCLUDE,
        noticeDocument: DOC,
        certificateDocument: DOC,
        checklistItems: { orderBy: { createdAt: 'asc' } },
        timeline: { include: { actor: PERSON }, orderBy: { timestamp: 'desc' } },
        remarksList: { include: { author: PERSON }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!row) throw new NotFoundException('Possession record not found');
    return plainNumbers(row);
  }
}
