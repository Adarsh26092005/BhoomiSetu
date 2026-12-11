import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RAndRStatus } from '@prisma/client';
import { canViewLandownerIdentity } from '../common/privacy/landowner-privacy';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto, enumValue, pageArgs, paginated, plainNumbers } from '../common/records/record-query.dto';

const LIST_INCLUDE = {
  project: { select: { id: true, code: true, title: true, state: true, districts: true } },
  _count: { select: { affectedHouseholds: true, entitlements: true, benefits: true } },
} satisfies Prisma.RAndRCaseInclude;

/** Read-only register of rehabilitation & resettlement cases. */
@Injectable()
export class RehabilitationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdiction: JurisdictionService,
  ) {}

  private async scopeWhere(actor: AuthenticatedUser): Promise<Prisma.RAndRCaseWhereInput> {
    const scope = await this.jurisdiction.resolveEffectiveScope(actor);
    return { project: this.jurisdiction.buildProjectWhere(scope) };
  }

  async findAll(q: RecordQueryDto, actor: AuthenticatedUser) {
    const { page, limit, skip } = pageArgs(q);
    const and: Prisma.RAndRCaseWhereInput[] = [await this.scopeWhere(actor)];
    if (q.projectId) and.push({ projectId: q.projectId });
    if (q.status) {
      const st = enumValue(RAndRStatus, q.status);
      if (!st) return paginated([], 0, page, limit);
      and.push({ status: st });
    }
    if (q.search?.trim()) and.push({ caseNumber: { contains: q.search.trim(), mode: 'insensitive' } });
    const where = { AND: and };
    const [total, items] = await Promise.all([
      this.prisma.rAndRCase.count({ where }),
      this.prisma.rAndRCase.findMany({ where, skip, take: limit, orderBy: { updatedAt: 'desc' }, include: LIST_INCLUDE }),
    ]);
    return paginated(plainNumbers(items), total, page, limit);
  }

  async findOne(id: string, actor: AuthenticatedUser) {
    const row = await this.prisma.rAndRCase.findFirst({
      where: { AND: [{ id }, await this.scopeWhere(actor)] },
      include: {
        ...LIST_INCLUDE,
        affectedHouseholds: {
          include: { parcel: { select: { id: true, surveyNumber: true, village: true } } },
          orderBy: { createdAt: 'asc' },
        },
        entitlements: { orderBy: { createdAt: 'asc' } },
        benefits: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!row) throw new NotFoundException('R&R case not found');
    if (!canViewLandownerIdentity(actor)) {
      row.affectedHouseholds = row.affectedHouseholds.map((h) => ({
        ...h,
        headOfHouseholdName: null,
        metadata: null,
      })) as typeof row.affectedHouseholds;
    }
    return plainNumbers(row);
  }
}
