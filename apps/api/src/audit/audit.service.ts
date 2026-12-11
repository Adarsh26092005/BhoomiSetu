import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { RecordQueryDto, pageArgs, paginated, redactSecrets } from '../common/records/record-query.dto';

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdiction: JurisdictionService,
  ) {}

  /**
   * Central scope: the national log. Everyone else: own + own-organisation
   * actions (see JurisdictionService.buildAuditLogWhere). IP address and user
   * agent are never returned; credential-like keys in snapshots are redacted.
   */
  async findAll(q: RecordQueryDto, actor: AuthenticatedUser) {
    const { page, limit, skip } = pageArgs(q);
    const scope = await this.jurisdiction.resolveEffectiveScope(actor);
    const and: Prisma.AuditLogWhereInput[] = [this.jurisdiction.buildAuditLogWhere(scope)];
    if (q.entityType) and.push({ entityType: { equals: q.entityType, mode: 'insensitive' } });
    if (q.entityId) and.push({ entityId: q.entityId });
    if (q.action) and.push({ action: { equals: q.action, mode: 'insensitive' } });
    if (q.search?.trim()) {
      const s = q.search.trim();
      and.push({
        OR: [
          { action: { contains: s, mode: 'insensitive' } },
          { entityType: { contains: s, mode: 'insensitive' } },
          { entityId: { contains: s, mode: 'insensitive' } },
          { actor: { fullName: { contains: s, mode: 'insensitive' } } },
        ],
      });
    }
    const where = { AND: and };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          organizationId: true,
          previousState: true,
          newState: true,
          correlationId: true,
          createdAt: true,
          actor: { select: { id: true, fullName: true, role: true, designation: true } },
        },
      }),
    ]);
    const items = rows.map((r) => ({
      ...r,
      previousState: redactSecrets(r.previousState),
      newState: redactSecrets(r.newState),
    }));
    return { ...paginated(items, total, page, limit), scope: scope.isCentral ? 'NATIONAL' : 'OWN_AND_ORGANIZATION' };
  }
}
