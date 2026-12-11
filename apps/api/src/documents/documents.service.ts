import { Injectable, NotFoundException } from '@nestjs/common';
import { DocumentCategory, DocumentVerificationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto, enumValue, pageArgs, paginated, redactSecrets } from '../common/records/record-query.dto';

const PERSON = { select: { id: true, fullName: true, designation: true } } as const;

/** Fields safe to return. Storage provider/bucket/key are never exposed. */
const DOCUMENT_SELECT = {
  id: true,
  documentNumber: true,
  title: true,
  category: true,
  fileName: true,
  fileType: true,
  fileSizeKb: true,
  mimeType: true,
  checksumSha256: true,
  currentVersion: true,
  isConfidential: true,
  isInternalOnly: true,
  verificationStatus: true,
  verifiedAt: true,
  remarks: true,
  metadata: true,
  createdAt: true,
  updatedAt: true,
  project: { select: { id: true, code: true, title: true } },
  parcel: { select: { id: true, surveyNumber: true, village: true, district: true } },
  uploadedBy: PERSON,
  verifiedBy: PERSON,
  _count: { select: { versions: true } },
} satisfies Prisma.DocumentSelect;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdiction: JurisdictionService,
  ) {}

  private async scopeWhere(actor: AuthenticatedUser): Promise<Prisma.DocumentWhereInput> {
    const scope = await this.jurisdiction.resolveEffectiveScope(actor);
    const where: Prisma.DocumentWhereInput = {
      isActive: true,
      project: this.jurisdiction.buildProjectWhere(scope),
    };
    // Implementing agencies never see records marked internal to government.
    if (scope.isProjectRestricted) where.isInternalOnly = false;
    return where;
  }

  async findAll(q: RecordQueryDto, actor: AuthenticatedUser) {
    const { page, limit, skip } = pageArgs(q);
    const and: Prisma.DocumentWhereInput[] = [await this.scopeWhere(actor)];
    if (q.projectId) and.push({ projectId: q.projectId });
    if (q.parcelId) and.push({ parcelId: q.parcelId });
    // Status tiles count the whole (scoped, project/parcel-filtered) register.
    const countBase = [...and];
    const status = enumValue(DocumentVerificationStatus, q.status);
    const category = enumValue(DocumentCategory, q.category);
    // An unknown enum value matches nothing (instead of a 500 from Prisma).
    if ((q.status && !status) || (q.category && !category)) return paginated([], 0, page, limit);
    if (status) and.push({ verificationStatus: status });
    if (category) and.push({ category });
    if (q.search?.trim()) {
      const s = q.search.trim();
      and.push({
        OR: [
          { title: { contains: s, mode: 'insensitive' } },
          { documentNumber: { contains: s, mode: 'insensitive' } },
          { fileName: { contains: s, mode: 'insensitive' } },
        ],
      });
    }
    const where = { AND: and };
    const [total, items, byStatus] = await Promise.all([
      this.prisma.document.count({ where }),
      this.prisma.document.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' }, select: DOCUMENT_SELECT }),
      this.prisma.document.groupBy({ by: ['verificationStatus'], where: { AND: countBase }, _count: true }),
    ]);
    return {
      ...paginated(items, total, page, limit),
      statusCounts: Object.fromEntries(byStatus.map((r) => [r.verificationStatus, r._count])),
    };
  }

  async findOne(id: string, actor: AuthenticatedUser) {
    const doc = await this.prisma.document.findFirst({
      where: { AND: [{ id }, await this.scopeWhere(actor)] },
      select: {
        ...DOCUMENT_SELECT,
        versions: {
          orderBy: { versionNumber: 'desc' },
          select: {
            id: true,
            versionNumber: true,
            fileName: true,
            fileSizeKb: true,
            mimeType: true,
            checksumSha256: true,
            verificationStatus: true,
            remarks: true,
            createdAt: true,
            uploadedBy: PERSON,
          },
        },
        activities: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, action: true, remarks: true, createdAt: true, actor: PERSON },
        },
      },
    });
    // Out-of-scope and non-existent look identical (no existence leak).
    if (!doc) throw new NotFoundException('Document not found');
    return { ...doc, metadata: redactSecrets(doc.metadata) };
  }
}
