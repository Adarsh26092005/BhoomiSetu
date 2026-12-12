import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CaseStatusOpen,
  LISTING_OPEN_STATUSES,
} from './citizen-status';
import { OwnershipVerificationStatus, ParcelStatus, Prisma, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { CitizenJurisdictionService } from './citizen-jurisdiction.service';
import { canonicalizeResidence } from './citizen-registration.service';
import {
  CorrectRegisterParcelDto,
  CreateRegisterParcelDto,
  RecordEncumbranceDto,
  RegisterQueryDto,
  ReleaseEncumbranceDto,
} from './dto/land-register.dto';
import { validateParcelGeometry } from './geometry';
import { OwnershipLedgerService } from './ownership-ledger.service';

/** The land register is kept by the revenue department (plan decision D2). */
export const REGISTER_KEEPER_ROLE = UserRole.REVENUE_OFFICER;

const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

@Injectable()
export class LandRegisterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdiction: CitizenJurisdictionService,
    private readonly jurisdictionService: JurisdictionService,
    private readonly ledger: OwnershipLedgerService,
  ) {}

  /** The acting officer must keep the register and cover the parcel's location. */
  private async assertKeeperFor(actor: AuthenticatedUser, location: { state: string; district: string }) {
    if (actor.role !== REGISTER_KEEPER_ROLE) {
      throw new ForbiddenException('Only a Revenue Officer can record or correct the land register');
    }
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    if (scope.isCentral || !this.jurisdiction.isLocationInScope(scope, location)) {
      throw new ForbiddenException('This land is outside your jurisdiction');
    }
  }

  /** Any parcel (register or acquisition) the actor's jurisdiction covers, else not found. */
  private async loadScopedParcel(id: string, actor: AuthenticatedUser) {
    const parcel = await this.prisma.parcel.findUnique({ where: { id } });
    if (!parcel) throw new NotFoundException('Parcel not found');
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    if (!this.jurisdiction.isLocationInScope(scope, parcel)) throw new NotFoundException('Parcel not found');
    return parcel;
  }

  // ---------------------------------------------------------------------------
  // Register parcels
  // ---------------------------------------------------------------------------

  async create(dto: CreateRegisterParcelDto, actor: AuthenticatedUser) {
    const location = canonicalizeResidence(dto.state, dto.district);
    await this.assertKeeperFor(actor, location);

    const shareTotal = round2(dto.owners.reduce((s, o) => s + o.sharePercent, 0));
    if (Math.abs(shareTotal - 100) > 0.01) {
      throw new BadRequestException(`Owner shares must add up to 100% (they add up to ${shareTotal}%)`);
    }
    const geo = dto.spatialGeometry ? validateParcelGeometry(dto.spatialGeometry) : null;

    try {
      const parcel = await this.prisma.$transaction(async (tx) => {
        const now = new Date();
        const created = await tx.parcel.create({
          data: {
            surveyNumber: dto.surveyNumber,
            khasraNumber: dto.khasraNumber ?? null,
            ulpin: dto.ulpin ?? null,
            projectId: null,
            state: location.state,
            district: location.district,
            tehsil: dto.tehsil ?? null,
            village: dto.village,
            landType: dto.landType,
            areaHectares: dto.areaHectares,
            status: ParcelStatus.VERIFIED,
            recordSource: dto.recordSource,
            recordRefNumber: dto.recordRefNumber,
            recordedById: actor.id,
            recordedAt: now,
            spatialGeometry: geo ? (geo.geometry as Prisma.InputJsonValue) : Prisma.DbNull,
            centroidLat: geo?.centroid.lat ?? null,
            centroidLng: geo?.centroid.lng ?? null,
            metadata: dto.remarks ? { registerRemarks: dto.remarks } : Prisma.DbNull,
          },
        });

        const owners: { landownerId: string; sharePercent: number; areaHectares: number }[] = [];
        for (const o of dto.owners) {
          const landowner = await tx.landowner.create({
            data: {
              fullName: o.fullName,
              fatherOrSpouseName: o.fatherOrSpouseName ?? null,
              aadhaarLast4: o.aadhaarLast4 ?? null,
              village: dto.village,
              isVerified: true,
            },
          });
          const area = round4((dto.areaHectares * o.sharePercent) / 100);
          await tx.parcelLandowner.create({
            data: {
              parcelId: created.id,
              landownerId: landowner.id,
              ownershipPercentage: o.sharePercent,
              eligibleAreaHectares: area,
              ownershipType: dto.owners.length === 1 ? 'SOLE_OWNER' : 'JOINT_OWNER',
              verificationStatus: OwnershipVerificationStatus.VERIFIED,
              remarks: `Recorded from ${dto.recordSource} ${dto.recordRefNumber}`,
              validFrom: now,
            },
          });
          owners.push({ landownerId: landowner.id, sharePercent: o.sharePercent, areaHectares: area });
        }

        await this.ledger.append(tx, {
          eventType: 'PARCEL_RECORDED',
          parcelId: created.id,
          entityId: created.id,
          payload: {
            parcelId: created.id,
            surveyNumber: created.surveyNumber,
            ulpin: created.ulpin,
            state: created.state,
            district: created.district,
            tehsil: created.tehsil,
            village: created.village,
            areaHectares: dto.areaHectares.toFixed(4),
            recordSource: dto.recordSource,
            recordRefNumber: dto.recordRefNumber,
            hasBoundary: !!geo,
            owners,
            recordedById: actor.id,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            organizationId: actor.organizationId,
            action: 'REGISTER_PARCEL_RECORDED',
            entityType: 'Parcel',
            entityId: created.id,
            newState: { surveyNumber: created.surveyNumber, village: created.village, district: created.district, owners: owners.length },
          },
        });
        return created;
      });
      return this.getDetail(parcel.id, actor);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException(
          'This land is already in the register (same ULPIN, or same survey number in the same village, tehsil and district)',
        );
      }
      throw err;
    }
  }

  async correct(id: string, dto: CorrectRegisterParcelDto, actor: AuthenticatedUser) {
    const parcel = await this.loadScopedParcel(id, actor);
    if (parcel.projectId) {
      throw new BadRequestException('Parcels under an acquisition project are corrected in the acquisition module');
    }
    await this.assertKeeperFor(actor, parcel);
    await this.assertNoOpenTransaction(parcel.id);

    const changes: Prisma.ParcelUpdateInput = {};
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    const set = (key: string, value: unknown, prev: unknown) => {
      if (value === undefined) return;
      (changes as Record<string, unknown>)[key] = value;
      before[key] = prev;
      after[key] = value;
    };
    set('khasraNumber', dto.khasraNumber, parcel.khasraNumber);
    set('ulpin', dto.ulpin, parcel.ulpin);
    set('landType', dto.landType, parcel.landType);
    set('recordSource', dto.recordSource, parcel.recordSource);
    set('recordRefNumber', dto.recordRefNumber, parcel.recordRefNumber);
    if (dto.areaHectares !== undefined) set('areaHectares', dto.areaHectares, parcel.areaHectares.toString());
    if (dto.spatialGeometry) {
      const geo = validateParcelGeometry(dto.spatialGeometry);
      changes.spatialGeometry = geo.geometry as Prisma.InputJsonValue;
      changes.centroidLat = geo.centroid.lat;
      changes.centroidLng = geo.centroid.lng;
      before.boundary = parcel.spatialGeometry ? 'replaced' : 'none';
      after.boundary = 'recorded';
    }
    if (Object.keys(after).length === 0) throw new BadRequestException('Nothing to correct');

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.parcel.update({ where: { id: parcel.id }, data: changes });
        if (dto.areaHectares !== undefined) {
          // Keep each active owner's area consistent with their share of the corrected area.
          const rows = await tx.parcelLandowner.findMany({ where: { parcelId: parcel.id, isActive: true } });
          for (const r of rows) {
            await tx.parcelLandowner.update({
              where: { id: r.id },
              data: { eligibleAreaHectares: round4((dto.areaHectares * Number(r.ownershipPercentage)) / 100) },
            });
          }
        }
        await this.ledger.append(tx, {
          eventType: 'PARCEL_CORRECTED',
          parcelId: parcel.id,
          entityId: parcel.id,
          payload: { parcelId: parcel.id, changed: Object.keys(after), after: { ...after, ...(after.boundary ? { boundary: 'recorded' } : {}) }, correctedById: actor.id },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            organizationId: actor.organizationId,
            action: 'REGISTER_PARCEL_CORRECTED',
            entityType: 'Parcel',
            entityId: parcel.id,
            previousState: before as Prisma.InputJsonValue,
            newState: { ...after, remarks: dto.remarks } as Prisma.InputJsonValue,
          },
        });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Another parcel already has this ULPIN');
      }
      throw err;
    }
    return this.getDetail(parcel.id, actor);
  }

  async list(query: RegisterQueryDto, actor: AuthenticatedUser) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    const location = this.jurisdiction.buildLocationWhere(scope);
    if (!location) return { items: [], total: 0, page, limit, totalPages: 0 };
    const and: Prisma.ParcelWhereInput[] = [{ projectId: null }, location];
    if (query.district) and.push({ district: { equals: query.district, mode: 'insensitive' } });
    if (query.search) {
      and.push({
        OR: [
          { surveyNumber: { contains: query.search, mode: 'insensitive' } },
          { village: { contains: query.search, mode: 'insensitive' } },
          { ulpin: { contains: query.search, mode: 'insensitive' } },
          { recordRefNumber: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }
    const where: Prisma.ParcelWhereInput = { AND: and };
    const [total, items] = await Promise.all([
      this.prisma.parcel.count({ where }),
      this.prisma.parcel.findMany({
        where,
        orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: {
            select: {
              parcelLandowners: { where: { isActive: true } },
              encumbrances: { where: { isActive: true } },
            },
          },
        },
      }),
    ]);
    return {
      items: items.map((p) => ({
        id: p.id,
        surveyNumber: p.surveyNumber,
        ulpin: p.ulpin,
        village: p.village,
        tehsil: p.tehsil,
        district: p.district,
        state: p.state,
        landType: p.landType,
        areaHectares: Number(p.areaHectares),
        recordSource: p.recordSource,
        recordRefNumber: p.recordRefNumber,
        hasBoundary: !!p.spatialGeometry,
        ownerCount: p._count.parcelLandowners,
        activeEncumbrances: p._count.encumbrances,
        recordedAt: p.recordedAt,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getDetail(id: string, actor: AuthenticatedUser) {
    const parcel = await this.loadScopedParcel(id, actor);
    const [rows, encumbrances, openClaims, project, recordedBy, ledger] = await Promise.all([
      this.prisma.parcelLandowner.findMany({
        where: { parcelId: id },
        orderBy: [{ isActive: 'desc' }, { validFrom: 'asc' }],
        include: {
          landowner: {
            include: { citizenLinks: { where: { status: 'ACTIVE' }, select: { id: true } } },
          },
        },
      }),
      this.prisma.parcelEncumbrance.findMany({
        where: { parcelId: id },
        orderBy: [{ isActive: 'desc' }, { recordedAt: 'desc' }],
        include: { recordedBy: { select: { fullName: true } }, releasedBy: { select: { fullName: true } } },
      }),
      this.prisma.ownershipClaim.count({ where: { parcelId: id, status: { in: ['PENDING', 'NEEDS_INFO'] } } }),
      parcel.projectId
        ? this.prisma.project.findUnique({ where: { id: parcel.projectId }, select: { id: true, code: true, title: true, status: true } })
        : null,
      parcel.recordedById ? this.prisma.user.findUnique({ where: { id: parcel.recordedById }, select: { fullName: true } }) : null,
      this.ledger.historyForParcel(id),
    ]);
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    const canKeep = actor.role === REGISTER_KEEPER_ROLE && !scope.isCentral && this.jurisdiction.isLocationInScope(scope, parcel);
    const mapOwner = (r: (typeof rows)[number]) => ({
      id: r.id,
      landownerId: r.landownerId,
      fullName: r.landowner.fullName,
      fatherOrSpouseName: r.landowner.fatherOrSpouseName,
      aadhaarLast4: r.landowner.aadhaarLast4,
      sharePercent: Number(r.ownershipPercentage),
      areaHectares: Number(r.eligibleAreaHectares),
      verificationStatus: r.verificationStatus,
      linkedToCitizen: r.landowner.citizenLinks.length > 0,
      validFrom: r.validFrom,
      validTo: r.validTo,
    });
    return {
      id: parcel.id,
      surveyNumber: parcel.surveyNumber,
      khasraNumber: parcel.khasraNumber,
      ulpin: parcel.ulpin,
      village: parcel.village,
      tehsil: parcel.tehsil,
      district: parcel.district,
      state: parcel.state,
      landType: parcel.landType,
      areaHectares: Number(parcel.areaHectares),
      status: parcel.status,
      recordSource: parcel.recordSource,
      recordRefNumber: parcel.recordRefNumber,
      recordedBy: recordedBy?.fullName ?? null,
      recordedAt: parcel.recordedAt,
      spatialGeometry: parcel.spatialGeometry,
      centroid: parcel.centroidLat && parcel.centroidLng ? { lat: Number(parcel.centroidLat), lng: Number(parcel.centroidLng) } : null,
      project,
      isRegisterParcel: !parcel.projectId,
      owners: rows.filter((r) => r.isActive).map(mapOwner),
      ownershipHistory: rows.filter((r) => !r.isActive).map(mapOwner),
      encumbrances: encumbrances.map((e) => ({
        id: e.id,
        type: e.type,
        holder: e.holder,
        referenceNumber: e.referenceNumber,
        description: e.description,
        isActive: e.isActive,
        recordedBy: e.recordedBy.fullName,
        recordedAt: e.recordedAt,
        releasedBy: e.releasedBy?.fullName ?? null,
        releasedAt: e.releasedAt,
        releaseRemarks: e.releaseRemarks,
      })),
      openClaims,
      ledger,
      canCorrect: canKeep && !parcel.projectId,
      canManageEncumbrances: canKeep,
    };
  }

  // ---------------------------------------------------------------------------
  // Encumbrances (mortgages, liens, court stays, government restrictions)
  // ---------------------------------------------------------------------------

  async recordEncumbrance(parcelId: string, dto: RecordEncumbranceDto, actor: AuthenticatedUser) {
    const parcel = await this.loadScopedParcel(parcelId, actor);
    await this.assertKeeperFor(actor, parcel);
    const created = await this.prisma.$transaction(async (tx) => {
      const e = await tx.parcelEncumbrance.create({
        data: {
          parcelId: parcel.id,
          type: dto.type,
          holder: dto.holder ?? null,
          referenceNumber: dto.referenceNumber,
          description: dto.description ?? null,
          recordedById: actor.id,
        },
      });
      await this.ledger.append(tx, {
        eventType: 'ENCUMBRANCE_RECORDED',
        parcelId: parcel.id,
        entityId: e.id,
        payload: { encumbranceId: e.id, parcelId: parcel.id, type: e.type, referenceNumber: e.referenceNumber, recordedById: actor.id },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          organizationId: actor.organizationId,
          action: 'ENCUMBRANCE_RECORDED',
          entityType: 'ParcelEncumbrance',
          entityId: e.id,
          newState: { parcelId: parcel.id, type: e.type, holder: e.holder, referenceNumber: e.referenceNumber },
        },
      });
      return e;
    });
    return created;
  }

  async releaseEncumbrance(encumbranceId: string, dto: ReleaseEncumbranceDto, actor: AuthenticatedUser) {
    const enc = await this.prisma.parcelEncumbrance.findUnique({ where: { id: encumbranceId } });
    if (!enc) throw new NotFoundException('Encumbrance not found');
    const parcel = await this.loadScopedParcel(enc.parcelId, actor);
    await this.assertKeeperFor(actor, parcel);
    if (!enc.isActive) throw new BadRequestException('This encumbrance has already been released');
    return this.prisma.$transaction(async (tx) => {
      const res = await tx.parcelEncumbrance.updateMany({
        where: { id: enc.id, isActive: true },
        data: { isActive: false, releasedById: actor.id, releasedAt: new Date(), releaseRemarks: dto.remarks },
      });
      if (res.count !== 1) throw new ConflictException('The encumbrance changed; reload and try again');
      await this.ledger.append(tx, {
        eventType: 'ENCUMBRANCE_RELEASED',
        parcelId: parcel.id,
        entityId: enc.id,
        payload: { encumbranceId: enc.id, parcelId: parcel.id, releasedById: actor.id },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          organizationId: actor.organizationId,
          action: 'ENCUMBRANCE_RELEASED',
          entityType: 'ParcelEncumbrance',
          entityId: enc.id,
          previousState: { isActive: true },
          newState: { isActive: false, remarks: dto.remarks },
        },
      });
      return tx.parcelEncumbrance.findUniqueOrThrow({ where: { id: enc.id } });
    });
  }

  /** Register facts must not change under an open listing or transaction. */
  private async assertNoOpenTransaction(parcelId: string) {
    const [listings, cases] = await Promise.all([
      this.prisma.landListing.count({ where: { parcelId, status: { in: LISTING_OPEN_STATUSES } } }),
      this.prisma.landTransactionCase.count({ where: { parcelId, status: { in: CaseStatusOpen } } }),
    ]);
    if (listings + cases > 0) {
      throw new ConflictException('This land has an open sale listing or transaction; it cannot be corrected now');
    }
  }
}
