import { Injectable, NotFoundException } from '@nestjs/common';
import { CompensationAssessmentStatus, CompensationPaymentStatus, Prisma } from '@prisma/client';
import { canViewLandownerIdentity, maskedOwnerLabel } from '../common/privacy/landowner-privacy';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto, enumValue, pageArgs, paginated, plainNumbers } from '../common/records/record-query.dto';

const PERSON = { select: { id: true, fullName: true, designation: true } } as const;
const LIST_INCLUDE = {
  project: { select: { id: true, code: true, title: true } },
  parcel: { select: { id: true, surveyNumber: true, village: true, district: true, state: true } },
  assessingOfficer: PERSON,
  _count: { select: { entitlements: true, transactions: true } },
} satisfies Prisma.CompensationAssessmentInclude;

/** Read-only register of compensation assessments. No payment is created here. */
@Injectable()
export class CompensationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdiction: JurisdictionService,
  ) {}

  private async scopeWhere(actor: AuthenticatedUser): Promise<Prisma.CompensationAssessmentWhereInput> {
    const scope = await this.jurisdiction.resolveEffectiveScope(actor);
    return { project: this.jurisdiction.buildProjectWhere(scope) };
  }

  async findAll(q: RecordQueryDto, actor: AuthenticatedUser) {
    const { page, limit, skip } = pageArgs(q);
    const and: Prisma.CompensationAssessmentWhereInput[] = [await this.scopeWhere(actor)];
    if (q.projectId) and.push({ projectId: q.projectId });
    if (q.parcelId) and.push({ parcelId: q.parcelId });
    const countBase = [...and];
    if (q.status) {
      const a = enumValue(CompensationAssessmentStatus, q.status);
      const p = enumValue(CompensationPaymentStatus, q.status);
      if (!a && !p) return { ...paginated([], 0, page, limit), totals: null };
      and.push({ OR: [...(a ? [{ assessmentStatus: a }] : []), ...(p ? [{ paymentStatus: p }] : [])] });
    }
    if (q.search?.trim()) {
      const s = q.search.trim();
      and.push({
        OR: [
          { assessmentNumber: { contains: s, mode: 'insensitive' } },
          { awardId: { contains: s, mode: 'insensitive' } },
          { parcel: { surveyNumber: { contains: s, mode: 'insensitive' } } },
          { parcel: { village: { contains: s, mode: 'insensitive' } } },
        ],
      });
    }
    const where = { AND: and };
    const [total, items, sums] = await Promise.all([
      this.prisma.compensationAssessment.count({ where }),
      this.prisma.compensationAssessment.findMany({ where, skip, take: limit, orderBy: { updatedAt: 'desc' }, include: LIST_INCLUDE }),
      this.prisma.compensationAssessment.aggregate({
        where: { AND: countBase },
        _count: true,
        _sum: { totalAssessedAmountInr: true, totalPayableAmountInr: true, amountDisbursedInr: true, amountPendingInr: true },
      }),
    ]);
    return {
      ...paginated(plainNumbers(items), total, page, limit),
      totals: plainNumbers({ count: sums._count, ...sums._sum }),
    };
  }

  async findOne(id: string, actor: AuthenticatedUser) {
    const row = await this.prisma.compensationAssessment.findFirst({
      where: { AND: [{ id }, await this.scopeWhere(actor)] },
      include: {
        ...LIST_INCLUDE,
        entitlements: {
          include: { landowner: { select: { id: true, fullName: true, fatherOrSpouseName: true } } },
          orderBy: { createdAt: 'asc' },
        },
        transactions: { include: { recordedBy: PERSON }, orderBy: { transactedAt: 'desc' } },
      },
    });
    if (!row) throw new NotFoundException('Compensation assessment not found');
    if (!canViewLandownerIdentity(actor)) {
      // Agencies see amounts and statuses, never who the owners are or how they are paid.
      row.entitlements = row.entitlements.map((e, i) => ({
        ...e,
        bankReferenceMasked: null,
        remarks: null,
        landowner: e.landowner ? { id: e.landowner.id, fullName: maskedOwnerLabel(i), fatherOrSpouseName: null } : null,
      })) as typeof row.entitlements;
      row.transactions = row.transactions.map((t) => ({ ...t, remarks: null })) as typeof row.transactions;
    }
    return plainNumbers(row);
  }
}
