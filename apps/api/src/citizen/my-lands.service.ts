import { Injectable, NotFoundException } from '@nestjs/common';
import { CitizenLinkStatus } from '@prisma/client';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../database/prisma.service';
import { PrivateStorageService } from '../storage/private-storage.service';
import { OwnershipClaimsService } from './ownership-claims.service';

/**
 * "My Lands": what the official register says the signed-in citizen owns. Land appears here only
 * through an officer-verified link between the citizen and a recorded owner; nothing here can be
 * edited by the citizen.
 */
@Injectable()
export class MyLandsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly claims: OwnershipClaimsService,
    private readonly storage: PrivateStorageService,
  ) {}

  private async linkedLandownerIds(actor: AuthenticatedUser) {
    const profile = await this.claims.requireVerifiedCitizen(actor);
    const links = await this.prisma.citizenLandownerLink.findMany({
      where: { citizenProfileId: profile.id, status: CitizenLinkStatus.ACTIVE },
      select: { landownerId: true },
    });
    return { profile, landownerIds: links.map((l) => l.landownerId) };
  }

  async list(actor: AuthenticatedUser) {
    const { landownerIds } = await this.linkedLandownerIds(actor);
    if (landownerIds.length === 0) return { items: [], formerHoldings: [] };
    const rows = await this.prisma.parcelLandowner.findMany({
      where: { landownerId: { in: landownerIds } },
      orderBy: [{ isActive: 'desc' }, { validFrom: 'desc' }],
      include: {
        parcel: {
          include: {
            project: { select: { code: true, title: true, status: true } },
            _count: { select: { encumbrances: { where: { isActive: true } }, parcelLandowners: { where: { isActive: true } } } },
          },
        },
      },
    });
    const map = (r: (typeof rows)[number]) => ({
      parcelId: r.parcelId,
      surveyNumber: r.parcel.surveyNumber,
      ulpin: r.parcel.ulpin,
      village: r.parcel.village,
      tehsil: r.parcel.tehsil,
      district: r.parcel.district,
      state: r.parcel.state,
      landType: r.parcel.landType,
      parcelAreaHectares: Number(r.parcel.areaHectares),
      sharePercent: Number(r.ownershipPercentage),
      shareAreaHectares: Number(r.eligibleAreaHectares),
      ownerCount: r.parcel._count.parcelLandowners,
      activeEncumbrances: r.parcel._count.encumbrances,
      underAcquisition: r.parcel.project ? { code: r.parcel.project.code, title: r.parcel.project.title, status: r.parcel.project.status } : null,
      hasBoundary: !!r.parcel.spatialGeometry,
      validFrom: r.validFrom,
      validTo: r.validTo,
    });
    return {
      items: rows.filter((r) => r.isActive).map(map),
      formerHoldings: rows.filter((r) => !r.isActive).map(map),
    };
  }

  async get(parcelId: string, actor: AuthenticatedUser) {
    const { landownerIds } = await this.linkedLandownerIds(actor);
    const mine = await this.prisma.parcelLandowner.findMany({
      where: { parcelId, landownerId: { in: landownerIds } },
      orderBy: { validFrom: 'asc' },
    });
    if (mine.length === 0) throw new NotFoundException('This land is not in your account');
    const [parcel, coOwners, encumbrances] = await Promise.all([
      this.prisma.parcel.findUniqueOrThrow({
        where: { id: parcelId },
        include: { project: { select: { code: true, title: true, status: true } } },
      }),
      this.prisma.parcelLandowner.findMany({
        where: { parcelId, isActive: true },
        orderBy: [{ ownershipPercentage: 'desc' }, { landowner: { fullName: 'asc' } }],
        include: { landowner: { select: { fullName: true } } },
      }),
      this.prisma.parcelEncumbrance.findMany({
        where: { parcelId, isActive: true },
        orderBy: { recordedAt: 'desc' },
        select: { id: true, type: true, holder: true, referenceNumber: true, description: true, recordedAt: true },
      }),
    ]);
    const current = mine.find((r) => r.isActive) ?? null;
    return {
      parcelId: parcel.id,
      surveyNumber: parcel.surveyNumber,
      khasraNumber: parcel.khasraNumber,
      ulpin: parcel.ulpin,
      village: parcel.village,
      tehsil: parcel.tehsil,
      district: parcel.district,
      state: parcel.state,
      landType: parcel.landType,
      areaHectares: Number(parcel.areaHectares),
      recordSource: parcel.recordSource,
      recordRefNumber: parcel.recordRefNumber,
      recordedAt: parcel.recordedAt,
      // Only a boundary recorded by an officer is shown; none is drawn when there is none.
      spatialGeometry: parcel.spatialGeometry,
      centroid: parcel.centroidLat && parcel.centroidLng ? { lat: Number(parcel.centroidLat), lng: Number(parcel.centroidLng) } : null,
      underAcquisition: parcel.project ? { code: parcel.project.code, title: parcel.project.title, status: parcel.project.status } : null,
      isCurrentOwner: !!current,
      myShare: current
        ? { sharePercent: Number(current.ownershipPercentage), areaHectares: Number(current.eligibleAreaHectares), since: current.validFrom }
        : null,
      myHistory: mine.map((r) => ({
        sharePercent: Number(r.ownershipPercentage),
        areaHectares: Number(r.eligibleAreaHectares),
        validFrom: r.validFrom,
        validTo: r.validTo,
        isActive: r.isActive,
      })),
      // Co-owners: names and shares only, as on a public record of rights.
      owners: coOwners.map((o) => ({
        fullName: o.landowner.fullName,
        sharePercent: Number(o.ownershipPercentage),
        isYou: landownerIds.includes(o.landownerId),
      })),
      encumbrances: encumbrances,
    };
  }

  /** Downloads a document the citizen uploaded (identity proof, claim evidence, ...). */
  async getOwnDocument(documentId: string, actor: AuthenticatedUser) {
    const doc = await this.prisma.citizenDocument.findFirst({ where: { id: documentId, uploadedById: actor.id } });
    if (!doc) throw new NotFoundException('Document not found');
    const content = await this.storage.get(doc.storageKey);
    return { fileName: doc.fileName, mimeType: doc.mimeType, content };
  }
}
