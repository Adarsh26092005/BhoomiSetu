import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AccountType, NotificationType, OwnershipClaimStatus, OwnershipVerificationStatus, ParcelStatus, Prisma, ProjectStatus, UserRole } from '@prisma/client';
import { OwnershipLedgerService } from '../citizen/ownership-ledger.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { validateParcelGeometry } from '../citizen/geometry';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { CreateProjectParcelDto } from './dto/project-land.dto';
import { ProjectReadinessService } from './project-readiness.service';

/** Officers who identify and survey the land a project needs. */
const LAND_ROLES: UserRole[] = [UserRole.SURVEY_OFFICER, UserRole.LAND_ACQUISITION_OFFICER, UserRole.REVENUE_OFFICER];

/** Land can be added while the project is being examined, up to the notification. */
const LAND_STAGES: ProjectStatus[] = [
  ProjectStatus.DRAFT,
  ProjectStatus.SUBMITTED,
  ProjectStatus.UNDER_SCRUTINY,
  ProjectStatus.DOCUMENT_VERIFICATION,
  ProjectStatus.DISTRICT_APPROVAL,
  ProjectStatus.STATE_APPROVAL,
  ProjectStatus.CENTRAL_APPROVAL,
  ProjectStatus.ON_HOLD,
];

const norm = (s: string) => s.trim().toLowerCase();
const isPia = (a: AuthenticatedUser) => a.accountType === AccountType.PIA_USER || a.role === UserRole.PROJECT_IMPLEMENTING_AGENCY;

/** Ray-casting point-in-polygon over every polygon of the area (holes respected). */
function pointInArea(x: number, y: number, area: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown }): boolean {
  const polygons = (area.type === 'Polygon' ? [area.coordinates] : area.coordinates) as number[][][][];
  const inRing = (ring: number[][]) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  return polygons.some((rings) => inRing(rings[0]) && !rings.slice(1).some(inRing));
}
const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

@Injectable()
export class ProjectLandService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdiction: JurisdictionService,
    private readonly readiness: ProjectReadinessService,
    private readonly ledger: OwnershipLedgerService,
  ) {}

  private async scopedProject(id: string, actor: AuthenticatedUser) {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: { assignments: { where: { isActive: true }, select: { userId: true, isActive: true } } },
    });
    const scope = await this.jurisdiction.resolveEffectiveScope(actor);
    if (!project || !this.jurisdiction.canAccessProject(scope, project)) throw new NotFoundException('Project not found');
    return project;
  }

  /**
   * The implementing agency selects the land it needs while its proposal is a draft; afterwards the
   * Survey, Land Acquisition or Revenue officer records and corrects the affected land.
   */
  private assertLandOfficer(actor: AuthenticatedUser, project: { status: ProjectStatus; implementingAgencyOrgId: string }) {
    if (isPia(actor)) {
      if (actor.organizationId !== project.implementingAgencyOrgId) throw new ForbiddenException('Not your agency’s project');
      if (project.status !== ProjectStatus.DRAFT) {
        throw new ConflictException('The agency selects land while the proposal is a draft; after submission the officers record it');
      }
      return;
    }
    if (!LAND_ROLES.includes(actor.role)) {
      throw new ForbiddenException('Affected land is recorded by the Survey Officer, Land Acquisition Officer or Revenue Officer');
    }
    if (!LAND_STAGES.includes(project.status)) {
      throw new ConflictException(`Land cannot be added while the project is ${project.status.replace(/_/g, ' ').toLowerCase()}`);
    }
  }

  private projectDistrict(project: { districts: unknown }, district: string): string {
    const list = Array.isArray(project.districts) ? (project.districts as string[]) : [];
    const match = list.find((d) => norm(d) === norm(district));
    if (!match) throw new BadRequestException(`The parcel must be in a project district (${list.join(', ')})`);
    return match;
  }

  async readinessFor(id: string, target: ProjectStatus, actor: AuthenticatedUser) {
    const project = await this.scopedProject(id, actor);
    const checks = await this.readiness.check(project, target);
    return {
      projectId: project.id,
      from: project.status,
      target,
      ready: checks.every((c) => c.ok || !c.blocking),
      complete: checks.every((c) => c.ok),
      checks,
    };
  }

  /** Register parcels in the project's districts that are not yet part of any project. */
  async registerCandidates(id: string, search: string | undefined, actor: AuthenticatedUser) {
    const project = await this.scopedProject(id, actor);
    const districts = Array.isArray(project.districts) ? (project.districts as string[]) : [];
    const s = search?.trim();
    const rows = await this.prisma.parcel.findMany({
      where: {
        projectId: null,
        isActive: true,
        state: { equals: project.state, mode: 'insensitive' },
        OR: districts.map((d) => ({ district: { equals: d, mode: 'insensitive' as const } })),
        ...(s
          ? { AND: [{ OR: [{ surveyNumber: { contains: s, mode: 'insensitive' as const } }, { village: { contains: s, mode: 'insensitive' as const } }, { recordRefNumber: { contains: s, mode: 'insensitive' as const } }] }] }
          : {}),
      },
      orderBy: [{ village: 'asc' }, { surveyNumber: 'asc' }],
      take: 50,
      select: {
        id: true, surveyNumber: true, village: true, tehsil: true, district: true, areaHectares: true, landType: true,
        recordRefNumber: true, spatialGeometry: true, _count: { select: { parcelLandowners: { where: { isActive: true } } } },
      },
    });
    return rows.map(({ spatialGeometry, _count, areaHectares, ...p }) => ({
      ...p,
      areaHectares: Number(areaHectares),
      hasBoundary: spatialGeometry !== null,
      spatialGeometry,
      ownerCount: _count.parcelLandowners,
    }));
  }

  async createParcel(id: string, dto: CreateProjectParcelDto, actor: AuthenticatedUser) {
    const project = await this.scopedProject(id, actor);
    this.assertLandOfficer(actor, project);
    const district = this.projectDistrict(project, dto.district);
    const geo = validateParcelGeometry(dto.spatialGeometry);
    const owners = dto.owners ?? [];
    if (owners.length) {
      const total = round2(owners.reduce((s, o) => s + o.sharePercent, 0));
      if (Math.abs(total - 100) > 0.01) throw new BadRequestException(`Owner shares must add up to 100% (they add up to ${total}%)`);
    }
    try {
      const parcel = await this.prisma.$transaction(async (tx) => {
        const now = new Date();
        const created = await tx.parcel.create({
          data: {
            surveyNumber: dto.surveyNumber,
            khasraNumber: dto.khasraNumber ?? null,
            projectId: project.id,
            state: project.state,
            district,
            tehsil: dto.tehsil ?? null,
            village: dto.village,
            landType: dto.landType,
            areaHectares: dto.areaHectares,
            status: ParcelStatus.IDENTIFIED,
            recordedById: actor.id,
            recordedAt: now,
            spatialGeometry: geo.geometry as Prisma.InputJsonValue,
            centroidLat: geo.centroid.lat,
            centroidLng: geo.centroid.lng,
            metadata: dto.remarks ? { surveyRemarks: dto.remarks } : Prisma.DbNull,
          },
        });
        for (const o of owners) {
          const landowner = await tx.landowner.create({
            data: { fullName: o.fullName, fatherOrSpouseName: o.fatherOrSpouseName ?? null, aadhaarLast4: o.aadhaarLast4 ?? null, village: dto.village, isVerified: false },
          });
          await tx.parcelLandowner.create({
            data: {
              parcelId: created.id,
              landownerId: landowner.id,
              ownershipPercentage: o.sharePercent,
              eligibleAreaHectares: round4((dto.areaHectares * o.sharePercent) / 100),
              ownershipType: owners.length === 1 ? 'SOLE_OWNER' : 'JOINT_OWNER',
              verificationStatus: OwnershipVerificationStatus.PENDING,
              remarks: 'Recorded during the project survey; to be verified against the land record',
              validFrom: now,
            },
          });
        }
        await this.ledger.append(tx, {
          eventType: 'ACQUISITION_LAND_SELECTED',
          parcelId: created.id,
          entityId: project.id,
          payload: {
            projectId: project.id,
            projectCode: project.code,
            surveyNumber: created.surveyNumber,
            village: created.village,
            district,
            areaHectares: dto.areaHectares.toFixed(4),
            selectedById: actor.id,
            selectedByRole: actor.role,
            centroid: geo.centroid,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            organizationId: actor.organizationId,
            action: 'PROJECT_PARCEL_RECORDED',
            entityType: 'Parcel',
            entityId: created.id,
            newState: { projectId: project.id, surveyNumber: created.surveyNumber, village: created.village, district, owners: owners.length },
          },
        });
        return created;
      });
      const affected = await this.takeInRecordedLand(project, geo.geometry, actor);
      return {
        id: parcel.id,
        surveyNumber: parcel.surveyNumber,
        village: parcel.village,
        district: parcel.district,
        projectId: project.id,
        recordedLandIncluded: affected.linked,
        ownersNotified: affected.notified,
      };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('This project already has a parcel with that survey number');
      }
      throw err;
    }
  }

  /**
   * Land-register parcels lying inside the selected area become part of the project, and their
   * verified owners (citizens) are told their land is proposed for acquisition. Best effort: the
   * selection stands even if this step fails.
   */
  private async takeInRecordedLand(
    project: { id: string; code: string; title: string; state: string; districts: unknown },
    area: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown },
    actor: AuthenticatedUser,
  ): Promise<{ linked: number; notified: number }> {
    try {
      const districts = Array.isArray(project.districts) ? (project.districts as string[]) : [];
      const candidates = await this.prisma.parcel.findMany({
        where: {
          projectId: null,
          isActive: true,
          centroidLat: { not: null },
          state: { equals: project.state, mode: 'insensitive' },
          OR: districts.map((d) => ({ district: { equals: d, mode: 'insensitive' as const } })),
        },
        select: { id: true, surveyNumber: true, village: true, centroidLat: true, centroidLng: true },
      });
      const inside = candidates.filter((p) => pointInArea(Number(p.centroidLng), Number(p.centroidLat), area));
      let linked = 0;
      let notified = 0;
      for (const p of inside) {
        const res = await this.prisma.parcel.updateMany({ where: { id: p.id, projectId: null }, data: { projectId: project.id } }).catch(() => ({ count: 0 }));
        if (res.count !== 1) continue;
        linked++;
        await this.prisma.auditLog.create({
          data: {
            actorId: actor.id,
            organizationId: actor.organizationId,
            action: 'PROJECT_PARCEL_LINKED',
            entityType: 'Parcel',
            entityId: p.id,
            previousState: { projectId: null },
            newState: { projectId: project.id, surveyNumber: p.surveyNumber, village: p.village, via: 'area selection' },
          },
        });
        const claims = await this.prisma.ownershipClaim.findMany({
          where: { parcelId: p.id, status: OwnershipClaimStatus.VERIFIED },
          select: { citizenProfile: { select: { userId: true } } },
        });
        const recipients = [...new Set(claims.map((c) => c.citizenProfile.userId))];
        if (recipients.length) {
          await this.prisma.notification.createMany({
            data: recipients.map((recipientId) => ({
              recipientId,
              type: NotificationType.STATUS_CHANGE,
              title: `Your land is proposed for acquisition: survey ${p.surveyNumber}, ${p.village}`,
              message: `Project ${project.code} (${project.title}) includes your recorded land. You will be informed at each step, including the award and compensation.`,
              entityType: 'PARCEL',
              entityId: p.id,
              linkUrl: '/citizen/my-lands',
            })),
          });
          notified += recipients.length;
        }
      }
      return { linked, notified };
    } catch {
      return { linked: 0, notified: 0 };
    }
  }

  /** Brings a land-register parcel (with its recorded owners) into the project. */
  async linkRegisterParcel(id: string, parcelId: string, actor: AuthenticatedUser) {
    const project = await this.scopedProject(id, actor);
    this.assertLandOfficer(actor, project);
    const parcel = await this.prisma.parcel.findUnique({ where: { id: parcelId } });
    if (!parcel || !parcel.isActive || norm(parcel.state) !== norm(project.state)) throw new NotFoundException('Register parcel not found');
    this.projectDistrict(project, parcel.district);
    if (parcel.projectId) throw new ConflictException('This parcel is already part of a project');
    try {
      await this.prisma.$transaction(async (tx) => {
        const res = await tx.parcel.updateMany({ where: { id: parcel.id, projectId: null }, data: { projectId: project.id } });
        if (res.count !== 1) throw new ConflictException('This parcel was just added to a project');
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            organizationId: actor.organizationId,
            action: 'PROJECT_PARCEL_LINKED',
            entityType: 'Parcel',
            entityId: parcel.id,
            previousState: { projectId: null },
            newState: { projectId: project.id, surveyNumber: parcel.surveyNumber, village: parcel.village, recordRefNumber: parcel.recordRefNumber },
          },
        });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('This project already has a parcel with that survey number');
      }
      throw err;
    }
    return { id: parcel.id, surveyNumber: parcel.surveyNumber, village: parcel.village, district: parcel.district, projectId: project.id };
  }
}
