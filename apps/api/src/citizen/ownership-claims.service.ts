import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CitizenDocumentContext,
  CitizenLinkStatus,
  CitizenProfileStatus,
  NotificationType,
  OwnershipClaimStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { randomBytes, randomUUID } from 'crypto';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { UploadedFileLike, validateCitizenDocument } from '../storage/file-validation';
import { PrivateStorageService } from '../storage/private-storage.service';
import { CitizenJurisdictionService } from './citizen-jurisdiction.service';
import { canonicalizeResidence } from './citizen-registration.service';
import { ClaimDecision, ClaimDecisionDto, ClaimQueryDto, FileOwnershipClaimDto } from './dto/ownership-claim.dto';
import { REGISTER_KEEPER_ROLE } from './land-register.service';
import { OwnershipLedgerService } from './ownership-ledger.service';

const OPEN: OwnershipClaimStatus[] = [OwnershipClaimStatus.PENDING, OwnershipClaimStatus.NEEDS_INFO];
const ROUTING_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.STATE_OFFICER, UserRole.DISTRICT_OFFICER];

function newClaimNumber() {
  return `OC-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;
}

const parcelSummarySelect = {
  id: true,
  surveyNumber: true,
  ulpin: true,
  village: true,
  tehsil: true,
  district: true,
  state: true,
  landType: true,
  areaHectares: true,
  projectId: true,
} satisfies Prisma.ParcelSelect;

/**
 * Ownership claims: the only way land reaches a citizen's account. The citizen names the parcel and
 * uploads evidence; the Revenue Officer of the parcel's jurisdiction matches the claimant to an owner
 * already recorded in the register. A citizen can never pick, create or edit an owner record.
 */
@Injectable()
export class OwnershipClaimsService {
  private readonly logger = new Logger(OwnershipClaimsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdiction: CitizenJurisdictionService,
    private readonly jurisdictionService: JurisdictionService,
    private readonly storage: PrivateStorageService,
    private readonly ledger: OwnershipLedgerService,
  ) {}

  /** The signed-in citizen's verified profile. */
  async requireVerifiedCitizen(actor: AuthenticatedUser) {
    const profile = await this.prisma.citizenProfile.findUnique({ where: { userId: actor.id } });
    if (!profile || profile.status !== CitizenProfileStatus.VERIFIED) {
      throw new ForbiddenException('Only a verified citizen can do this');
    }
    return profile;
  }

  // ---------------------------------------------------------------------------
  // Citizen side
  // ---------------------------------------------------------------------------

  private async resolveParcel(dto: FileOwnershipClaimDto) {
    if (dto.ulpin) {
      const p = await this.prisma.parcel.findUnique({ where: { ulpin: dto.ulpin }, select: parcelSummarySelect });
      if (!p) throw new NotFoundException('No land record has this ULPIN');
      return p;
    }
    if (!dto.state || !dto.district || !dto.village || !dto.surveyNumber) {
      throw new BadRequestException('Give the ULPIN, or the state, district, village and survey number');
    }
    const loc = canonicalizeResidence(dto.state, dto.district);
    const matches = await this.prisma.parcel.findMany({
      where: {
        state: loc.state,
        district: loc.district,
        village: { equals: dto.village, mode: 'insensitive' },
        surveyNumber: { equals: dto.surveyNumber, mode: 'insensitive' },
        ...(dto.tehsil ? { tehsil: { equals: dto.tehsil, mode: 'insensitive' } } : {}),
        isActive: true,
      },
      select: parcelSummarySelect,
      take: 3,
    });
    if (matches.length === 0) {
      throw new NotFoundException(
        'No land record matches these details. If the land is yours, ask the revenue office to record it in the land register first.',
      );
    }
    if (matches.length > 1) {
      throw new ConflictException('More than one land record matches; add the tehsil or use the ULPIN');
    }
    return matches[0];
  }

  async file(dto: FileOwnershipClaimDto, file: UploadedFileLike | undefined, actor: AuthenticatedUser) {
    const profile = await this.requireVerifiedCitizen(actor);
    const parcel = await this.resolveParcel(dto);
    const evidence = validateCitizenDocument(file);

    const [owners, existingOpen, alreadyLinked] = await Promise.all([
      this.prisma.parcelLandowner.count({ where: { parcelId: parcel.id, isActive: true } }),
      this.prisma.ownershipClaim.count({ where: { parcelId: parcel.id, citizenProfileId: profile.id, status: { in: OPEN } } }),
      this.prisma.parcelLandowner.count({
        where: {
          parcelId: parcel.id,
          isActive: true,
          landowner: { citizenLinks: { some: { citizenProfileId: profile.id, status: CitizenLinkStatus.ACTIVE } } },
        },
      }),
    ]);
    if (owners === 0) throw new BadRequestException('This land record has no recorded owner to claim');
    if (alreadyLinked > 0) throw new ConflictException('This land is already in your account');
    if (existingOpen > 0) throw new ConflictException('You already have an open claim for this land');

    const officer = await this.jurisdiction.findJurisdictionOfficer(parcel, REGISTER_KEEPER_ROLE);
    const storageKey = `claims/${randomUUID()}.${evidence.extension}`;
    await this.storage.put(storageKey, evidence.buffer, evidence.mimeType);

    let claim: { id: string; claimNumber: string };
    try {
      claim = await this.prisma.$transaction(async (tx) => {
        const c = await tx.ownershipClaim.create({
          data: {
            claimNumber: newClaimNumber(),
            citizenProfileId: profile.id,
            parcelId: parcel.id,
            claimantNote: dto.claimantNote ?? null,
            status: OwnershipClaimStatus.PENDING,
            assignedOfficerId: officer?.id ?? null,
            assignedOrgId: officer?.organizationId ?? null,
          },
          select: { id: true, claimNumber: true },
        });
        await tx.citizenDocument.create({
          data: {
            uploadedById: actor.id,
            context: CitizenDocumentContext.CLAIM,
            contextId: c.id,
            category: 'OWNERSHIP_EVIDENCE',
            title: 'Ownership evidence (record of rights)',
            fileName: evidence.fileName,
            mimeType: evidence.mimeType,
            sizeBytes: evidence.sizeBytes,
            storageKey,
            checksumSha256: evidence.checksumSha256,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            organizationId: actor.organizationId,
            action: 'OWNERSHIP_CLAIM_FILED',
            entityType: 'OwnershipClaim',
            entityId: c.id,
            newState: { parcelId: parcel.id, routedToOfficerId: officer?.id ?? null },
          },
        });
        return c;
      });
    } catch (err) {
      await this.storage.discard(storageKey);
      throw err;
    }

    if (officer) {
      await this.notify({
        recipientId: officer.id,
        type: NotificationType.OWNERSHIP_CLAIM,
        title: 'New ownership claim to verify',
        message: `${profile.fullName} claims ownership on survey no. ${parcel.surveyNumber}, ${parcel.village} (${parcel.district}).`,
        entityType: 'OWNERSHIP_CLAIM',
        entityId: claim.id,
        linkUrl: `/dashboard/citizen-services/claims/${claim.id}`,
      });
    }
    return {
      id: claim.id,
      claimNumber: claim.claimNumber,
      status: OwnershipClaimStatus.PENDING,
      routed: !!officer,
      message: officer
        ? `Claim ${claim.claimNumber} was sent to the revenue office for ${parcel.district}, ${parcel.state}.`
        : `Claim ${claim.claimNumber} is waiting to be routed to a revenue officer for ${parcel.district}, ${parcel.state}.`,
    };
  }

  async listOwn(actor: AuthenticatedUser) {
    const profile = await this.requireVerifiedCitizen(actor);
    const claims = await this.prisma.ownershipClaim.findMany({
      where: { citizenProfileId: profile.id },
      orderBy: { createdAt: 'desc' },
      include: { parcel: { select: parcelSummarySelect }, assignedOrg: { select: { name: true } } },
    });
    const docs = await this.prisma.citizenDocument.findMany({
      where: { context: CitizenDocumentContext.CLAIM, contextId: { in: claims.map((c) => c.id) }, uploadedById: actor.id },
      select: { id: true, contextId: true, title: true, fileName: true, verificationStatus: true },
    });
    return claims.map((c) => ({
      id: c.id,
      claimNumber: c.claimNumber,
      status: c.status,
      documents: docs.filter((d) => d.contextId === c.id).map(({ contextId: _c, ...d }) => d),
      claimantNote: c.claimantNote,
      decisionRemarks: c.decisionRemarks,
      decidedAt: c.decidedAt,
      createdAt: c.createdAt,
      office: c.assignedOrg?.name ?? null,
      parcel: { ...c.parcel, areaHectares: Number(c.parcel.areaHectares) },
    }));
  }

  async withdraw(id: string, actor: AuthenticatedUser) {
    const profile = await this.requireVerifiedCitizen(actor);
    const res = await this.prisma.ownershipClaim.updateMany({
      where: { id, citizenProfileId: profile.id, status: { in: OPEN } },
      data: { status: OwnershipClaimStatus.WITHDRAWN, decidedAt: new Date(), decisionRemarks: 'Withdrawn by the claimant' },
    });
    if (res.count !== 1) throw new NotFoundException('No open claim with this id');
    await this.prisma.auditLog.create({
      data: { actorId: actor.id, organizationId: actor.organizationId, action: 'OWNERSHIP_CLAIM_WITHDRAWN', entityType: 'OwnershipClaim', entityId: id },
    });
    return { id, status: OwnershipClaimStatus.WITHDRAWN };
  }

  // ---------------------------------------------------------------------------
  // Officer side
  // ---------------------------------------------------------------------------

  private async loadScopedClaim(id: string, actor: AuthenticatedUser) {
    const claim = await this.prisma.ownershipClaim.findUnique({
      where: { id },
      include: {
        parcel: true,
        citizenProfile: true,
        assignedOfficer: { select: { id: true, fullName: true } },
        assignedOrg: { select: { id: true, name: true } },
      },
    });
    if (!claim) throw new NotFoundException('Claim not found');
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    if (!this.jurisdiction.isLocationInScope(scope, claim.parcel)) throw new NotFoundException('Claim not found');
    return claim;
  }

  async listForOfficer(query: ClaimQueryDto, actor: AuthenticatedUser) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    const location = this.jurisdiction.buildLocationWhere(scope);
    if (!location) return { items: [], total: 0, page, limit, totalPages: 0 };
    const and: Prisma.OwnershipClaimWhereInput[] = [{ parcel: location }];
    if (query.status) and.push({ status: query.status as OwnershipClaimStatus });
    if (query.assigned === 'me') and.push({ assignedOfficerId: actor.id });
    if (query.assigned === 'unassigned') and.push({ assignedOfficerId: null });
    const where: Prisma.OwnershipClaimWhereInput = { AND: and };
    const [total, items] = await Promise.all([
      this.prisma.ownershipClaim.count({ where }),
      this.prisma.ownershipClaim.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          parcel: { select: parcelSummarySelect },
          citizenProfile: { select: { fullName: true } },
          assignedOfficer: { select: { id: true, fullName: true } },
          assignedOrg: { select: { id: true, name: true } },
        },
      }),
    ]);
    return {
      items: items.map((c) => ({
        id: c.id,
        claimNumber: c.claimNumber,
        status: c.status,
        claimantName: c.citizenProfile.fullName,
        parcel: { ...c.parcel, areaHectares: Number(c.parcel.areaHectares) },
        assignedOfficer: c.assignedOfficer,
        assignedOrg: c.assignedOrg,
        createdAt: c.createdAt,
        decidedAt: c.decidedAt,
        canDecide: this.canDecide(c, actor),
        canAssign: ROUTING_ROLES.includes(actor.role) && OPEN.includes(c.status),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  private canDecide(c: { assignedOfficerId: string | null; status: OwnershipClaimStatus }, actor: AuthenticatedUser) {
    return actor.role === REGISTER_KEEPER_ROLE && c.assignedOfficerId === actor.id && OPEN.includes(c.status);
  }

  async getForOfficer(id: string, actor: AuthenticatedUser) {
    const c = await this.loadScopedClaim(id, actor);
    const [owners, documents, claimantLinks] = await Promise.all([
      this.prisma.parcelLandowner.findMany({
        where: { parcelId: c.parcelId, isActive: true },
        include: {
          landowner: {
            include: {
              citizenLinks: { where: { status: CitizenLinkStatus.ACTIVE }, select: { citizenProfileId: true } },
            },
          },
        },
        orderBy: { validFrom: 'asc' },
      }),
      this.prisma.citizenDocument.findMany({
        where: {
          OR: [
            { context: CitizenDocumentContext.CLAIM, contextId: c.id },
            { context: CitizenDocumentContext.IDENTITY, contextId: c.citizenProfileId },
          ],
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.citizenLandownerLink.count({ where: { citizenProfileId: c.citizenProfileId, status: CitizenLinkStatus.ACTIVE } }),
    ]);
    const p = c.citizenProfile;
    return {
      id: c.id,
      claimNumber: c.claimNumber,
      status: c.status,
      claimantNote: c.claimantNote,
      decisionRemarks: c.decisionRemarks,
      decidedAt: c.decidedAt,
      createdAt: c.createdAt,
      matchedLandownerId: c.landownerId,
      assignedOfficer: c.assignedOfficer,
      assignedOrg: c.assignedOrg,
      canDecide: this.canDecide(c, actor),
      canAssign: ROUTING_ROLES.includes(actor.role) && OPEN.includes(c.status),
      claimant: {
        fullName: p.fullName,
        fatherOrSpouseName: p.fatherOrSpouseName,
        dateOfBirth: p.dateOfBirth,
        aadhaarLast4: p.aadhaarLast4,
        idProofType: p.idProofType,
        idProofNumberMasked: p.idProofNumberMasked,
        residence: `${[p.village, p.tehsil].filter(Boolean).join(', ')}${p.village || p.tehsil ? ', ' : ''}${p.district}, ${p.state}`,
        linkedLandRecords: claimantLinks,
      },
      parcel: {
        id: c.parcel.id,
        surveyNumber: c.parcel.surveyNumber,
        ulpin: c.parcel.ulpin,
        village: c.parcel.village,
        tehsil: c.parcel.tehsil,
        district: c.parcel.district,
        state: c.parcel.state,
        areaHectares: Number(c.parcel.areaHectares),
        recordSource: c.parcel.recordSource,
        recordRefNumber: c.parcel.recordRefNumber,
        underAcquisition: !!c.parcel.projectId,
      },
      recordedOwners: owners.map((o) => ({
        landownerId: o.landownerId,
        fullName: o.landowner.fullName,
        fatherOrSpouseName: o.landowner.fatherOrSpouseName,
        aadhaarLast4: o.landowner.aadhaarLast4,
        sharePercent: Number(o.ownershipPercentage),
        linkedToAnotherCitizen: o.landowner.citizenLinks.some((l) => l.citizenProfileId !== c.citizenProfileId),
      })),
      documents: documents.map((d) => ({
        id: d.id,
        context: d.context,
        title: d.title,
        fileName: d.fileName,
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        verificationStatus: d.verificationStatus,
        uploadedAt: d.createdAt,
      })),
    };
  }

  async eligibleOfficers(id: string, actor: AuthenticatedUser) {
    if (!ROUTING_ROLES.includes(actor.role)) throw new ForbiddenException('Only an administrator or a State/District Officer can route claims');
    const c = await this.loadScopedClaim(id, actor);
    return this.jurisdiction.eligibleOfficers(c.parcel, REGISTER_KEEPER_ROLE);
  }

  async assign(id: string, officerId: string, actor: AuthenticatedUser) {
    if (!ROUTING_ROLES.includes(actor.role)) throw new ForbiddenException('Only an administrator or a State/District Officer can route claims');
    const c = await this.loadScopedClaim(id, actor);
    if (!OPEN.includes(c.status)) throw new BadRequestException('Only an open claim can be routed');
    const officer = await this.jurisdiction.assertRoutableOfficer(officerId, REGISTER_KEEPER_ROLE, c.parcel);
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.ownershipClaim.updateMany({
        where: { id: c.id, status: { in: OPEN } },
        data: { assignedOfficerId: officer.id, assignedOrgId: officer.organizationId },
      });
      if (res.count !== 1) throw new ConflictException('The claim changed; reload and try again');
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          organizationId: actor.organizationId,
          action: 'OWNERSHIP_CLAIM_ASSIGNED',
          entityType: 'OwnershipClaim',
          entityId: c.id,
          previousState: { assignedOfficerId: c.assignedOfficerId },
          newState: { assignedOfficerId: officer.id },
        },
      });
    });
    await this.notify({
      recipientId: officer.id,
      type: NotificationType.OWNERSHIP_CLAIM,
      title: 'Ownership claim assigned to you',
      message: `Claim ${c.claimNumber} on survey no. ${c.parcel.surveyNumber}, ${c.parcel.village}.`,
      entityType: 'OWNERSHIP_CLAIM',
      entityId: c.id,
      linkUrl: `/dashboard/citizen-services/claims/${c.id}`,
    });
    return this.getForOfficer(c.id, actor);
  }

  async decide(id: string, dto: ClaimDecisionDto, actor: AuthenticatedUser) {
    if (actor.role !== REGISTER_KEEPER_ROLE) throw new ForbiddenException('Only the assigned Revenue Officer can decide an ownership claim');
    const c = await this.loadScopedClaim(id, actor);
    if (c.assignedOfficerId !== actor.id) throw new ForbiddenException('This claim is not assigned to you');
    if (!OPEN.includes(c.status)) throw new BadRequestException(`This claim is already ${c.status.toLowerCase()}`);
    const verify = dto.decision === ClaimDecision.VERIFY;
    const now = new Date();

    if (verify) {
      if (!dto.landownerId) throw new BadRequestException('Choose the recorded owner the claimant was matched to');
      const ownerRow = await this.prisma.parcelLandowner.findFirst({
        where: { parcelId: c.parcelId, landownerId: dto.landownerId, isActive: true },
      });
      if (!ownerRow) throw new BadRequestException('The chosen person is not a current recorded owner of this land');
    }

    await this.prisma.$transaction(async (tx) => {
      const res = await tx.ownershipClaim.updateMany({
        where: { id: c.id, status: { in: OPEN }, assignedOfficerId: actor.id },
        data: {
          status: verify ? OwnershipClaimStatus.VERIFIED : OwnershipClaimStatus.REJECTED,
          landownerId: verify ? dto.landownerId : null,
          decidedById: actor.id,
          decidedAt: now,
          decisionRemarks: dto.remarks,
        },
      });
      if (res.count !== 1) throw new ConflictException('The claim changed; reload and try again');

      if (verify) {
        const landownerId = dto.landownerId!;
        // One recorded owner belongs to one citizen identity. The lock serializes concurrent
        // verifications for the same owner so the check below cannot race.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'citizen-link:' + landownerId}))`;
        const otherLink = await tx.citizenLandownerLink.findFirst({
          where: { landownerId, status: CitizenLinkStatus.ACTIVE, citizenProfileId: { not: c.citizenProfileId } },
        });
        if (otherLink) {
          throw new ConflictException('This recorded owner is already linked to another citizen');
        }
        const link = await tx.citizenLandownerLink.upsert({
          where: { citizenProfileId_landownerId: { citizenProfileId: c.citizenProfileId, landownerId } },
          update: { status: CitizenLinkStatus.ACTIVE, revokedAt: null, claimId: c.id, createdById: actor.id },
          create: { citizenProfileId: c.citizenProfileId, landownerId, claimId: c.id, createdById: actor.id },
        });
        await this.ledger.append(tx, {
          eventType: 'OWNERSHIP_LINKED',
          parcelId: c.parcelId,
          entityId: link.id,
          payload: { linkId: link.id, claimId: c.id, citizenProfileId: c.citizenProfileId, landownerId, parcelId: c.parcelId, verifiedById: actor.id },
        });
      }
      await tx.citizenDocument.updateMany({
        where: { context: CitizenDocumentContext.CLAIM, contextId: c.id },
        data: { verificationStatus: verify ? 'VERIFIED' : 'REJECTED', verifiedById: actor.id, verifiedAt: now },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          organizationId: actor.organizationId,
          action: verify ? 'OWNERSHIP_CLAIM_VERIFIED' : 'OWNERSHIP_CLAIM_REJECTED',
          entityType: 'OwnershipClaim',
          entityId: c.id,
          previousState: { status: c.status },
          newState: { status: verify ? 'VERIFIED' : 'REJECTED', landownerId: dto.landownerId ?? null, remarks: dto.remarks },
        },
      });
    });

    await this.notify({
      recipientId: c.citizenProfile.userId,
      type: NotificationType.OWNERSHIP_CLAIM,
      title: verify ? 'Ownership claim verified' : 'Ownership claim not verified',
      message: verify
        ? `Survey no. ${c.parcel.surveyNumber}, ${c.parcel.village} is now in My Lands.`
        : `Your claim on survey no. ${c.parcel.surveyNumber}, ${c.parcel.village} was not verified. Remarks: ${dto.remarks}`,
      entityType: 'OWNERSHIP_CLAIM',
      entityId: c.id,
      linkUrl: verify ? `/citizen/lands/${c.parcelId}` : '/citizen/claims',
    });
    return this.getForOfficer(c.id, actor);
  }

  async getDocumentForOfficer(claimId: string, documentId: string, actor: AuthenticatedUser) {
    const c = await this.loadScopedClaim(claimId, actor);
    const doc = await this.prisma.citizenDocument.findFirst({
      where: {
        id: documentId,
        OR: [
          { context: CitizenDocumentContext.CLAIM, contextId: c.id },
          { context: CitizenDocumentContext.IDENTITY, contextId: c.citizenProfileId },
        ],
      },
    });
    if (!doc) throw new NotFoundException('Document not found');
    const content = await this.storage.get(doc.storageKey);
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        organizationId: actor.organizationId,
        action: 'CITIZEN_DOCUMENT_VIEWED',
        entityType: 'CitizenDocument',
        entityId: doc.id,
        newState: { accessAs: 'OFFICER', context: doc.context, claimId: c.id },
      },
    });
    return { fileName: doc.fileName, mimeType: doc.mimeType, content };
  }

  private async notify(data: Prisma.NotificationUncheckedCreateInput) {
    try {
      await this.prisma.notification.create({ data });
    } catch (err) {
      this.logger.warn(`Notification failed: ${(err as Error).message}`);
    }
  }
}
