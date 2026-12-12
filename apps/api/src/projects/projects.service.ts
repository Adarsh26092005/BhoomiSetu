import { canonicalizeProjectLocation } from '../common/india/india-admin-areas';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AccountType,
  NotificationType,
  OrganizationStatus,
  OrganizationType,
  ParcelStatus,
  Prisma,
  ProjectCategory,
  ProjectStatus,
  ProjectSubmissionOutcome,
  UserRole,
  WorkflowPriority,
} from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { RoutedTaskSpec, WorkflowService } from '../workflow/workflow.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { UpdateProjectStatusDto } from './dto/update-project-status.dto';
import { ProjectQueryDto } from './dto/project-query.dto';
import { ReturnForCorrectionDto } from './dto/return-for-correction.dto';
import { ProjectReadinessService } from './project-readiness.service';
import { OwnershipLedgerService } from '../citizen/ownership-ledger.service';
import {
  PaginatedProjectsResponseDto,
  ProjectDetailResponseDto,
  ProjectResponseDto,
  ProjectSummaryKpiDto,
} from './dto/project-response.dto';

// Centralized Canonical 17-Stage Transition Rules
const ALLOWED_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  [ProjectStatus.DRAFT]: [
    ProjectStatus.SUBMITTED,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.SUBMITTED]: [
    ProjectStatus.UNDER_SCRUTINY,
    ProjectStatus.DOCUMENT_VERIFICATION,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.UNDER_SCRUTINY]: [
    ProjectStatus.DOCUMENT_VERIFICATION,
    ProjectStatus.DISTRICT_APPROVAL,
    ProjectStatus.STATE_APPROVAL,
    ProjectStatus.CENTRAL_APPROVAL,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.DOCUMENT_VERIFICATION]: [
    ProjectStatus.DISTRICT_APPROVAL,
    ProjectStatus.STATE_APPROVAL,
    ProjectStatus.CENTRAL_APPROVAL,
    ProjectStatus.NOTIFICATION_ISSUED,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.DISTRICT_APPROVAL]: [
    ProjectStatus.STATE_APPROVAL,
    ProjectStatus.CENTRAL_APPROVAL,
    ProjectStatus.NOTIFICATION_ISSUED,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.STATE_APPROVAL]: [
    ProjectStatus.CENTRAL_APPROVAL,
    ProjectStatus.NOTIFICATION_ISSUED,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.CENTRAL_APPROVAL]: [
    ProjectStatus.NOTIFICATION_ISSUED,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.NOTIFICATION_ISSUED]: [
    ProjectStatus.AWARD_DECLARED,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.AWARD_DECLARED]: [
    ProjectStatus.COMPENSATION_ASSESSED,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.COMPENSATION_ASSESSED]: [
    ProjectStatus.COMPENSATION_DISBURSED,
    ProjectStatus.POSSESSION_PENDING,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.COMPENSATION_DISBURSED]: [
    ProjectStatus.POSSESSION_PENDING,
    ProjectStatus.POSSESSION_COMPLETED,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.POSSESSION_PENDING]: [
    ProjectStatus.POSSESSION_COMPLETED,
    ProjectStatus.REJECTED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.POSSESSION_COMPLETED]: [
    ProjectStatus.R_AND_R_IN_PROGRESS,
    ProjectStatus.COMPLETED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.R_AND_R_IN_PROGRESS]: [
    ProjectStatus.COMPLETED,
    ProjectStatus.ON_HOLD,
  ],
  [ProjectStatus.ON_HOLD]: [
    ProjectStatus.DRAFT,
    ProjectStatus.SUBMITTED,
    ProjectStatus.UNDER_SCRUTINY,
    ProjectStatus.DOCUMENT_VERIFICATION,
    ProjectStatus.DISTRICT_APPROVAL,
    ProjectStatus.STATE_APPROVAL,
    ProjectStatus.CENTRAL_APPROVAL,
    ProjectStatus.NOTIFICATION_ISSUED,
    ProjectStatus.AWARD_DECLARED,
    ProjectStatus.COMPENSATION_ASSESSED,
    ProjectStatus.COMPENSATION_DISBURSED,
    ProjectStatus.POSSESSION_PENDING,
    ProjectStatus.POSSESSION_COMPLETED,
    ProjectStatus.R_AND_R_IN_PROGRESS,
    ProjectStatus.REJECTED,
  ],
  [ProjectStatus.REJECTED]: [ProjectStatus.DRAFT],
  [ProjectStatus.COMPLETED]: [],
};

/** Where the project's land stands at each stage (shown on the GIS cadastre). */
const LAND_STATUS_FOR_STAGE: Partial<Record<ProjectStatus, ParcelStatus>> = {
  [ProjectStatus.UNDER_SCRUTINY]: ParcelStatus.VERIFICATION_PENDING,
  [ProjectStatus.DOCUMENT_VERIFICATION]: ParcelStatus.VERIFICATION_PENDING,
  [ProjectStatus.DISTRICT_APPROVAL]: ParcelStatus.VERIFIED,
  [ProjectStatus.STATE_APPROVAL]: ParcelStatus.VERIFIED,
  [ProjectStatus.CENTRAL_APPROVAL]: ParcelStatus.VERIFIED,
  [ProjectStatus.NOTIFICATION_ISSUED]: ParcelStatus.UNDER_ACQUISITION,
  [ProjectStatus.AWARD_DECLARED]: ParcelStatus.AWARD_DECLARED,
  [ProjectStatus.COMPENSATION_ASSESSED]: ParcelStatus.COMPENSATION_PENDING,
  [ProjectStatus.COMPENSATION_DISBURSED]: ParcelStatus.COMPENSATION_PAID,
  [ProjectStatus.POSSESSION_PENDING]: ParcelStatus.POSSESSION_PENDING,
  [ProjectStatus.POSSESSION_COMPLETED]: ParcelStatus.POSSESSION_TAKEN,
};

/** Statutory steps recorded on the ownership ledger for every parcel of the project. */
const LEDGER_STAGES: ProjectStatus[] = [
  ProjectStatus.SUBMITTED,
  ProjectStatus.DISTRICT_APPROVAL,
  ProjectStatus.STATE_APPROVAL,
  ProjectStatus.NOTIFICATION_ISSUED,
  ProjectStatus.AWARD_DECLARED,
  ProjectStatus.COMPENSATION_ASSESSED,
  ProjectStatus.COMPENSATION_DISBURSED,
  ProjectStatus.POSSESSION_COMPLETED,
  ProjectStatus.R_AND_R_IN_PROGRESS,
  ProjectStatus.COMPLETED,
  ProjectStatus.REJECTED,
];

/** Relations returned with a project detail response. */
const PROJECT_DETAIL_INCLUDE = {
  implementingAgencyOrg: {
    select: { id: true, name: true, code: true, state: true, district: true },
  },
  assignments: {
    where: { isActive: true },
    include: { user: { select: { id: true, fullName: true, email: true } } },
  },
  _count: {
    select: { parcels: true, documents: true, workflowTasks: true, affectedHouseholds: true },
  },
} satisfies Prisma.ProjectInclude;

/** Officer identity shown on submission records. */
const SUBMISSION_PERSON = { select: { id: true, fullName: true, role: true, designation: true } } as const;

type Tx = Prisma.TransactionClient;

/**
 * A PIA is identified by EITHER its account type or its role. Checking only
 * accountType let a PIA-role user stored with accountType GOVERNMENT_OFFICER
 * (old seed data) bypass PIA restrictions. See docs/audit/DB_BASELINE_AND_ACCOUNT_RECONCILIATION.md.
 */
function isPiaActor(actor: { accountType?: AccountType; role: UserRole }): boolean {
  return actor.accountType === AccountType.PIA_USER || actor.role === UserRole.PROJECT_IMPLEMENTING_AGENCY;
}

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdictionService: JurisdictionService,
    @Optional() private readonly workflowService?: WorkflowService,
    @Optional() private readonly readiness?: ProjectReadinessService,
    @Optional() private readonly ledger?: OwnershipLedgerService,
  ) {}

  // ============================================================================
  // 1. LIST PROJECTS (Multi-Tenant & Geographical Scoping)
  // ============================================================================

  async findAll(
    query: ProjectQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedProjectsResponseDto> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    const scopeWhere = this.jurisdictionService.buildProjectWhere(scope);

    const where: Prisma.ProjectWhereInput = {
      AND: [scopeWhere],
    };

    const andConditions: Prisma.ProjectWhereInput[] = [];

    if (query.status) {
      andConditions.push({ status: query.status });
    }

    if (query.category) {
      andConditions.push({ category: query.category });
    }

    if (query.state) {
      andConditions.push({ state: { contains: query.state, mode: 'insensitive' } });
    }

    if (query.district) {
      andConditions.push({
        districts: {
          array_contains: query.district,
        },
      });
    }

    if (query.implementingAgencyOrgId) {
      if (isPiaActor(actor) && query.implementingAgencyOrgId !== actor.organizationId) {
        throw new ForbiddenException(
          'Implementing Agency users cannot query other organizations projects',
        );
      }
      andConditions.push({ implementingAgencyOrgId: query.implementingAgencyOrgId });
    }

    if (query.search) {
      const searchTerm = query.search.trim();
      andConditions.push({
        OR: [
          { title: { contains: searchTerm, mode: 'insensitive' } },
          { code: { contains: searchTerm, mode: 'insensitive' } },
          { description: { contains: searchTerm, mode: 'insensitive' } },
        ],
      });
    }

    if (andConditions.length > 0) {
      (where.AND as Prisma.ProjectWhereInput[]).push(...andConditions);
    }

    // Determine Sort Field
    const allowedSortFields = [
      'createdAt',
      'updatedAt',
      'title',
      'code',
      'totalAreaHectares',
      'estimatedCompensationInr',
    ];
    const sortBy = allowedSortFields.includes(query.sortBy || '') ? query.sortBy! : 'createdAt';
    const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';

    const [total, items] = await Promise.all([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ [sortBy]: sortOrder }],
        include: {
          implementingAgencyOrg: {
            select: {
              id: true,
              name: true,
              code: true,
              state: true,
              district: true,
            },
          },
          _count: {
            select: {
              parcels: true,
              documents: true,
              workflowTasks: true,
              affectedHouseholds: true,
            },
          },
        },
      }),
    ]);

    const mappedItems: ProjectResponseDto[] = items.map((p) => this.mapToProjectResponse(p));

    return {
      items: mappedItems,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  // ============================================================================
  // 2. GET PROJECT DETAILS (Direct Access Security Validation)
  // ============================================================================

  async findOne(id: string, actor: AuthenticatedUser): Promise<ProjectDetailResponseDto> {
    const actorOrg = await this.getActorOrganization(actor.organizationId);

    const project = await this.prisma.project.findUnique({
      where: { id },
      include: {
        implementingAgencyOrg: {
          select: {
            id: true,
            name: true,
            code: true,
            state: true,
            district: true,
          },
        },
        assignments: {
          where: { isActive: true },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
              },
            },
          },
        },
        _count: {
          select: {
            parcels: true,
            documents: true,
            workflowTasks: true,
            affectedHouseholds: true,
          },
        },
        submissions: {
          orderBy: { version: 'desc' },
          take: 1,
          include: { submittedBy: SUBMISSION_PERSON, decidedBy: SUBMISSION_PERSON },
        },
      },
    });

    if (!project) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }

    // Enforce Boundary Check
    await this.assertProjectAccess(project, actor, actorOrg);

    return this.mapToProjectDetailResponse(project);
  }

  // ============================================================================
  // 3. CREATE PROJECT
  // ============================================================================

  async create(dto: CreateProjectDto, actor: AuthenticatedUser): Promise<ProjectDetailResponseDto> {
    if (actor.role === UserRole.VIEWER) {
      throw new ForbiddenException('Viewers are not authorized to create projects');
    }

    // Official State/UT and district names only: routing finds the reviewing office by name.
    const location = canonicalizeProjectLocation(dto.state, dto.districts);
    dto.state = location.state;
    dto.districts = location.districts;

    const actorOrg = await this.getActorOrganization(actor.organizationId);

    // Validate Unique Code
    const existingCode = await this.prisma.project.findUnique({
      where: { code: dto.code.trim() },
    });
    if (existingCode) {
      throw new ConflictException(`A project with code "${dto.code}" already exists`);
    }

    // Determine Implementing Agency.
    // Intended workflow: a PIA proposes; government officers scrutinise and
    // approve. A project is NEVER silently registered under a government
    // officer's own office (see NHAI-29 in docs/audit/DB_BASELINE_AND_ACCOUNT_RECONCILIATION.md).
    let implementingAgencyOrgId: string;
    if (isPiaActor(actor)) {
      implementingAgencyOrgId = actor.organizationId;
    } else {
      if (!dto.implementingAgencyOrgId) {
        throw new BadRequestException(
          'Select the Project Implementing Agency (PIA) this proposal is registered for. ' +
            'Projects are not registered under a government office as implementing agency.',
        );
      }
      implementingAgencyOrgId = dto.implementingAgencyOrgId;
    }

    // Verify Implementing Agency exists and is active
    const targetAgency = await this.prisma.organization.findUnique({
      where: { id: implementingAgencyOrgId },
    });
    if (!targetAgency) {
      throw new BadRequestException(
        `Implementing Agency organization "${implementingAgencyOrgId}" does not exist`,
      );
    }
    // Both flags must agree: status is canonical, isActive is the legacy switch.
    if (!targetAgency.isActive || targetAgency.status !== OrganizationStatus.ACTIVE) {
      throw new BadRequestException(
        `Implementing Agency organization "${targetAgency.name}" is not active`,
      );
    }
    if (targetAgency.type !== OrganizationType.PROJECT_IMPLEMENTING_AGENCY) {
      throw new BadRequestException(
        `"${targetAgency.name}" is a ${targetAgency.type} and cannot be a project's implementing agency. ` +
          'Only a Project Implementing Agency (PIA) organization can be.',
      );
    }

    // Validate Geographical Jurisdiction Scope for Creator
    if (!isPiaActor(actor)) {
      if (
        actorOrg.type === OrganizationType.STATE_AUTHORITY ||
        actor.role === UserRole.STATE_OFFICER
      ) {
        if (actorOrg.state && dto.state.toLowerCase() !== actorOrg.state.toLowerCase()) {
          throw new ForbiddenException(
            `State Officers can only initiate projects within ${actorOrg.state}`,
          );
        }
      } else if (
        actorOrg.type === OrganizationType.DISTRICT_AUTHORITY ||
        actor.role === UserRole.DISTRICT_OFFICER
      ) {
        if (actorOrg.state && dto.state.toLowerCase() !== actorOrg.state.toLowerCase()) {
          throw new ForbiddenException(
            `District Officers can only initiate projects within ${actorOrg.state}`,
          );
        }
        if (
          actorOrg.district &&
          !dto.districts.some((d) => d.toLowerCase() === actorOrg.district!.toLowerCase())
        ) {
          throw new ForbiddenException(
            `District Officers must include their assigned district (${actorOrg.district})`,
          );
        }
      }
    }

    // A project starts as a draft, or is submitted straight away. Every later
    // stage is reached only through the reviewed lifecycle, never at creation.
    const initialStatus = dto.status ?? ProjectStatus.DRAFT;
    if (initialStatus !== ProjectStatus.DRAFT && initialStatus !== ProjectStatus.SUBMITTED) {
      throw new BadRequestException('A new project can only start as DRAFT or SUBMITTED');
    }
    // Submission needs the proposal document, which can only be attached to an existing project.
    if (initialStatus === ProjectStatus.SUBMITTED && this.readiness) {
      throw new ConflictException(
        'Create the project as a draft, select its land on the map, then submit it',
      );
    }
    const created = await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
      data: {
        code: dto.code.trim(),
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        category: dto.category || ProjectCategory.HIGHWAY,
        status: initialStatus,
        implementingAgencyOrgId,
        state: dto.state.trim(),
        districts: dto.districts,
        totalAreaHectares: dto.totalAreaHectares !== undefined ? dto.totalAreaHectares : 0.0,
        estimatedCompensationInr:
          dto.estimatedCompensationInr !== undefined ? dto.estimatedCompensationInr : 0.0,
        spatialBounds: dto.spatialBounds || Prisma.JsonNull,
        notifiedOn: dto.notifiedOn ? new Date(dto.notifiedOn) : null,
        targetCompletionOn: dto.targetCompletionOn ? new Date(dto.targetCompletionOn) : null,
        metadata: dto.metadata || Prisma.JsonNull,
        isActive: true,
      },
      include: PROJECT_DETAIL_INCLUDE,
      });
      if (project.status === ProjectStatus.SUBMITTED) {
        await this.applySubmissionBookkeeping(tx, project, ProjectStatus.SUBMITTED, actor);
      }
      return project;
    });

    await this.logAudit({
      actorId: actor.id,
      action: 'CREATE_PROJECT',
      entityType: 'Project',
      entityId: created.id,
      organizationId: created.implementingAgencyOrgId,
      newState: {
        code: created.code,
        title: created.title,
        status: created.status,
        state: created.state,
        districts: created.districts,
      },
    });

    this.logger.log(`Project "${created.title}" (${created.code}) created by actor ${actor.id}`);

    if (created.status === ProjectStatus.SUBMITTED && this.workflowService) {
      const plan = this.buildRoutingPlan(created, ProjectStatus.SUBMITTED);
      try {
        for (const route of await this.workflowService.resolveRouting(plan, actor.id)) {
          await this.workflowService.createRoutedTask(route, actor.id);
        }
      } catch (err) {
        this.logger.error(`Scrutiny task for new project ${created.id} failed: ${err}`);
      }
    }

    return this.mapToProjectDetailResponse(created);
  }

  // ============================================================================
  // 4. UPDATE PROJECT
  // ============================================================================

  async update(
    id: string,
    dto: UpdateProjectDto,
    actor: AuthenticatedUser,
  ): Promise<ProjectDetailResponseDto> {
    if (actor.role === UserRole.VIEWER) {
      throw new ForbiddenException('Viewers are not authorized to modify projects');
    }

    const actorOrg = await this.getActorOrganization(actor.organizationId);
    const existing = await this.prisma.project.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }

    await this.assertProjectAccess(existing, actor, actorOrg);

    if (dto.state !== undefined || dto.districts !== undefined) {
      const location = canonicalizeProjectLocation(
        dto.state ?? existing.state,
        dto.districts ?? (Array.isArray(existing.districts) ? (existing.districts as string[]) : []),
      );
      dto.state = location.state;
      dto.districts = location.districts;
    }

    // What was submitted is what is reviewed. Once a proposal leaves DRAFT its
    // agency cannot change it (an officer returns it for correction instead),
    // and nobody can move it to another jurisdiction under its open tasks.
    if (existing.status !== ProjectStatus.DRAFT) {
      if (isPiaActor(actor)) {
        throw new ForbiddenException(
          'A submitted proposal cannot be edited. If it needs correction, the scrutiny officer returns it to you as a draft.',
        );
      }
      const norm = (v: string) => v.trim().toLowerCase();
      const currentDistricts = (Array.isArray(existing.districts) ? (existing.districts as string[]) : []).map(norm).sort();
      const stateChanges = dto.state !== undefined && norm(dto.state) !== norm(existing.state);
      const districtsChange =
        dto.districts !== undefined && JSON.stringify(dto.districts.map(norm).sort()) !== JSON.stringify(currentDistricts);
      if (stateChanges || districtsChange) {
        throw new BadRequestException(
          "A project's state and districts cannot change after it has been submitted",
        );
      }
    }

    const updated = await this.prisma.project.update({
      where: { id },
      data: {
        title: dto.title ? dto.title.trim() : existing.title,
        description: dto.description !== undefined ? dto.description : existing.description,
        category: dto.category || existing.category,
        state: dto.state ? dto.state.trim() : existing.state,
        districts: dto.districts !== undefined ? dto.districts : (existing.districts as any),
        totalAreaHectares:
          dto.totalAreaHectares !== undefined
            ? dto.totalAreaHectares
            : existing.totalAreaHectares,
        estimatedCompensationInr:
          dto.estimatedCompensationInr !== undefined
            ? dto.estimatedCompensationInr
            : existing.estimatedCompensationInr,
        spatialBounds:
          dto.spatialBounds !== undefined
            ? dto.spatialBounds
            : (existing.spatialBounds as any),
        notifiedOn: dto.notifiedOn ? new Date(dto.notifiedOn) : existing.notifiedOn,
        targetCompletionOn: dto.targetCompletionOn
          ? new Date(dto.targetCompletionOn)
          : existing.targetCompletionOn,
        metadata: dto.metadata !== undefined ? dto.metadata : (existing.metadata as any),
      },
      include: {
        implementingAgencyOrg: {
          select: {
            id: true,
            name: true,
            code: true,
            state: true,
            district: true,
          },
        },
        assignments: {
          where: { isActive: true },
          include: {
            user: { select: { id: true, fullName: true, email: true } },
          },
        },
        _count: {
          select: {
            parcels: true,
            documents: true,
            workflowTasks: true,
            affectedHouseholds: true,
          },
        },
      },
    });

    await this.logAudit({
      actorId: actor.id,
      action: 'UPDATE_PROJECT',
      entityType: 'Project',
      entityId: id,
      organizationId: updated.implementingAgencyOrgId,
      previousState: {
        title: existing.title,
        category: existing.category,
        state: existing.state,
      },
      newState: {
        title: updated.title,
        category: updated.category,
        state: updated.state,
      },
    });

    return this.mapToProjectDetailResponse(updated);
  }

  // ============================================================================
  // 5. CONTROLLED STATUS TRANSITIONS
  // ============================================================================

  async updateStatus(
    id: string,
    dto: UpdateProjectStatusDto,
    actor: AuthenticatedUser,
  ): Promise<ProjectDetailResponseDto> {
    if (actor.role === UserRole.VIEWER) {
      throw new ForbiddenException('Viewers are not authorized to change project status');
    }

    const actorOrg = await this.getActorOrganization(actor.organizationId);
    const existing = await this.prisma.project.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }

    await this.assertProjectAccess(existing, actor, actorOrg);

    const currentStatus = existing.status;
    const targetStatus = dto.status;

    if (currentStatus === targetStatus) {
      throw new BadRequestException(`Project is already in status "${currentStatus}"`);
    }

    // 1. Validate State Machine Graph
    const allowed = ALLOWED_TRANSITIONS[currentStatus] || [];
    if (!allowed.includes(targetStatus)) {
      throw new BadRequestException(
        `Invalid status transition from "${currentStatus}" to "${targetStatus}". ` +
          `Allowed transitions: [${allowed.join(', ')}]`,
      );
    }

    // 2. Validate Role-Specific Transition Authority
    this.assertStatusTransitionAuthority(currentStatus, targetStatus, actor, actorOrg);

    // 2a. DRAFT belongs to the implementing agency. Officers send a submitted
    //     proposal back only through return-for-correction, which records why.
    if (targetStatus === ProjectStatus.DRAFT) {
      if (!isPiaActor(actor) || actor.organizationId !== existing.implementingAgencyOrgId) {
        throw new ForbiddenException(
          'Only the implementing agency can take its own proposal back to draft. Officers use "return for correction".',
        );
      }
      const awaiting = await this.prisma.projectSubmission.findFirst({
        where: { projectId: id, outcome: ProjectSubmissionOutcome.PENDING },
        select: { id: true },
      });
      if (awaiting) {
        throw new ConflictException('This proposal is awaiting a government decision and cannot go back to draft');
      }
    }

    // 2b. Stage-task gate: while the current stage has open tasks, only their
    //     assignee may move the project (never the maker of the reviewed work).
    const stageTask = this.workflowService
      ? await this.workflowService.assertStageTaskHolder(existing, targetStatus, actor)
      : null;

    // 2b'. Records gate: documents verified, land on the cadastre, survey and
    //      revenue checks done, and the statutory record for the next step.
    if (this.readiness) await this.readiness.assertReady(existing, targetStatus);

    // 2c. Route the next stage's tasks BEFORE changing anything: if no officer
    //     exists in the project's jurisdiction, the project does not move.
    const routes = this.workflowService
      ? await this.workflowService.resolveRouting(this.buildRoutingPlan(existing, targetStatus), actor.id)
      : [];

    // 3. Validate Required Remarks for Rejection / Hold
    if (targetStatus === ProjectStatus.REJECTED && !dto.rejectionReason && !dto.remarks) {
      throw new BadRequestException(
        'Rejection reason or remarks are mandatory when rejecting a statutory project proposal',
      );
    }

    if (targetStatus === ProjectStatus.ON_HOLD && !dto.holdReason && !dto.remarks) {
      throw new BadRequestException(
        'Hold reason or remarks are mandatory when placing a project on administrative hold',
      );
    }

    const decisionRemarks = dto.rejectionReason || dto.holdReason || dto.remarks;
    const updated = await this.prisma.$transaction(async (tx) => {
      // Moves only from the status that was checked above: a concurrent
      // decision on the same project makes this one fail instead of both.
      const moved = await tx.project.updateMany({
        where: { id, status: currentStatus },
        data: { status: targetStatus },
      });
      if (moved.count !== 1) {
        throw new ConflictException('The project changed while this decision was being made. Reload and try again.');
      }
      await this.applySubmissionBookkeeping(tx, existing, targetStatus, actor, decisionRemarks);
      await this.applyLandStage(tx, existing, targetStatus, actor, decisionRemarks);
      return tx.project.findUniqueOrThrow({ where: { id }, include: PROJECT_DETAIL_INCLUDE });
    });

    await this.logAudit({
      actorId: actor.id,
      action: 'UPDATE_PROJECT_STATUS',
      entityType: 'Project',
      entityId: id,
      organizationId: updated.implementingAgencyOrgId,
      previousState: { status: currentStatus },
      newState: {
        status: targetStatus,
        remarks: dto.remarks || null,
        rejectionReason: dto.rejectionReason || null,
        holdReason: dto.holdReason || null,
      },
    });

    this.logger.log(
      `Project "${existing.title}" status changed: ${currentStatus} -> ${targetStatus} by actor ${actor.id}`,
    );

    if (this.workflowService) {
      // The status change is already saved; a failure below is logged loudly
      // (and shows as a missing task) but never silently reverses the decision.
      try {
        if (stageTask) {
          await this.workflowService.settleStageTask(
            stageTask,
            targetStatus,
            actor,
            dto.remarks || dto.rejectionReason || dto.holdReason,
          );
        }
        if (targetStatus === ProjectStatus.REJECTED) {
          await this.workflowService.closeOtherStageTasks(
            id,
            currentStatus,
            stageTask?.id ?? null,
            actor,
            'Closed: the project was rejected',
          );
        }
        for (const route of routes) {
          await this.workflowService.createRoutedTask(route, actor.id);
        }
      } catch (err) {
        this.logger.error(`Workflow task update after ${currentStatus} -> ${targetStatus} on ${id} failed: ${err}`);
      }
    }

    return this.mapToProjectDetailResponse(updated);
  }

  // ============================================================================
  // 5b. SUBMISSIONS, RETURN FOR CORRECTION AND TIMELINE
  // ============================================================================

  /**
   * Sends a submitted proposal that no officer has accepted yet back to its
   * implementing agency as a draft. Only the officer holding the scrutiny task
   * may do this, never the maker, and the reason is recorded and shown to the
   * agency. The agency corrects it and submits a new version.
   */
  async returnForCorrection(
    id: string,
    dto: ReturnForCorrectionDto,
    actor: AuthenticatedUser,
  ): Promise<ProjectDetailResponseDto> {
    if (actor.role === UserRole.VIEWER) {
      throw new ForbiddenException('Viewers are not authorized to return proposals');
    }
    const remarks = (dto.remarks ?? '').trim();
    if (!remarks) {
      throw new BadRequestException('Say what must be corrected when returning a proposal');
    }

    const actorOrg = await this.getActorOrganization(actor.organizationId);
    const existing = await this.prisma.project.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }
    await this.assertProjectAccess(existing, actor, actorOrg);

    // Same authority as accepting the proposal for scrutiny.
    this.assertStatusTransitionAuthority(ProjectStatus.SUBMITTED, ProjectStatus.UNDER_SCRUTINY, actor, actorOrg);
    if (existing.status !== ProjectStatus.SUBMITTED) {
      throw new ConflictException(
        `Only a submitted proposal that has not been accepted can be returned for correction; this one is ${existing.status}`,
      );
    }
    const stageTask = this.workflowService
      ? await this.workflowService.assertStageTaskHolder(existing, ProjectStatus.DRAFT, actor)
      : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.project.updateMany({
        where: { id, status: ProjectStatus.SUBMITTED },
        data: { status: ProjectStatus.DRAFT },
      });
      if (moved.count !== 1) {
        throw new ConflictException('The project changed while this decision was being made. Reload and try again.');
      }
      await this.applySubmissionBookkeeping(tx, existing, ProjectStatus.DRAFT, actor, remarks);
      return tx.project.findUniqueOrThrow({ where: { id }, include: PROJECT_DETAIL_INCLUDE });
    });

    await this.logAudit({
      actorId: actor.id,
      action: 'PROJECT_RETURNED_FOR_CORRECTION',
      entityType: 'Project',
      entityId: id,
      organizationId: updated.implementingAgencyOrgId,
      previousState: { status: ProjectStatus.SUBMITTED },
      newState: { status: ProjectStatus.DRAFT, remarks },
    });

    if (this.workflowService) {
      try {
        if (stageTask) {
          await this.workflowService.settleStageTask(stageTask, ProjectStatus.DRAFT, actor, remarks);
        }
        await this.workflowService.closeOtherStageTasks(
          id,
          ProjectStatus.SUBMITTED,
          stageTask?.id ?? null,
          actor,
          'Closed: the proposal was returned for correction',
        );
      } catch (err) {
        this.logger.error(`Workflow task update after return of ${id} failed: ${err}`);
      }
    }

    // The reason is addressed to the agency, so it is included in full.
    try {
      const agencyUsers = await this.prisma.user.findMany({
        where: { organizationId: existing.implementingAgencyOrgId, isActive: true },
        select: { id: true },
      });
      if (agencyUsers.length) {
        await this.prisma.notification.createMany({
          data: agencyUsers.map((u) => ({
            recipientId: u.id,
            type: NotificationType.STATUS_CHANGE,
            title: `Returned for correction: ${existing.code}`,
            message: `Your proposal ${existing.code} was returned for correction. Reason: ${remarks}`,
            entityType: 'PROJECT',
            entityId: id,
            linkUrl: `/dashboard/projects/${id}`,
          })),
        });
      }
    } catch (err) {
      this.logger.error(`Return notification for ${id} failed: ${err}`);
    }

    this.logger.log(`Project ${existing.code} returned for correction by ${actor.id}`);
    return this.mapToProjectDetailResponse(updated);
  }

  /** Every submission of a proposal and the decision taken on it. */
  async getSubmissions(id: string, actor: AuthenticatedUser) {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }
    await this.assertProjectAccess(project, actor);

    const rows = await this.prisma.projectSubmission.findMany({
      where: { projectId: id },
      orderBy: { version: 'desc' },
      include: { submittedBy: SUBMISSION_PERSON, decidedBy: SUBMISSION_PERSON },
    });
    return rows.map((r) => ({
      id: r.id,
      version: r.version,
      outcome: r.outcome,
      submittedAt: r.submittedAt,
      submittedBy: r.submittedBy,
      decidedAt: r.decidedAt,
      decidedBy: r.decidedBy,
      decisionRemarks: r.decisionRemarks,
      snapshot: r.snapshot,
    }));
  }

  /**
   * One time-ordered account of the project: stage changes, submissions and
   * their decisions, and every workflow task event. An implementing agency
   * sees the events but not officers' internal task remarks.
   */
  async getTimeline(id: string, actor: AuthenticatedUser) {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }
    await this.assertProjectAccess(project, actor);
    const restricted = isPiaActor(actor);
    const person = { select: { id: true, fullName: true, role: true } } as const;

    const [audits, submissions, tasks] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { entityType: 'Project', entityId: id },
        orderBy: { createdAt: 'asc' },
        include: { actor: person },
      }),
      this.prisma.projectSubmission.findMany({
        where: { projectId: id },
        orderBy: { version: 'asc' },
        include: { submittedBy: person, decidedBy: person },
      }),
      this.prisma.workflowTask.findMany({
        where: { projectId: id },
        select: {
          id: true,
          title: true,
          taskType: true,
          assignedRoleId: true,
          history: { orderBy: { createdAt: 'asc' }, include: { performedBy: person } },
        },
      }),
    ]);

    type Person = { id: string; fullName: string; role: UserRole } | null | undefined;
    const who = (p: Person) => (p ? { id: p.id, name: p.fullName, role: p.role } : null);
    const events: {
      at: Date;
      category: 'STAGE' | 'RECORD' | 'SUBMISSION' | 'TASK';
      type: string;
      title: string;
      actor: { id: string; name: string; role: UserRole } | null;
      remarks: string | null;
      fromStatus?: string | null;
      toStatus?: string | null;
      taskId?: string;
      submissionVersion?: number;
    }[] = [];

    for (const a of audits) {
      const prev = (a.previousState ?? {}) as Record<string, unknown>;
      const next = (a.newState ?? {}) as Record<string, unknown>;
      const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
      if (a.action === 'UPDATE_PROJECT_STATUS' || a.action === 'PROJECT_RETURNED_FOR_CORRECTION') {
        events.push({
          at: a.createdAt,
          category: 'STAGE',
          type: a.action === 'PROJECT_RETURNED_FOR_CORRECTION' ? 'RETURNED_FOR_CORRECTION' : 'STATUS_CHANGED',
          title:
            a.action === 'PROJECT_RETURNED_FOR_CORRECTION'
              ? 'Returned to the implementing agency for correction'
              : `Stage changed from ${String(prev.status ?? '?')} to ${String(next.status ?? '?')}`,
          actor: who(a.actor),
          remarks: text(next.rejectionReason) ?? text(next.holdReason) ?? text(next.remarks),
          fromStatus: (prev.status as string) ?? null,
          toStatus: (next.status as string) ?? null,
        });
      } else if (a.action === 'CREATE_PROJECT' || a.action === 'UPDATE_PROJECT') {
        events.push({
          at: a.createdAt,
          category: 'RECORD',
          type: a.action === 'CREATE_PROJECT' ? 'CREATED' : 'DETAILS_UPDATED',
          title: a.action === 'CREATE_PROJECT' ? 'Project registered' : 'Project details updated',
          actor: who(a.actor),
          remarks: null,
        });
      }
    }

    const outcomeTitle: Record<string, string> = {
      ACCEPTED: 'accepted for scrutiny',
      RETURNED: 'returned for correction',
      REJECTED: 'rejected',
    };
    for (const sub of submissions) {
      events.push({
        at: sub.submittedAt,
        category: 'SUBMISSION',
        type: 'SUBMITTED',
        title: `Proposal submitted (version ${sub.version})`,
        actor: who(sub.submittedBy),
        remarks: null,
        submissionVersion: sub.version,
      });
      if (sub.outcome !== ProjectSubmissionOutcome.PENDING && sub.decidedAt) {
        events.push({
          at: sub.decidedAt,
          category: 'SUBMISSION',
          type: `SUBMISSION_${sub.outcome}`,
          title: `Version ${sub.version} ${outcomeTitle[sub.outcome] ?? sub.outcome.toLowerCase()}`,
          actor: who(sub.decidedBy),
          remarks: sub.decisionRemarks,
          submissionVersion: sub.version,
        });
      }
    }

    for (const task of tasks) {
      for (const h of task.history) {
        events.push({
          at: h.createdAt,
          category: 'TASK',
          type: h.action,
          title: `${task.title}: ${h.action.replace(/_/g, ' ').toLowerCase()}`,
          actor: who(h.performedBy),
          // Task remarks can be internal to government; agencies get the reason
          // for a return through the submission and stage events instead.
          remarks: restricted ? null : h.remarks,
          fromStatus: h.fromStatus,
          toStatus: h.toStatus,
          taskId: task.id,
        });
      }
    }

    events.sort((x, y) => x.at.getTime() - y.at.getTime());
    return { projectId: id, code: project.code, status: project.status, events };
  }

  /**
   * Keeps the submission record in step with the project's status, inside the
   * same transaction as the status change. Entering SUBMITTED opens a new
   * version (unless one is already awaiting a decision, e.g. after a hold);
   * leaving it records who accepted, returned or rejected that version.
   */
  private async applySubmissionBookkeeping(
    tx: Tx,
    project: { id: string; code: string; title: string; description: string | null; category: ProjectCategory; state: string; districts: unknown; totalAreaHectares: unknown; estimatedCompensationInr: unknown; spatialBounds: unknown; targetCompletionOn: Date | null; implementingAgencyOrgId: string; metadata: unknown },
    toStatus: ProjectStatus,
    actor: AuthenticatedUser,
    remarks?: string,
  ) {
    const pending = await tx.projectSubmission.findFirst({
      where: { projectId: project.id, outcome: ProjectSubmissionOutcome.PENDING },
      orderBy: { version: 'desc' },
    });

    if (toStatus === ProjectStatus.SUBMITTED) {
      if (pending) return;
      const last = await tx.projectSubmission.findFirst({
        where: { projectId: project.id },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const documents = await tx.document.findMany({
        where: { projectId: project.id, isActive: true },
        select: { id: true, title: true, category: true, currentVersion: true, checksumSha256: true },
        orderBy: { createdAt: 'asc' },
      });
      await tx.projectSubmission.create({
        data: {
          projectId: project.id,
          version: (last?.version ?? 0) + 1,
          submittedById: actor.id,
          snapshot: {
            code: project.code,
            title: project.title,
            description: project.description,
            category: project.category,
            state: project.state,
            districts: project.districts,
            totalAreaHectares: String(project.totalAreaHectares ?? '0'),
            estimatedCompensationInr: String(project.estimatedCompensationInr ?? '0'),
            targetCompletionOn: project.targetCompletionOn ? project.targetCompletionOn.toISOString() : null,
            implementingAgencyOrgId: project.implementingAgencyOrgId,
            spatialBounds: project.spatialBounds ?? null,
            metadata: project.metadata ?? null,
            documents,
          } as Prisma.InputJsonValue,
        },
      });
      return;
    }

    if (!pending || toStatus === ProjectStatus.ON_HOLD) return;
    const outcome =
      toStatus === ProjectStatus.REJECTED
        ? ProjectSubmissionOutcome.REJECTED
        : toStatus === ProjectStatus.DRAFT
          ? ProjectSubmissionOutcome.RETURNED
          : ProjectSubmissionOutcome.ACCEPTED;
    await tx.projectSubmission.update({
      where: { id: pending.id },
      data: { outcome, decidedById: actor.id, decidedAt: new Date(), decisionRemarks: remarks ?? null },
    });
  }

  /**
   * Tasks opened when a project enters a stage. Roles follow the existing
   * routing; wording is neutral and claims no statutory section.
   */
  /**
   * The project's land follows its lifecycle: every parcel's status changes with the stage (so the
   * GIS cadastre shows where each acquisition stands), and the statutory steps are written to the
   * tamper-evident ownership ledger for each parcel, in the same transaction as the stage change.
   */
  private async applyLandStage(
    tx: Tx,
    project: { id: string; code: string; title: string },
    target: ProjectStatus,
    actor: AuthenticatedUser,
    remarks?: string,
  ) {
    const parcelStatus = LAND_STATUS_FOR_STAGE[target];
    const ledgerStep = LEDGER_STAGES.includes(target);
    if (!parcelStatus && !ledgerStep) return;
    const parcels = await tx.parcel.findMany({
      where: { projectId: project.id, isActive: true },
      select: { id: true, surveyNumber: true, village: true, district: true, areaHectares: true },
    });
    if (parcelStatus && parcels.length) {
      await tx.parcel.updateMany({ where: { projectId: project.id, isActive: true }, data: { status: parcelStatus } });
    }
    if (!ledgerStep || !this.ledger) return;
    const at = new Date().toISOString();
    for (const p of parcels) {
      await this.ledger.append(tx, {
        eventType: 'ACQUISITION_STAGE',
        parcelId: p.id,
        entityId: project.id,
        payload: {
          projectId: project.id,
          projectCode: project.code,
          stage: target,
          parcelStatus: parcelStatus ?? null,
          surveyNumber: p.surveyNumber,
          village: p.village,
          district: p.district,
          areaHectares: Number(p.areaHectares).toFixed(4),
          decidedById: actor.id,
          decidedByRole: actor.role,
          remarks: remarks ?? null,
          at,
        },
      });
    }
  }

  private buildRoutingPlan(
    project: { id: string; title: string; code: string; state: string; districts: unknown },
    targetStatus: ProjectStatus,
  ): RoutedTaskSpec[] {
    const base = {
      projectId: project.id,
      projectTitle: project.title,
      projectCode: project.code,
      projectState: project.state,
      projectDistricts: Array.isArray(project.districts) ? (project.districts as string[]) : [],
    };
    const t = (
      currentStage: ProjectStatus,
      targetStage: ProjectStatus | undefined,
      taskType: string,
      title: string,
      description: string,
      preferredRole: UserRole,
      slaDays: number,
      priority: WorkflowPriority,
    ): RoutedTaskSpec => ({
      ...base,
      currentStage,
      targetStage,
      taskType,
      title: `${title} — ${project.code}`,
      description: `${description} for ${project.title}`,
      preferredRole,
      slaDays,
      priority,
    });
    switch (targetStatus) {
      case ProjectStatus.SUBMITTED:
        return [t(ProjectStatus.SUBMITTED, ProjectStatus.UNDER_SCRUTINY, 'SCRUTINY', 'Preliminary scrutiny', 'Review the proposal and its supporting documents', UserRole.LAND_ACQUISITION_OFFICER, 7, WorkflowPriority.HIGH)];
      case ProjectStatus.UNDER_SCRUTINY:
        return [
          t(ProjectStatus.UNDER_SCRUTINY, ProjectStatus.DOCUMENT_VERIFICATION, 'DOCUMENT_VERIFICATION', 'Document verification', 'Verify the title, revenue and supporting records', UserRole.VERIFICATION_OFFICER, 14, WorkflowPriority.MEDIUM),
          t(ProjectStatus.UNDER_SCRUTINY, undefined, 'SURVEY_VERIFICATION', 'Survey and boundary verification', 'Survey the parcels and check their boundaries', UserRole.SURVEY_OFFICER, 14, WorkflowPriority.MEDIUM),
          t(ProjectStatus.UNDER_SCRUTINY, undefined, 'REVENUE_VERIFICATION', 'Revenue record and landowner verification', 'Check the land records and landowner details', UserRole.REVENUE_OFFICER, 14, WorkflowPriority.MEDIUM),
        ];
      case ProjectStatus.DOCUMENT_VERIFICATION:
        return [t(ProjectStatus.DOCUMENT_VERIFICATION, ProjectStatus.DISTRICT_APPROVAL, 'DISTRICT_APPROVAL', 'District review', 'Review the verified records', UserRole.DISTRICT_OFFICER, 14, WorkflowPriority.HIGH)];
      case ProjectStatus.AWARD_DECLARED:
        return [t(ProjectStatus.AWARD_DECLARED, ProjectStatus.COMPENSATION_ASSESSED, 'COMPENSATION_ASSESSMENT', 'Compensation assessment', 'Prepare the compensation assessment', UserRole.FINANCE_OFFICER, 21, WorkflowPriority.HIGH)];
      case ProjectStatus.COMPENSATION_ASSESSED:
        return [t(ProjectStatus.COMPENSATION_ASSESSED, ProjectStatus.COMPENSATION_DISBURSED, 'COMPENSATION_DISBURSEMENT', 'Compensation payment recording', 'Record payments to eligible landowners with evidence', UserRole.FINANCE_OFFICER, 14, WorkflowPriority.HIGH)];
      case ProjectStatus.COMPENSATION_DISBURSED:
        return [t(ProjectStatus.COMPENSATION_DISBURSED, ProjectStatus.POSSESSION_COMPLETED, 'POSSESSION', 'Possession proceedings', 'Record the possession proceedings and handover', UserRole.LAND_ACQUISITION_OFFICER, 30, WorkflowPriority.MEDIUM)];
      default:
        return [];
    }
  }

  // ============================================================================
  // 6. SCOPED SUMMARY KPIS
  // ============================================================================

  async getSummary(actor: AuthenticatedUser): Promise<ProjectSummaryKpiDto> {
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    const scopeWhere = this.jurisdictionService.buildProjectWhere(scope);

    const projects = await this.prisma.project.findMany({
      where: scopeWhere,
      select: {
        status: true,
        totalAreaHectares: true,
        estimatedCompensationInr: true,
        disbursedCompensationInr: true,
      },
    });

    const totalProjects = projects.length;
    let inStatutoryProcess = 0;
    let completedHandover = 0;
    let totalAreaHectares = 0;
    let totalEstimatedCompensationInr = 0;
    let totalDisbursedCompensationInr = 0;

    for (const p of projects) {
      if (p.status !== ProjectStatus.COMPLETED && p.status !== ProjectStatus.REJECTED) {
        inStatutoryProcess++;
      }
      if (
        p.status === ProjectStatus.POSSESSION_COMPLETED ||
        p.status === ProjectStatus.COMPLETED
      ) {
        completedHandover++;
      }
      totalAreaHectares += Number(p.totalAreaHectares) || 0;
      totalEstimatedCompensationInr += Number(p.estimatedCompensationInr) || 0;
      totalDisbursedCompensationInr += Number(p.disbursedCompensationInr) || 0;
    }

    return {
      totalProjects,
      inStatutoryProcess,
      completedHandover,
      totalAreaHectares: Math.round(totalAreaHectares * 100) / 100,
      totalEstimatedCompensationInr: Math.round(totalEstimatedCompensationInr * 100) / 100,
      totalDisbursedCompensationInr: Math.round(totalDisbursedCompensationInr * 100) / 100,
    };
  }

  // ============================================================================
  // 7. PROJECT ACTIVITY STREAM (Audit Logs)
  // ============================================================================

  async getActivity(id: string, actor: AuthenticatedUser): Promise<any[]> {
    const actorOrg = await this.getActorOrganization(actor.organizationId);
    const project = await this.prisma.project.findUnique({ where: { id } });

    if (!project) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }

    await this.assertProjectAccess(project, actor, actorOrg);

    const logs = await this.prisma.auditLog.findMany({
      where: {
        entityType: 'Project',
        entityId: id,
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 50,
      include: {
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
          },
        },
      },
    });

    return logs.map((log) => ({
      id: log.id,
      action: log.action,
      actorName: log.actor?.fullName || 'System Automated Process',
      actorRole: log.actor?.role || 'SYSTEM',
      previousState: log.previousState,
      newState: log.newState,
      createdAt: log.createdAt,
    }));
  }

  // ============================================================================
  // 8. PROJECT ASSIGNMENTS
  // ============================================================================

  async getAssignments(id: string, actor: AuthenticatedUser) {
    const actorOrg = await this.getActorOrganization(actor.organizationId);
    const project = await this.prisma.project.findUnique({ where: { id } });

    if (!project) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }

    await this.assertProjectAccess(project, actor, actorOrg);

    const assignments = await this.prisma.projectAssignment.findMany({
      where: { projectId: id, isActive: true },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            designation: true,
            role: true,
            organization: { select: { id: true, name: true, type: true } },
          },
        },
      },
    });

    return assignments.map((a) => ({
      id: a.id,
      userId: a.userId,
      user: a.user,
      role: a.role,
      assignedAt: a.assignedAt,
      isActive: a.isActive,
    }));
  }

  // ============================================================================
  // HELPER: BUILD MULTI-TENANT & GEOGRAPHICAL SCOPE FILTER
  // ============================================================================

  private async buildScopeFilter(
    actor: AuthenticatedUser,
    actorOrg?: any,
  ): Promise<Prisma.ProjectWhereInput> {
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    return this.jurisdictionService.buildProjectWhere(scope);
  }

  // ============================================================================
  // HELPER: ASSERT DIRECT PROJECT ACCESS (Security Guard)
  // ============================================================================

  private async assertProjectAccess(
    project: any,
    actor: AuthenticatedUser,
    actorOrg?: any,
  ): Promise<void> {
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    if (!this.jurisdictionService.canAccessProject(scope, project)) {
      throw new ForbiddenException(
        'Forbidden: You do not have jurisdictional authority to access this project',
      );
    }
  }

  // ============================================================================
  // HELPER: STATUS TRANSITION AUTHORITY MATRIX
  // ============================================================================

  private assertStatusTransitionAuthority(
    fromStatus: ProjectStatus,
    toStatus: ProjectStatus,
    actor: AuthenticatedUser,
    actorOrg: any,
  ): void {
    const isPiaActor =
      actor.accountType === AccountType.PIA_USER ||
      actor.role === UserRole.PROJECT_IMPLEMENTING_AGENCY;

    // 0. Administrators manage users, organisations and jurisdictions. They
    //    take no land-acquisition decisions, so no lifecycle move is theirs.
    if (actor.role === UserRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Forbidden: Administrators cannot change a project lifecycle stage. The responsible officer must act.',
      );
    }

    // 0b. An approval level is decided only by that level. A higher authority
    //     cannot act for a lower one, and no other role can leave the stage.
    const levelAuthority: Partial<Record<ProjectStatus, UserRole>> = {
      [ProjectStatus.DISTRICT_APPROVAL]: UserRole.DISTRICT_OFFICER,
      [ProjectStatus.STATE_APPROVAL]: UserRole.STATE_OFFICER,
      [ProjectStatus.CENTRAL_APPROVAL]: UserRole.CENTRAL_OFFICER,
    };
    const levelRole = levelAuthority[fromStatus];
    if (levelRole && actor.role !== levelRole) {
      throw new ForbiddenException(
        `Forbidden: Only the ${levelRole} can decide a project at ${fromStatus}`,
      );
    }
    if (levelRole) {
      return;
    }

    // 1. Strict PIA Enforcement:
    // PIA accounts are purely applicants. They can only submit DRAFT -> SUBMITTED
    // or withdraw/hold their draft (DRAFT -> ON_HOLD).
    // All post-SUBMITTED government statutory transitions are strictly 403 Forbidden.
    if (isPiaActor) {
      if (
        fromStatus === ProjectStatus.DRAFT &&
        (toStatus === ProjectStatus.SUBMITTED || toStatus === ProjectStatus.ON_HOLD)
      ) {
        return;
      }
      // Taking its own paused or rejected proposal back to draft. Any new
      // submission is reviewed from the start (see updateStatus for checks).
      if (
        toStatus === ProjectStatus.DRAFT &&
        (fromStatus === ProjectStatus.ON_HOLD || fromStatus === ProjectStatus.REJECTED)
      ) {
        return;
      }
      throw new ForbiddenException(
        'Forbidden: Project Implementing Agency accounts cannot execute statutory government lifecycle transitions.',
      );
    }

    // 2. Submission by Government / Admin
    if (toStatus === ProjectStatus.SUBMITTED) {
      return;
    }

    // 3. Preliminary Scrutiny
    if (toStatus === ProjectStatus.UNDER_SCRUTINY) {
      const allowedRoles: UserRole[] = [
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Statutory preliminary scrutiny requires LAND_ACQUISITION_OFFICER or authorized administrative authority',
        );
      }
      return;
    }

    // 4. Document & Cadastral Verification
    if (toStatus === ProjectStatus.DOCUMENT_VERIFICATION) {
      const allowedRoles: UserRole[] = [
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.VERIFICATION_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Document and cadastral verification requires VERIFICATION_OFFICER, LAND_ACQUISITION_OFFICER, or authorized authority',
        );
      }
      return;
    }

    // 5. District Statutory Clearance
    if (toStatus === ProjectStatus.DISTRICT_APPROVAL) {
      const allowedRoles: UserRole[] = [
        UserRole.DISTRICT_OFFICER,
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'District statutory approval requires DISTRICT_OFFICER or authorized administrative authority',
        );
      }
      return;
    }

    // 6. State Statutory Clearance
    if (toStatus === ProjectStatus.STATE_APPROVAL) {
      const allowedRoles: UserRole[] = [
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'State statutory approval requires STATE_OFFICER or authorized administrative authority',
        );
      }
      return;
    }

    // 7. Central Statutory Clearance
    if (toStatus === ProjectStatus.CENTRAL_APPROVAL) {
      const allowedRoles: UserRole[] = [
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Central statutory approval requires CENTRAL_OFFICER or Central Administrator',
        );
      }
      return;
    }

    // 8. Section 11 Preliminary Notification
    if (toStatus === ProjectStatus.NOTIFICATION_ISSUED) {
      const allowedRoles: UserRole[] = [
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Issuing statutory preliminary notification requires LAND_ACQUISITION_OFFICER, DISTRICT_OFFICER, or competent authority',
        );
      }
      return;
    }

    // 9. Section 23 Statutory Award Declaration
    if (toStatus === ProjectStatus.AWARD_DECLARED) {
      const allowedRoles: UserRole[] = [
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Statutory award declaration requires LAND_ACQUISITION_OFFICER, DISTRICT_OFFICER, or competent authority',
        );
      }
      return;
    }

    // 10. Compensation Assessment Determination
    if (toStatus === ProjectStatus.COMPENSATION_ASSESSED) {
      const allowedRoles: UserRole[] = [
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.FINANCE_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Compensation assessment requires FINANCE_OFFICER, LAND_ACQUISITION_OFFICER, or competent authority',
        );
      }
      return;
    }

    // 11. Compensation Disbursed (PFMS / Treasury)
    if (toStatus === ProjectStatus.COMPENSATION_DISBURSED) {
      const allowedRoles: UserRole[] = [
        UserRole.FINANCE_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Compensation disbursement requires FINANCE_OFFICER or authorized treasury authority',
        );
      }
      return;
    }

    // 12. Possession Pending
    if (toStatus === ProjectStatus.POSSESSION_PENDING) {
      const allowedRoles: UserRole[] = [
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.FINANCE_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Initiating possession proceedings requires LAND_ACQUISITION_OFFICER or competent authority',
        );
      }
      return;
    }

    // 13. Section 38 Physical Land Possession Taken
    if (toStatus === ProjectStatus.POSSESSION_COMPLETED) {
      const allowedRoles: UserRole[] = [
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Executing Section 38 statutory land handover requires LAND_ACQUISITION_OFFICER or competent authority',
        );
      }
      return;
    }

    // 14. Rehabilitation & Resettlement In Progress
    if (toStatus === ProjectStatus.R_AND_R_IN_PROGRESS) {
      const allowedRoles: UserRole[] = [
        UserRole.R_AND_R_OFFICER,
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Managing R&R schemes requires R_AND_R_OFFICER or competent authority',
        );
      }
      return;
    }

    // 15. Final Statutory Project Completion
    if (toStatus === ProjectStatus.COMPLETED) {
      const allowedRoles: UserRole[] = [
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Statutory project completion requires LAND_ACQUISITION_OFFICER, DISTRICT_OFFICER, or competent authority',
        );
      }
      return;
    }

    // 16. Rejection / Hold Authority
    if (toStatus === ProjectStatus.REJECTED || toStatus === ProjectStatus.ON_HOLD) {
      const allowedRoles: UserRole[] = [
        UserRole.LAND_ACQUISITION_OFFICER,
        UserRole.DISTRICT_OFFICER,
        UserRole.STATE_OFFICER,
        UserRole.CENTRAL_OFFICER,
      ];
      if (!allowedRoles.includes(actor.role)) {
        throw new ForbiddenException(
          'Statutory rejection or stay requires authorized government authority',
        );
      }
    }
  }

  // ============================================================================
  // RESPONSE MAPPERS
  // ============================================================================

  private mapToProjectResponse(p: any): ProjectResponseDto {
    return {
      id: p.id,
      code: p.code,
      title: p.title,
      description: p.description || null,
      category: p.category,
      status: p.status,
      implementingAgencyOrgId: p.implementingAgencyOrgId,
      implementingAgency: p.implementingAgencyOrg
        ? {
            id: p.implementingAgencyOrg.id,
            name: p.implementingAgencyOrg.name,
            code: p.implementingAgencyOrg.code || null,
            state: p.implementingAgencyOrg.state || null,
            district: p.implementingAgencyOrg.district || null,
          }
        : undefined,
      state: p.state,
      districts: p.districts as string[],
      totalAreaHectares: Number(p.totalAreaHectares) || 0,
      estimatedCompensationInr: Number(p.estimatedCompensationInr) || 0,
      disbursedCompensationInr: Number(p.disbursedCompensationInr) || 0,
      spatialBounds: p.spatialBounds || null,
      notifiedOn: p.notifiedOn || null,
      targetCompletionOn: p.targetCompletionOn || null,
      metadata: p.metadata || null,
      isActive: p.isActive,
      parcelCount: p._count?.parcels ?? 0,
      documentCount: p._count?.documents ?? 0,
      workflowTaskCount: p._count?.workflowTasks ?? 0,
      affectedHouseholdCount: p._count?.affectedHouseholds ?? 0,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }

  private mapToProjectDetailResponse(p: any): ProjectDetailResponseDto {
    const base = this.mapToProjectResponse(p);
    return {
      ...base,
      assignments: (p.assignments || []).map((a: any) => ({
        id: a.id,
        userId: a.userId,
        userName: a.user?.fullName || 'Assigned Officer',
        userEmail: a.user?.email || '',
        role: a.role,
        assignedAt: a.assignedAt,
        isActive: a.isActive,
      })),
      latestSubmission: p.submissions?.[0]
        ? {
            version: p.submissions[0].version,
            outcome: p.submissions[0].outcome,
            submittedAt: p.submissions[0].submittedAt,
            submittedBy: p.submissions[0].submittedBy ?? null,
            decidedAt: p.submissions[0].decidedAt ?? null,
            decidedBy: p.submissions[0].decidedBy ?? null,
            decisionRemarks: p.submissions[0].decisionRemarks ?? null,
          }
        : null,
    };
  }

  private async getActorOrganization(orgId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
    });
    if (!org) {
      throw new NotFoundException(`Organization with ID "${orgId}" not found`);
    }
    return org;
  }

  private async logAudit(params: {
    actorId?: string;
    action: string;
    entityType: string;
    entityId: string;
    organizationId?: string;
    previousState?: any;
    newState?: any;
  }) {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: params.actorId || null,
          action: params.action,
          entityType: params.entityType,
          entityId: params.entityId,
          organizationId: params.organizationId || null,
          previousState: params.previousState || Prisma.JsonNull,
          newState: params.newState || Prisma.JsonNull,
        },
      });
    } catch (err) {
      this.logger.error(`Failed to record audit log: ${err}`);
    }
  }
}
