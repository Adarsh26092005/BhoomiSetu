import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountType,
  CitizenDocumentContext,
  CitizenProfileStatus,
  NotificationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { findAdminArea, findDistrict } from '../common/india/india-admin-areas';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { UploadedFileLike, validateCitizenDocument } from '../storage/file-validation';
import { PrivateStorageService } from '../storage/private-storage.service';
import { CitizenJurisdictionService } from './citizen-jurisdiction.service';
import {
  AssignCitizenVerificationDto,
  CitizenIdProofType,
  CitizenRegisterDto,
  CitizenRegistrationQueryDto,
  CitizenVerificationDecision,
  CitizenVerificationDecisionDto,
} from './dto/citizen-registration.dto';

const BCRYPT_SALT_ROUNDS = 12;

/** Officers who verify citizen registrations (the Revenue Officer of the citizen's district). */
export const CITIZEN_VERIFIER_ROLE = UserRole.REVENUE_OFFICER;
/** Officers who may route an unassigned registration to a Revenue Officer (they never decide it). */
const ROUTING_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.STATE_OFFICER, UserRole.DISTRICT_OFFICER];

const OPEN_STATUSES: CitizenProfileStatus[] = [CitizenProfileStatus.PENDING, CitizenProfileStatus.NEEDS_INFO];

/** Masks an identity-document number, keeping only its last four characters. */
export function maskIdNumber(value: string): string {
  const v = value.replace(/[\s-]/g, '').toUpperCase();
  return v.length <= 4 ? 'X'.repeat(v.length) : 'X'.repeat(v.length - 4) + v.slice(-4);
}

/** Canonical (LGD) State/UT and district names and codes; a district outside the State is refused. */
export function canonicalizeResidence(
  state: string,
  district: string,
): { state: string; district: string; lgdStateCode: number; lgdDistrictCode: number } {
  const area = findAdminArea(state);
  if (!area) {
    throw new BadRequestException(`"${state}" is not a State or Union Territory of India.`);
  }
  const match = findDistrict(area.name, district);
  if (!match) {
    throw new BadRequestException(`"${district}" is not a district of ${area.name}.`);
  }
  return { state: area.name, district: match.name, lgdStateCode: area.lgdCode, lgdDistrictCode: match.lgdCode };
}

const ID_NUMBER_RULES: Record<CitizenIdProofType, { pattern: RegExp; message: string }> = {
  [CitizenIdProofType.AADHAAR]: { pattern: /^\d{12}$/, message: 'An Aadhaar number has 12 digits' },
  [CitizenIdProofType.PAN]: { pattern: /^[A-Z]{5}\d{4}[A-Z]$/, message: 'A PAN has the form ABCDE1234F' },
  [CitizenIdProofType.VOTER_ID]: { pattern: /^[A-Z]{3}\d{7}$/, message: 'A Voter ID (EPIC) has the form ABC1234567' },
  [CitizenIdProofType.PASSPORT]: { pattern: /^[A-Z]\d{7}$/, message: 'A passport number has the form A1234567' },
  [CitizenIdProofType.DRIVING_LICENCE]: {
    pattern: /^[A-Z]{2}\d{2}[0-9A-Z]{9,13}$/,
    message: 'Enter the driving-licence number as printed (e.g. MH1220110012345)',
  },
};

@Injectable()
export class CitizenRegistrationService {
  private readonly logger = new Logger(CitizenRegistrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdiction: CitizenJurisdictionService,
    private readonly jurisdictionService: JurisdictionService,
    private readonly storage: PrivateStorageService,
  ) {}

  // ---------------------------------------------------------------------------
  // Citizen self-registration (public)
  // ---------------------------------------------------------------------------

  async register(
    dto: CitizenRegisterDto,
    file: UploadedFileLike | undefined,
    meta: { ipAddress?: string; userAgent?: string } = {},
  ) {
    const email = dto.email.trim().toLowerCase();
    const residence = canonicalizeResidence(dto.state, dto.district);

    const idRule = ID_NUMBER_RULES[dto.idProofType];
    if (!idRule.pattern.test(dto.idProofNumber)) {
      throw new BadRequestException(idRule.message);
    }
    let aadhaarLast4 = dto.aadhaarLast4 ?? null;
    if (dto.idProofType === CitizenIdProofType.AADHAAR) {
      const fromNumber = dto.idProofNumber.slice(-4);
      if (aadhaarLast4 && aadhaarLast4 !== fromNumber) {
        throw new BadRequestException('The Aadhaar last 4 digits do not match the Aadhaar number given');
      }
      aadhaarLast4 = fromNumber;
    }
    if (dto.dateOfBirth) {
      const dob = new Date(`${dto.dateOfBirth}T00:00:00Z`);
      const ageMs = Date.now() - dob.getTime();
      if (Number.isNaN(dob.getTime()) || ageMs < 18 * 365.25 * 86400000 || ageMs > 120 * 365.25 * 86400000) {
        throw new BadRequestException('The applicant must be an adult (18 years or older)');
      }
    }

    const document = validateCitizenDocument(file);

    if (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new ConflictException('A user with this email address already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);
    const storageKey = `identity/${randomUUID()}.${document.extension}`;
    await this.storage.put(storageKey, document.buffer, document.mimeType);

    let result: { userId: string; profileId: string; officer: { id: string; fullName: string } | null };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const registry = await this.jurisdiction.ensureRegistryOrganization(tx);
        const officer = await this.jurisdiction.findJurisdictionOfficer(residence, CITIZEN_VERIFIER_ROLE, { db: tx });

        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            fullName: dto.fullName,
            phone: dto.phone,
            accountType: AccountType.CITIZEN,
            role: UserRole.CITIZEN,
            designation: 'Citizen / Landowner',
            organizationId: registry.id,
            isActive: false, // until a Revenue Officer verifies the registration
          },
          select: { id: true },
        });

        const profile = await tx.citizenProfile.create({
          data: {
            userId: user.id,
            fullName: dto.fullName,
            fatherOrSpouseName: dto.fatherOrSpouseName ?? null,
            dateOfBirth: dto.dateOfBirth ? new Date(`${dto.dateOfBirth}T00:00:00Z`) : null,
            aadhaarLast4,
            idProofType: dto.idProofType,
            idProofNumberMasked: maskIdNumber(dto.idProofNumber),
            addressLine: dto.addressLine,
            state: residence.state,
            district: residence.district,
            tehsil: dto.tehsil ?? null,
            village: dto.village ?? null,
            pincode: dto.pincode,
            status: CitizenProfileStatus.PENDING,
            assignedOfficerId: officer?.id ?? null,
            assignedOrgId: officer?.organizationId ?? null,
          },
          select: { id: true },
        });

        await tx.citizenDocument.create({
          data: {
            uploadedById: user.id,
            context: CitizenDocumentContext.IDENTITY,
            contextId: profile.id,
            category: `ID_PROOF_${dto.idProofType}`,
            title: 'Identity proof',
            fileName: document.fileName,
            mimeType: document.mimeType,
            sizeBytes: document.sizeBytes,
            storageKey,
            checksumSha256: document.checksumSha256,
            isConfidential: true,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            organizationId: registry.id,
            action: 'CITIZEN_REGISTERED',
            entityType: 'CitizenProfile',
            entityId: profile.id,
            newState: {
              status: CitizenProfileStatus.PENDING,
              state: residence.state,
              district: residence.district,
              routedToOfficerId: officer?.id ?? null,
            },
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
          },
        });

        return { userId: user.id, profileId: profile.id, officer };
      });
    } catch (err) {
      await this.storage.discard(storageKey);
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('A user with this email address already exists');
      }
      throw err;
    }

    if (result.officer) {
      await this.notifySafely({
        recipientId: result.officer.id,
        type: NotificationType.CITIZEN_VERIFICATION,
        title: 'New citizen registration to verify',
        message: `${dto.fullName} (${residence.district}, ${residence.state}) has registered and is awaiting identity verification.`,
        entityType: 'CITIZEN_PROFILE',
        entityId: result.profileId,
        linkUrl: `/dashboard/citizen-services/registrations/${result.profileId}`,
      });
    }

    return {
      status: CitizenProfileStatus.PENDING,
      routed: !!result.officer,
      message: result.officer
        ? `Registration received. It has been sent to the revenue office for ${residence.district}, ${residence.state} for verification. You can sign in once it is verified.`
        : `Registration received. It is waiting to be routed to a revenue officer for ${residence.district}, ${residence.state}. You can sign in once it is verified.`,
    };
  }

  // ---------------------------------------------------------------------------
  // Citizen: own profile
  // ---------------------------------------------------------------------------

  async getOwnProfile(actor: AuthenticatedUser) {
    const profile = await this.prisma.citizenProfile.findUnique({
      where: { userId: actor.id },
      include: { assignedOrg: { select: { name: true } } },
    });
    if (!profile) throw new NotFoundException('Citizen profile not found');
    const documents = await this.prisma.citizenDocument.findMany({
      where: { context: CitizenDocumentContext.IDENTITY, contextId: profile.id },
      orderBy: { createdAt: 'desc' },
    });
    return {
      id: profile.id,
      fullName: profile.fullName,
      fatherOrSpouseName: profile.fatherOrSpouseName,
      dateOfBirth: profile.dateOfBirth,
      aadhaarLast4: profile.aadhaarLast4,
      idProofType: profile.idProofType,
      idProofNumberMasked: profile.idProofNumberMasked,
      addressLine: profile.addressLine,
      state: profile.state,
      district: profile.district,
      tehsil: profile.tehsil,
      village: profile.village,
      pincode: profile.pincode,
      status: profile.status,
      verifyingOffice: profile.assignedOrg?.name ?? null,
      decidedAt: profile.decidedAt,
      createdAt: profile.createdAt,
      documents: documents.map((d) => this.mapDocument(d)),
    };
  }

  // ---------------------------------------------------------------------------
  // Officers: verification queue
  // ---------------------------------------------------------------------------

  async listForOfficer(query: CitizenRegistrationQueryDto, actor: AuthenticatedUser) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    const location = this.jurisdiction.buildLocationWhere(scope);
    if (!location) return { items: [], total: 0, page, limit, totalPages: 0 };

    const and: Prisma.CitizenProfileWhereInput[] = [location];
    if (query.status) and.push({ status: query.status as CitizenProfileStatus });
    if (query.assigned === 'me') and.push({ assignedOfficerId: actor.id });
    if (query.assigned === 'unassigned') and.push({ assignedOfficerId: null });
    const where: Prisma.CitizenProfileWhereInput = { AND: and };

    const [total, items] = await Promise.all([
      this.prisma.citizenProfile.count({ where }),
      this.prisma.citizenProfile.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          assignedOfficer: { select: { id: true, fullName: true } },
          assignedOrg: { select: { id: true, name: true } },
        },
      }),
    ]);
    return {
      items: items.map((p) => this.mapForOfficer(p, actor)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getForOfficer(id: string, actor: AuthenticatedUser) {
    const profile = await this.loadScopedProfile(id, actor);
    const [documents, user] = await Promise.all([
      this.prisma.citizenDocument.findMany({
        where: { context: CitizenDocumentContext.IDENTITY, contextId: profile.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.findUnique({
        where: { id: profile.userId },
        select: { email: true, phone: true, createdAt: true },
      }),
    ]);
    return {
      ...this.mapForOfficer(profile, actor),
      fatherOrSpouseName: profile.fatherOrSpouseName,
      dateOfBirth: profile.dateOfBirth,
      aadhaarLast4: profile.aadhaarLast4,
      addressLine: profile.addressLine,
      pincode: profile.pincode,
      email: user?.email ?? null,
      phone: user?.phone ?? null,
      decisionRemarks: profile.decisionRemarks,
      documents: documents.map((d) => this.mapDocument(d)),
    };
  }

  /** Routes an unassigned (or re-routes an open) registration to a Revenue Officer of its jurisdiction. */
  async assign(id: string, dto: AssignCitizenVerificationDto, actor: AuthenticatedUser) {
    if (!ROUTING_ROLES.includes(actor.role)) {
      throw new ForbiddenException('Only an administrator or a State/District Officer can route registrations');
    }
    const profile = await this.loadScopedProfile(id, actor);
    if (!OPEN_STATUSES.includes(profile.status)) {
      throw new BadRequestException(`A ${profile.status.toLowerCase()} registration cannot be re-routed`);
    }
    const officer = await this.prisma.user.findUnique({
      where: { id: dto.officerId },
      include: { organization: true },
    });
    if (
      !officer ||
      !officer.isActive ||
      officer.accountType !== AccountType.GOVERNMENT_OFFICER ||
      officer.role !== CITIZEN_VERIFIER_ROLE ||
      !officer.organization?.isActive
    ) {
      throw new BadRequestException('Choose an active Revenue Officer');
    }
    if (officer.id === profile.userId) {
      throw new BadRequestException('A registration cannot be routed to the applicant');
    }
    if (!this.jurisdiction.isOfficeCovering(officer.organization, profile)) {
      throw new ForbiddenException("The selected officer's office does not cover the citizen's residence");
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.citizenProfile.updateMany({
        where: { id: profile.id, status: { in: OPEN_STATUSES } },
        data: { assignedOfficerId: officer.id, assignedOrgId: officer.organizationId },
      });
      if (res.count !== 1) throw new ConflictException('The registration changed; reload and try again');
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          organizationId: actor.organizationId,
          action: 'CITIZEN_VERIFICATION_ASSIGNED',
          entityType: 'CitizenProfile',
          entityId: profile.id,
          previousState: { assignedOfficerId: profile.assignedOfficerId },
          newState: { assignedOfficerId: officer.id, assignedOrgId: officer.organizationId },
        },
      });
      return tx.citizenProfile.findUniqueOrThrow({
        where: { id: profile.id },
        include: {
          assignedOfficer: { select: { id: true, fullName: true } },
          assignedOrg: { select: { id: true, name: true } },
        },
      });
    });

    await this.notifySafely({
      recipientId: officer.id,
      type: NotificationType.CITIZEN_VERIFICATION,
      title: 'Citizen registration assigned to you',
      message: `${profile.fullName} (${profile.district}, ${profile.state}) is awaiting identity verification.`,
      entityType: 'CITIZEN_PROFILE',
      entityId: profile.id,
      linkUrl: `/dashboard/citizen-services/registrations/${profile.id}`,
    });
    return this.mapForOfficer(updated, actor);
  }

  /** Active Revenue Officers whose office covers the registration's residence (routing choices). */
  async eligibleOfficers(id: string, actor: AuthenticatedUser) {
    if (!ROUTING_ROLES.includes(actor.role)) {
      throw new ForbiddenException('Only an administrator or a State/District Officer can route registrations');
    }
    const profile = await this.loadScopedProfile(id, actor);
    const officers = await this.prisma.user.findMany({
      where: {
        role: CITIZEN_VERIFIER_ROLE,
        isActive: true,
        accountType: AccountType.GOVERNMENT_OFFICER,
        organization: {
          isActive: true,
          state: { equals: profile.state, mode: 'insensitive' },
          OR: [
            { district: { equals: profile.district, mode: 'insensitive' } },
            { district: null },
            { district: '' },
          ],
        },
      },
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, designation: true, organization: { select: { name: true, district: true } } },
    });
    return officers.map((o) => ({
      id: o.id,
      fullName: o.fullName,
      designation: o.designation,
      office: o.organization.name,
      level: o.organization.district ? 'DISTRICT' : 'STATE',
    }));
  }

  /** The assigned Revenue Officer verifies or rejects the registration. */
  async decide(id: string, dto: CitizenVerificationDecisionDto, actor: AuthenticatedUser) {
    if (actor.role !== CITIZEN_VERIFIER_ROLE) {
      throw new ForbiddenException('Only the assigned Revenue Officer can decide a citizen registration');
    }
    const profile = await this.loadScopedProfile(id, actor);
    if (profile.assignedOfficerId !== actor.id) {
      throw new ForbiddenException('This registration is not assigned to you');
    }
    if (profile.userId === actor.id) {
      throw new ForbiddenException('You cannot decide your own registration');
    }
    if (!OPEN_STATUSES.includes(profile.status)) {
      throw new BadRequestException(`This registration has already been ${profile.status.toLowerCase()}`);
    }
    const identityDocs = await this.prisma.citizenDocument.count({
      where: { context: CitizenDocumentContext.IDENTITY, contextId: profile.id },
    });
    if (dto.decision === CitizenVerificationDecision.VERIFY && identityDocs === 0) {
      throw new BadRequestException('A registration without an identity document cannot be verified');
    }

    const verify = dto.decision === CitizenVerificationDecision.VERIFY;
    const newStatus = verify ? CitizenProfileStatus.VERIFIED : CitizenProfileStatus.REJECTED;
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const res = await tx.citizenProfile.updateMany({
        where: { id: profile.id, status: { in: OPEN_STATUSES }, assignedOfficerId: actor.id },
        data: {
          status: newStatus,
          decidedById: actor.id,
          decidedAt: now,
          decisionRemarks: dto.remarks,
        },
      });
      if (res.count !== 1) throw new ConflictException('The registration changed; reload and try again');
      if (verify) {
        await tx.user.update({ where: { id: profile.userId }, data: { isActive: true } });
        await tx.citizenDocument.updateMany({
          where: { context: CitizenDocumentContext.IDENTITY, contextId: profile.id },
          data: { verificationStatus: 'VERIFIED', verifiedById: actor.id, verifiedAt: now },
        });
      } else {
        await tx.citizenDocument.updateMany({
          where: { context: CitizenDocumentContext.IDENTITY, contextId: profile.id },
          data: { verificationStatus: 'REJECTED', verifiedById: actor.id, verifiedAt: now },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          organizationId: actor.organizationId,
          action: verify ? 'CITIZEN_VERIFIED' : 'CITIZEN_REJECTED',
          entityType: 'CitizenProfile',
          entityId: profile.id,
          previousState: { status: profile.status },
          newState: { status: newStatus, remarks: dto.remarks },
        },
      });
    });

    await this.notifySafely({
      recipientId: profile.userId,
      type: NotificationType.CITIZEN_VERIFICATION,
      title: verify ? 'Your registration is verified' : 'Your registration was not verified',
      message: verify
        ? 'Your identity has been verified by the revenue office. You can now claim your land records.'
        : `Your registration was not verified. Remarks: ${dto.remarks}`,
      entityType: 'CITIZEN_PROFILE',
      entityId: profile.id,
      linkUrl: '/citizen',
    });

    return this.getForOfficer(profile.id, actor);
  }

  // ---------------------------------------------------------------------------
  // Documents (streamed through the API after an authorization check)
  // ---------------------------------------------------------------------------

  async getIdentityDocumentForOfficer(profileId: string, documentId: string, actor: AuthenticatedUser) {
    const profile = await this.loadScopedProfile(profileId, actor);
    return this.loadDocumentContent(profile.id, documentId, actor, 'OFFICER');
  }

  async getIdentityDocumentForCitizen(documentId: string, actor: AuthenticatedUser) {
    const profile = await this.prisma.citizenProfile.findUnique({ where: { userId: actor.id }, select: { id: true } });
    if (!profile) throw new NotFoundException('Document not found');
    return this.loadDocumentContent(profile.id, documentId, actor, 'OWNER');
  }

  private async loadDocumentContent(
    profileId: string,
    documentId: string,
    actor: AuthenticatedUser,
    accessAs: 'OFFICER' | 'OWNER',
  ) {
    const doc = await this.prisma.citizenDocument.findFirst({
      where: { id: documentId, context: CitizenDocumentContext.IDENTITY, contextId: profileId },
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
        newState: { accessAs, context: doc.context },
      },
    });
    return { fileName: doc.fileName, mimeType: doc.mimeType, content };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /** Loads a profile the actor's jurisdiction covers; anything else is reported as not found. */
  private async loadScopedProfile(id: string, actor: AuthenticatedUser) {
    const profile = await this.prisma.citizenProfile.findUnique({
      where: { id },
      include: {
        assignedOfficer: { select: { id: true, fullName: true } },
        assignedOrg: { select: { id: true, name: true } },
      },
    });
    if (!profile) throw new NotFoundException('Citizen registration not found');
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    if (!this.jurisdiction.isLocationInScope(scope, profile)) {
      throw new NotFoundException('Citizen registration not found');
    }
    return profile;
  }

  private mapForOfficer(
    p: Prisma.CitizenProfileGetPayload<{
      include: {
        assignedOfficer: { select: { id: true; fullName: true } };
        assignedOrg: { select: { id: true; name: true } };
      };
    }>,
    actor: AuthenticatedUser,
  ) {
    return {
      id: p.id,
      fullName: p.fullName,
      idProofType: p.idProofType,
      idProofNumberMasked: p.idProofNumberMasked,
      state: p.state,
      district: p.district,
      tehsil: p.tehsil,
      village: p.village,
      status: p.status,
      assignedOfficer: p.assignedOfficer,
      assignedOrg: p.assignedOrg,
      decidedAt: p.decidedAt,
      createdAt: p.createdAt,
      canDecide:
        actor.role === CITIZEN_VERIFIER_ROLE &&
        p.assignedOfficerId === actor.id &&
        OPEN_STATUSES.includes(p.status),
      canAssign: ROUTING_ROLES.includes(actor.role) && OPEN_STATUSES.includes(p.status),
    };
  }

  private mapDocument(d: {
    id: string;
    category: string;
    title: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    verificationStatus: string;
    createdAt: Date;
  }) {
    // storageKey and checksum are internal and never returned.
    return {
      id: d.id,
      category: d.category,
      title: d.title,
      fileName: d.fileName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      verificationStatus: d.verificationStatus,
      uploadedAt: d.createdAt,
    };
  }

  private async notifySafely(data: Prisma.NotificationUncheckedCreateInput) {
    try {
      await this.prisma.notification.create({ data });
    } catch (err) {
      this.logger.warn(`Notification failed: ${(err as Error).message}`);
    }
  }
}
