import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import {
  AccountType,
  OrganizationStatus,
  OrganizationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { EffectiveJurisdictionScope } from '../jurisdiction/jurisdiction.types';

/** The system organisation every citizen account belongs to (User.organizationId is required). */
export const CITIZEN_REGISTRY_ORG_CODE = 'ORG-CITIZEN-REGISTRY';

type Db = PrismaService | Prisma.TransactionClient;

export interface LocationRef {
  state: string;
  district: string;
}

const norm = (v?: string | null) => (v ?? '').trim().toLowerCase();

/**
 * Jurisdiction rules for the citizen land-transaction module. They mirror the acquisition
 * workflow's routing (WorkflowService.findAuthorizedRegionalOfficer): an officer of the right role
 * in an office of the district, else in a state-level office of the state, else nobody, and the
 * item waits unassigned for an administrator to route. Nothing is ever routed across a boundary.
 */
@Injectable()
export class CitizenJurisdictionService {
  constructor(private readonly prisma: PrismaService) {}

  /** Finds (or creates, once) the citizen registry organisation. */
  async ensureRegistryOrganization(db: Db = this.prisma): Promise<{ id: string }> {
    return db.organization.upsert({
      where: { code: CITIZEN_REGISTRY_ORG_CODE },
      update: {},
      create: {
        code: CITIZEN_REGISTRY_ORG_CODE,
        name: 'Citizen & Landowner Registry',
        type: OrganizationType.CITIZEN_REGISTRY,
        status: OrganizationStatus.ACTIVE,
        isActive: true,
      },
      select: { id: true },
    });
  }

  /** Routing target for an item located in (state, district), or null for the unassigned queue. */
  async findJurisdictionOfficer(
    location: LocationRef,
    role: UserRole,
    options: { excludeUserIds?: string[]; db?: Db } = {},
  ) {
    const db = options.db ?? this.prisma;
    const base: Prisma.UserWhereInput = {
      role,
      isActive: true,
      accountType: AccountType.GOVERNMENT_OFFICER,
      ...(options.excludeUserIds?.length ? { id: { notIn: options.excludeUserIds } } : {}),
    };
    const inDistrict = await db.user.findFirst({
      where: {
        ...base,
        organization: {
          isActive: true,
          status: OrganizationStatus.ACTIVE,
          state: { equals: location.state, mode: 'insensitive' },
          district: { equals: location.district, mode: 'insensitive' },
        },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, fullName: true, organizationId: true },
    });
    if (inDistrict) return inDistrict;
    return db.user.findFirst({
      where: {
        ...base,
        organization: {
          isActive: true,
          status: OrganizationStatus.ACTIVE,
          state: { equals: location.state, mode: 'insensitive' },
          OR: [{ district: null }, { district: '' }],
        },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, fullName: true, organizationId: true },
    });
  }

  /** Active officers of `role` whose office covers the location (routing choices). */
  async eligibleOfficers(location: LocationRef, role: UserRole) {
    const officers = await this.prisma.user.findMany({
      where: {
        role,
        isActive: true,
        accountType: AccountType.GOVERNMENT_OFFICER,
        organization: {
          isActive: true,
          status: OrganizationStatus.ACTIVE,
          state: { equals: location.state, mode: 'insensitive' },
          OR: [{ district: { equals: location.district, mode: 'insensitive' } }, { district: null }, { district: '' }],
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
      level: (o.organization.district ? 'DISTRICT' : 'STATE') as 'DISTRICT' | 'STATE',
    }));
  }

  /** Loads an officer chosen for routing, refusing anyone who may not take an item at `location`. */
  async assertRoutableOfficer(officerId: string, role: UserRole, location: LocationRef) {
    const officer = await this.prisma.user.findUnique({ where: { id: officerId }, include: { organization: true } });
    if (
      !officer ||
      !officer.isActive ||
      officer.accountType !== AccountType.GOVERNMENT_OFFICER ||
      officer.role !== role ||
      !officer.organization?.isActive
    ) {
      throw new BadRequestException(`Choose an active ${role.replace(/_/g, ' ').toLowerCase()}`);
    }
    if (!this.isOfficeCovering(officer.organization, location)) {
      throw new ForbiddenException("The selected officer's office does not cover this location");
    }
    return officer;
  }

  /** True when an office covers the location: same state and, if district-level, same district. */
  isOfficeCovering(
    org: { state?: string | null; district?: string | null } | null | undefined,
    location: LocationRef,
  ): boolean {
    if (!org?.state) return false; // central offices are not routed operational items
    if (norm(org.state) !== norm(location.state)) return false;
    return !org.district || norm(org.district) === norm(location.district);
  }

  /**
   * Where-clause fragment limiting (state, district) records to what the actor's jurisdiction
   * covers. Null means "nothing" (project-restricted agency users never see citizen records).
   */
  buildLocationWhere(scope: EffectiveJurisdictionScope): { state?: Prisma.StringFilter; district?: Prisma.StringFilter } | null {
    if (scope.isCentral) return {};
    if (scope.isProjectRestricted) return null;
    const where: { state?: Prisma.StringFilter; district?: Prisma.StringFilter } = {};
    if (scope.state) where.state = { equals: scope.state, mode: 'insensitive' };
    if ((scope.isStateArea || scope.isDistrictScoped) && scope.districts.length > 0) {
      where.district = { in: scope.districts, mode: 'insensitive' };
    }
    if (!scope.state && !where.district) return null; // an unscoped non-central actor sees nothing
    return where;
  }

  isLocationInScope(scope: EffectiveJurisdictionScope, location: LocationRef): boolean {
    if (scope.isCentral) return true;
    if (scope.isProjectRestricted) return false;
    if (!scope.state && !scope.districts.length) return false;
    if (scope.state && norm(scope.state) !== norm(location.state)) return false;
    if ((scope.isStateArea || scope.isDistrictScoped) && scope.districts.length > 0) {
      return scope.districts.some((d) => norm(d) === norm(location.district));
    }
    return true;
  }
}
