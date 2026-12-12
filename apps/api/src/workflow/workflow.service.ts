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
  NotificationType,
  Prisma,
  ProjectStatus,
  UserRole,
  WorkflowPriority,
  WorkflowSlaStatus,
  WorkflowTaskStatus,
} from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { JurisdictionService } from '../jurisdiction/jurisdiction.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import {
  AddWorkflowCommentDto,
  AssignQueuedTaskDto,
  CompleteWorkflowTaskDto,
  HoldWorkflowTaskDto,
  ReassignWorkflowTaskDto,
  RejectWorkflowTaskDto,
  WorkflowTaskQueryDto,
} from './dto/workflow-task.dto';

/** Task states in which a decision can still be taken. */
const OPEN_TASK_STATUSES: WorkflowTaskStatus[] = [
  WorkflowTaskStatus.PENDING,
  WorkflowTaskStatus.IN_REVIEW,
  WorkflowTaskStatus.ON_HOLD,
];

/** A PIA is identified by either its account type or its role (see projects.service). */
function isPiaActor(actor: { accountType?: AccountType | string; role: UserRole | string }): boolean {
  return actor.accountType === AccountType.PIA_USER || actor.role === UserRole.PROJECT_IMPLEMENTING_AGENCY;
}

/** The officer who created the work a task reviews (maker), stored in task metadata. */
function taskMakerId(task: { metadata?: unknown }): string | null {
  const meta = task.metadata as { makerId?: unknown } | null | undefined;
  return meta && typeof meta.makerId === 'string' ? meta.makerId : null;
}

export interface RoutedTaskSpec {
  projectId: string;
  projectTitle: string;
  projectCode: string;
  projectState: string;
  projectDistricts: string[];
  currentStage: ProjectStatus;
  targetStage?: ProjectStatus;
  taskType: string;
  title: string;
  description: string;
  preferredRole: UserRole;
  slaDays?: number;
  priority?: WorkflowPriority;
}

export interface ResolvedRoute {
  spec: RoutedTaskSpec;
  /** Null when nobody in the project's jurisdiction can take the task: it is queued. */
  officer: { id: string; organizationId: string; fullName: string } | null;
}

/** Project fields needed to check a candidate officer against a task's project. */
type TaskProjectRef = { state?: string | null; districts?: unknown } | null | undefined;

@Injectable()
export class WorkflowService {
  private readonly logger = new Logger(WorkflowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jurisdictionService: JurisdictionService,
  ) {}

  /**
   * List workflow tasks scoped to caller jurisdiction and role.
   */
  async findAll(query: WorkflowTaskQueryDto, actor: AuthenticatedUser) {
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.WorkflowTaskWhereInput = {};

    if (query.projectId) {
      where.projectId = query.projectId;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.taskType) {
      where.taskType = query.taskType;
    }
    if (query.assignedOfficerId) {
      where.assignedOfficerId = query.assignedOfficerId;
    }

    // PIA user scoping vs Government scoping
    if (isPiaActor(actor)) {
      where.project = {
        implementingAgencyOrgId: actor.organizationId,
      };
    } else if (!scope.isCentral) {
      const allowedDistricts = scope.districts || [];
      const districtConditions: Prisma.WorkflowTaskWhereInput[] = [];

      if (scope.userId) {
        districtConditions.push({ assignedOfficerId: scope.userId });
      }
      if (scope.organizationId) {
        districtConditions.push({ assignedOrgId: scope.organizationId });
      }
      if (scope.state) {
        districtConditions.push({
          project: {
            state: { equals: scope.state, mode: 'insensitive' },
          },
        });
      }
      if (allowedDistricts.length > 0) {
        for (const dist of allowedDistricts) {
          districtConditions.push({
            project: {
              districts: {
                array_contains: dist,
              },
            },
          });
        }
      }

      if (districtConditions.length > 0) {
        where.OR = districtConditions;
      }
    }

    const [total, items] = await Promise.all([
      this.prisma.workflowTask.count({ where }),
      this.prisma.workflowTask.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
        include: {
          project: {
            select: {
              id: true,
              code: true,
              title: true,
              status: true,
              state: true,
              districts: true,
              implementingAgencyOrgId: true,
            },
          },
          assignedOfficer: {
            select: {
              id: true,
              fullName: true,
              email: true,
              role: true,
              designation: true,
            },
          },
          assignedOrg: {
            select: {
              id: true,
              name: true,
              code: true,
              type: true,
              state: true,
              district: true,
            },
          },
          history: {
            take: 5,
            orderBy: { createdAt: 'desc' },
            include: {
              performedBy: {
                select: {
                  id: true,
                  fullName: true,
                  role: true,
                },
              },
            },
          },
        },
      }),
    ]);

    // Secondary jurisdiction filter to guarantee zero leakage
    const scopedItems = items.filter((task) =>
      this.jurisdictionService.canAccessWorkflowTask(scope, task),
    );

    return {
      items: scopedItems,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Get single workflow task by ID with jurisdiction verification.
   */
  async findOne(id: string, actor: AuthenticatedUser) {
    const task = await this.prisma.workflowTask.findUnique({
      where: { id },
      include: {
        project: {
          include: {
            implementingAgencyOrg: true,
          },
        },
        assignedOfficer: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
            designation: true,
          },
        },
        assignedOrg: true,
        history: {
          orderBy: { createdAt: 'desc' },
          include: {
            performedBy: {
              select: {
                id: true,
                fullName: true,
                role: true,
              },
            },
          },
        },
        comments: {
          orderBy: { createdAt: 'desc' },
          include: {
            author: {
              select: {
                id: true,
                fullName: true,
                role: true,
              },
            },
          },
        },
      },
    });

    if (!task) {
      throw new NotFoundException(`Workflow task with ID "${id}" not found`);
    }

    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    if (!this.jurisdictionService.canAccessWorkflowTask(scope, task)) {
      throw new ForbiddenException(
        'Forbidden: You do not have jurisdictional authority to view this workflow task',
      );
    }

    // PIA user cannot view internal comments
    if (isPiaActor(actor)) {
      return {
        ...task,
        comments: task.comments.filter((c) => !c.isInternalOnly),
      };
    }

    return task;
  }

  /**
   * Get the active workflow task for a specific project.
   */
  async getByProjectId(projectId: string, actor: AuthenticatedUser) {
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    const task = await this.prisma.workflowTask.findFirst({
      where: {
        projectId,
        status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.IN_REVIEW] },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        project: true,
        assignedOfficer: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
            designation: true,
          },
        },
        assignedOrg: true,
        history: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
      },
    });

    if (!task) return null;

    if (!this.jurisdictionService.canAccessWorkflowTask(scope, task)) {
      throw new ForbiddenException('Forbidden: Task outside authorized jurisdiction');
    }

    return task;
  }

  /**
   * Complete a workflow task (marks task COMPLETED).
   * Note: As per architecture rules, completing a task records the decision
   * and does NOT automatically execute a ProjectStatus transition.
   */
  async completeTask(
    id: string,
    dto: CompleteWorkflowTaskDto,
    actor: AuthenticatedUser,
  ) {
    if (isPiaActor(actor)) {
      throw new ForbiddenException('PIA users cannot complete government workflow tasks');
    }

    const task = await this.findOne(id, actor);

    // Ensure actor is the assigned officer or an authorized jurisdiction officer
    this.assertOfficerTaskAuthority(task, actor);
    await this.assertTaskEvidence(task);

    const updated = await this.prisma.workflowTask.update({
      where: { id },
      data: {
        status: WorkflowTaskStatus.COMPLETED,
        slaStatus: WorkflowSlaStatus.COMPLETED,
        completedAt: new Date(),
        remarks: dto.remarks || task.remarks,
        history: {
          create: {
            action: 'COMPLETED',
            fromStatus: task.status,
            toStatus: WorkflowTaskStatus.COMPLETED,
            performedById: actor.id,
            remarks: dto.remarks || 'Task completed by assigned officer',
          },
        },
      },
      include: {
        history: true,
      },
    });

    this.logger.log(`Workflow task ${id} marked COMPLETED by officer ${actor.id}`);
    await this.recordDecision(task, actor, 'WORKFLOW_COMPLETED', WorkflowTaskStatus.COMPLETED, dto.remarks);
    return updated;
  }

  /**
   * A verification task is complete only when its subject exists: the survey needs the affected
   * parcels drawn on the cadastre, the revenue check needs the project's parcels.
   */
  private async assertTaskEvidence(task: { taskType: string; projectId: string }) {
    if (task.taskType !== 'SURVEY_VERIFICATION' && task.taskType !== 'REVENUE_VERIFICATION') return;
    const parcels = await this.prisma.parcel.findMany({
      where: { projectId: task.projectId, isActive: true },
      select: { surveyNumber: true, spatialGeometry: true },
    });
    if (task.taskType === 'SURVEY_VERIFICATION') {
      if (!parcels.some((p) => p.spatialGeometry !== null)) {
        throw new ConflictException('Record the affected parcels with their boundaries (Land parcels) before completing the survey');
      }
      return;
    }
    if (parcels.length === 0) throw new ConflictException('The project has no parcels yet: nothing to verify against the land records');
  }

  /**
   * Reject / Remand a workflow task.
   */
  async rejectTask(
    id: string,
    dto: RejectWorkflowTaskDto,
    actor: AuthenticatedUser,
  ) {
    if (isPiaActor(actor)) {
      throw new ForbiddenException('PIA users cannot reject government workflow tasks');
    }

    const task = await this.findOne(id, actor);
    this.assertOfficerTaskAuthority(task, actor);

    const updated = await this.prisma.workflowTask.update({
      where: { id },
      data: {
        status: WorkflowTaskStatus.REJECTED,
        remarks: dto.remarks,
        history: {
          create: {
            action: 'REJECTED',
            fromStatus: task.status,
            toStatus: WorkflowTaskStatus.REJECTED,
            performedById: actor.id,
            remarks: dto.remarks,
          },
        },
      },
    });

    await this.recordDecision(task, actor, 'WORKFLOW_REJECTED', WorkflowTaskStatus.REJECTED, dto.remarks);
    return updated;
  }

  /**
   * Put a workflow task on hold.
   */
  async holdTask(
    id: string,
    dto: HoldWorkflowTaskDto,
    actor: AuthenticatedUser,
  ) {
    if (isPiaActor(actor)) {
      throw new ForbiddenException('PIA users cannot place government workflow tasks on hold');
    }

    const task = await this.findOne(id, actor);
    this.assertOfficerTaskAuthority(task, actor);

    const updated = await this.prisma.workflowTask.update({
      where: { id },
      data: {
        status: WorkflowTaskStatus.ON_HOLD,
        remarks: dto.remarks,
        history: {
          create: {
            action: 'HOLD',
            fromStatus: task.status,
            toStatus: WorkflowTaskStatus.ON_HOLD,
            performedById: actor.id,
            remarks: dto.remarks,
          },
        },
      },
    });

    await this.recordDecision(task, actor, 'WORKFLOW_ON_HOLD', WorkflowTaskStatus.ON_HOLD, dto.remarks);
    return updated;
  }

  /**
   * Reassign a task to another authorized officer in the same jurisdiction.
   */
  async reassignTask(
    id: string,
    dto: ReassignWorkflowTaskDto,
    actor: AuthenticatedUser,
  ) {
    if (isPiaActor(actor)) {
      throw new ForbiddenException('PIA users cannot reassign government workflow tasks');
    }

    // Reassignment is an administrative act (Super Admin / State Super Admin,
    // inside their own jurisdiction). Whether District or State officers may
    // also reassign is policy question Q-14 and is not assumed here.
    if (actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Only an administrator can reassign workflow tasks');
    }
    if (!dto.remarks || !dto.remarks.trim()) {
      throw new BadRequestException('A reason is required when reassigning a workflow task');
    }

    const task = await this.findOne(id, actor);
    if (!OPEN_TASK_STATUSES.includes(task.status)) {
      throw new ConflictException(`Task is ${task.status} and can no longer be reassigned`);
    }
    if (!task.assignedOfficerId) {
      throw new ConflictException('This task is waiting in the unassigned queue; assign it instead of reassigning');
    }
    const newOfficer = await this.validateAssignee(task, dto.newOfficerId, actor);
    if (newOfficer.id === task.assignedOfficerId) {
      throw new BadRequestException('The task is already assigned to this officer');
    }

    const updated = await this.prisma.workflowTask.update({
      where: { id },
      data: {
        assignedOfficerId: newOfficer.id,
        assignedOrgId: newOfficer.organizationId,
        history: {
          create: {
            action: 'REASSIGNED',
            performedById: actor.id,
            remarks: dto.remarks || `Reassigned to ${newOfficer.fullName} (${newOfficer.role})`,
          },
        },
      },
    });

    await this.recordDecision(task, actor, 'WORKFLOW_REASSIGNED', task.status, dto.remarks, newOfficer.id);
    return updated;
  }

  /**
   * Tasks waiting for an officer because nobody suitable existed in the
   * project's jurisdiction when they were opened. Administrators only, and
   * only inside their own jurisdiction.
   */
  async findQueue(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Only an administrator can view the unassigned-task queue');
    }
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    const tasks = await this.prisma.workflowTask.findMany({
      where: { assignedOfficerId: null, status: { in: OPEN_TASK_STATUSES } },
      orderBy: [{ createdAt: 'asc' }],
      include: {
        project: {
          select: { id: true, code: true, title: true, status: true, state: true, districts: true, implementingAgencyOrgId: true },
        },
      },
    });
    const items = tasks.filter((t) => this.jurisdictionService.canAccessProject(scope, t.project));
    return { items, total: items.length };
  }

  /**
   * Assigns a queued task to an officer. Administrative act, with the same
   * rules as reassignment: same role, active, inside the project's
   * jurisdiction, never the maker of the work under review.
   */
  async assignQueuedTask(id: string, dto: AssignQueuedTaskDto, actor: AuthenticatedUser) {
    if (actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Only an administrator can assign a queued workflow task');
    }
    if (!dto.remarks || !dto.remarks.trim()) {
      throw new BadRequestException('A reason is required when assigning a queued workflow task');
    }
    const task = await this.findOne(id, actor);
    if (!OPEN_TASK_STATUSES.includes(task.status)) {
      throw new ConflictException(`Task is ${task.status} and can no longer be assigned`);
    }
    if (task.assignedOfficerId) {
      throw new ConflictException('This task already has an officer; use reassignment instead');
    }
    const officer = await this.validateAssignee(task, dto.officerId, actor);

    // The SLA clock starts when someone can actually work on the task.
    const dueAt = new Date(Date.now() + task.slaDays * 24 * 60 * 60 * 1000);
    const claimed = await this.prisma.workflowTask.updateMany({
      where: { id, assignedOfficerId: null, status: { in: OPEN_TASK_STATUSES } },
      data: { assignedOfficerId: officer.id, assignedOrgId: officer.organizationId, dueAt },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('This task was assigned by someone else a moment ago');
    }
    await this.prisma.workflowHistory.create({
      data: {
        taskId: id,
        action: 'ASSIGNED_FROM_QUEUE',
        performedById: actor.id,
        remarks: dto.remarks.trim(),
      },
    });
    await this.notifySafely({
      recipientId: officer.id,
      type: NotificationType.WORKFLOW_ASSIGNED,
      title: `New task: ${task.title}`,
      message: `You have been assigned "${task.title}" (${task.project?.code ?? 'project'}).`,
      entityType: 'WORKFLOW',
      entityId: id,
      linkUrl: `/dashboard/workflow/${id}`,
    });
    await this.recordDecision(task, actor, 'WORKFLOW_ASSIGNED_FROM_QUEUE', task.status, dto.remarks, officer.id);
    return this.prisma.workflowTask.findUnique({ where: { id } });
  }

  /**
   * The officer may hold this task: inside the administrator's jurisdiction,
   * active, not a PIA, the task's own role, inside the project's jurisdiction,
   * and not the maker of the work the task reviews.
   */
  private async validateAssignee(
    task: { assignedRoleId: UserRole; metadata?: unknown; project?: TaskProjectRef },
    officerId: string,
    actor: AuthenticatedUser,
  ) {
    const officer = await this.prisma.user.findUnique({
      where: { id: officerId },
      include: { organization: true },
    });
    if (!officer) {
      throw new NotFoundException(`Target officer "${officerId}" not found`);
    }
    const scope = await this.jurisdictionService.resolveEffectiveScope(actor);
    if (!this.jurisdictionService.canAccessUser(scope, officer)) {
      throw new ForbiddenException('Cannot assign to an officer outside authorized jurisdiction');
    }
    // The task keeps its role: work can only go to an officer who holds that
    // responsibility, inside the project's own jurisdiction.
    if (!officer.isActive || isPiaActor(officer) || officer.role !== task.assignedRoleId) {
      throw new ForbiddenException(
        `This task must be held by an active ${task.assignedRoleId}; the selected officer is ${officer.role}`,
      );
    }
    if (officer.id === taskMakerId(task)) {
      throw new ForbiddenException('A task cannot be assigned to the officer whose work it reviews');
    }
    if (!this.isOfficerInProjectJurisdiction(officer.organization, task.project)) {
      throw new ForbiddenException("The selected officer is outside this project's jurisdiction");
    }
    return officer;
  }

  /**
   * Add comment to workflow task.
   */
  async addComment(
    id: string,
    dto: AddWorkflowCommentDto,
    actor: AuthenticatedUser,
  ) {
    await this.findOne(id, actor);

    return this.prisma.workflowComment.create({
      data: {
        taskId: id,
        authorId: actor.id,
        comment: dto.comment,
        isInternalOnly: dto.isInternalOnly !== false,
      },
      include: {
        author: {
          select: {
            id: true,
            fullName: true,
            role: true,
          },
        },
      },
    });
  }

  /**
   * Finds, for every planned task, an active officer of the required role
   * inside the project's own jurisdiction: first an office in one of the
   * project's districts, then a state-level office of the project's state.
   * There is no national or administrator fallback: a task nobody can take is
   * queued (officer null) for an administrator to assign. Nobody can act on a
   * queued task, so the project cannot move past it until it is assigned.
   * `excludeUserId` (the officer causing the transition) is never chosen, so
   * nobody reviews their own work.
   */
  async resolveRouting(specs: RoutedTaskSpec[], excludeUserId: string): Promise<ResolvedRoute[]> {
    const resolved: ResolvedRoute[] = [];
    for (const spec of specs) {
      const officer = await this.findAuthorizedRegionalOfficer(
        spec.projectState,
        spec.projectDistricts,
        spec.preferredRole,
        excludeUserId,
      );
      resolved.push({ spec, officer: officer ?? null });
    }
    return resolved;
  }

  /** Creates a task routed by resolveRouting, or queues it when it has no officer. */
  async createRoutedTask(route: ResolvedRoute, makerId: string) {
    const { spec, officer } = route;
    if (!officer) return this.createQueuedTask(spec, makerId);
    const slaDays = spec.slaDays || 7;
    const dueAt = new Date(Date.now() + slaDays * 24 * 60 * 60 * 1000);

    const task = await this.prisma.workflowTask.create({
      data: {
        projectId: spec.projectId,
        currentStage: spec.currentStage,
        targetStage: spec.targetStage,
        taskType: spec.taskType,
        title: spec.title,
        description: spec.description,
        assignedRoleId: spec.preferredRole,
        assignedOfficerId: officer.id,
        assignedOrgId: officer.organizationId,
        status: WorkflowTaskStatus.PENDING,
        priority: spec.priority || WorkflowPriority.MEDIUM,
        slaDays,
        slaStatus: WorkflowSlaStatus.ON_TRACK,
        dueAt,
        availableActions: ['APPROVE', 'REJECT', 'HOLD'],
        metadata: { makerId },
        history: {
          create: {
            action: 'ASSIGNED',
            toStatus: WorkflowTaskStatus.PENDING,
            performedById: makerId,
            remarks: `Routed to ${officer.fullName} (${spec.preferredRole})`,
          },
        },
      },
    });

    await this.notifySafely({
      recipientId: officer.id,
      type: NotificationType.WORKFLOW_ASSIGNED,
      title: `New task: ${spec.title}`,
      message: `You have been assigned "${spec.title}" (${spec.projectCode}).`,
      entityType: 'WORKFLOW',
      entityId: task.id,
      linkUrl: `/dashboard/workflow/${task.id}`,
    });

    this.logger.log(`Created ${spec.taskType} task for project ${spec.projectCode} assigned to officer ${officer.id}`);
    return task;
  }

  /**
   * Opens a task nobody holds yet and tells the administrators responsible
   * for the project's jurisdiction. The task blocks its stage until assigned.
   */
  private async createQueuedTask(spec: RoutedTaskSpec, makerId: string) {
    const slaDays = spec.slaDays || 7;
    const task = await this.prisma.workflowTask.create({
      data: {
        projectId: spec.projectId,
        currentStage: spec.currentStage,
        targetStage: spec.targetStage,
        taskType: spec.taskType,
        title: spec.title,
        description: spec.description,
        assignedRoleId: spec.preferredRole,
        assignedOfficerId: null,
        assignedOrgId: null,
        status: WorkflowTaskStatus.PENDING,
        priority: spec.priority || WorkflowPriority.MEDIUM,
        slaDays,
        slaStatus: WorkflowSlaStatus.ON_TRACK,
        dueAt: new Date(Date.now() + slaDays * 24 * 60 * 60 * 1000),
        availableActions: ['APPROVE', 'REJECT', 'HOLD'],
        metadata: { makerId },
        history: {
          create: {
            action: 'QUEUED',
            toStatus: WorkflowTaskStatus.PENDING,
            performedById: makerId,
            remarks: `No active ${spec.preferredRole} in this project's jurisdiction; waiting for an administrator to assign it`,
          },
        },
      },
    });

    try {
      // Administrators are scoped by geography only, so the agency is irrelevant here.
      const project = { id: spec.projectId, state: spec.projectState, districts: spec.projectDistricts, implementingAgencyOrgId: '' };
      const admins = await this.prisma.user.findMany({
        where: { role: UserRole.SUPER_ADMIN, isActive: true },
        select: { id: true, role: true, accountType: true, organizationId: true },
      });
      for (const admin of admins) {
        const scope = await this.jurisdictionService.resolveEffectiveScope(admin);
        if (!this.jurisdictionService.canAccessProject(scope, project)) continue;
        await this.notifySafely({
          recipientId: admin.id,
          type: NotificationType.WORKFLOW_ASSIGNED,
          title: `Unassigned task: ${spec.title}`,
          message: `No active ${spec.preferredRole} is available for "${spec.title}" (${spec.projectCode}). Assign an officer from the queue.`,
          entityType: 'WORKFLOW',
          entityId: task.id,
          linkUrl: `/dashboard/workflow/${task.id}`,
        });
      }
    } catch (err) {
      this.logger.error(`Queue notification for task ${task.id} failed: ${(err as Error).message}`);
    }

    this.logger.warn(`Queued ${spec.taskType} task for project ${spec.projectCode}: no ${spec.preferredRole} available`);
    return task;
  }

  /**
   * Stage-task gate for project status changes. While the project has open
   * tasks for its current stage, only an officer holding one of them may move
   * the project, and never the maker of the work under review. Returns the
   * task the move settles (null when the stage has no open task).
   */
  async assertStageTaskHolder(
    project: { id: string; status: ProjectStatus },
    targetStatus: ProjectStatus,
    actor: AuthenticatedUser,
  ) {
    const open = await this.prisma.workflowTask.findMany({
      where: { projectId: project.id, currentStage: project.status, status: { in: OPEN_TASK_STATUSES } },
      include: { assignedOfficer: { select: { fullName: true } } },
      orderBy: { createdAt: 'asc' },
    });
    if (open.length === 0) return null;

    const held = open.filter((t) => t.assignedOfficerId === actor.id);
    if (held.length === 0) {
      const holders = [
        ...new Set(
          open.map((t) =>
            t.assignedOfficerId
              ? `${t.assignedOfficer?.fullName ?? 'an officer'} (${t.assignedRoleId})`
              : `an unassigned ${t.assignedRoleId} task awaiting an administrator`,
          ),
        ),
      ];
      throw new ForbiddenException(
        `This stage is assigned to ${holders.join(', ')}. Only the assigned officer can move the project.`,
      );
    }
    // Rejecting, holding and returning for correction are open to whoever
    // holds a task at the stage; moving forward needs the task for that step.
    const isStop =
      targetStatus === ProjectStatus.REJECTED ||
      targetStatus === ProjectStatus.ON_HOLD ||
      targetStatus === ProjectStatus.DRAFT;
    const task =
      held.find((t) => t.targetStage === targetStatus) ??
      (isStop ? held[0] : undefined) ??
      held.find((t) => !t.targetStage);
    if (!task) {
      throw new ForbiddenException(
        `Your task at this stage leads to ${held.map((t) => t.targetStage).join(', ')}, not ${targetStatus}`,
      );
    }
    if (taskMakerId(task) === actor.id) {
      throw new ForbiddenException('You cannot decide on a task that reviews your own submission');
    }
    return task;
  }

  /** Records the outcome of a stage task settled by a project status change. */
  async settleStageTask(
    task: { id: string; status: WorkflowTaskStatus },
    targetStatus: ProjectStatus,
    actor: AuthenticatedUser,
    remarks?: string,
  ) {
    if (targetStatus === ProjectStatus.DRAFT) {
      // Returned for correction: the officer's step is done; the proposal goes
      // back to its maker and a fresh task opens when it is submitted again.
      await this.prisma.workflowTask.update({
        where: { id: task.id },
        data: {
          status: WorkflowTaskStatus.COMPLETED,
          completedAt: new Date(),
          slaStatus: WorkflowSlaStatus.COMPLETED,
          history: {
            create: {
              action: 'RETURNED_FOR_CORRECTION',
              fromStatus: task.status,
              toStatus: WorkflowTaskStatus.COMPLETED,
              performedById: actor.id,
              remarks: remarks || 'Returned to the implementing agency for correction',
            },
          },
        },
      });
      return;
    }
    const toStatus =
      targetStatus === ProjectStatus.REJECTED
        ? WorkflowTaskStatus.REJECTED
        : targetStatus === ProjectStatus.ON_HOLD
          ? WorkflowTaskStatus.ON_HOLD
          : WorkflowTaskStatus.COMPLETED;
    const closes = toStatus !== WorkflowTaskStatus.ON_HOLD;
    await this.prisma.workflowTask.update({
      where: { id: task.id },
      data: {
        status: toStatus,
        ...(closes ? { completedAt: new Date(), slaStatus: WorkflowSlaStatus.COMPLETED } : {}),
        history: {
          create: {
            action: toStatus === WorkflowTaskStatus.COMPLETED ? 'COMPLETED' : toStatus,
            fromStatus: task.status,
            toStatus,
            performedById: actor.id,
            remarks: remarks || `Project moved to ${targetStatus}`,
          },
        },
      },
    });
  }

  /**
   * Closes every other open task at a stage the project has left by being
   * returned or rejected, so that no stale task can later move it. Each
   * closure is recorded in the task's history.
   */
  async closeOtherStageTasks(
    projectId: string,
    stage: ProjectStatus,
    exceptTaskId: string | null,
    actor: AuthenticatedUser,
    reason: string,
  ) {
    const stale = await this.prisma.workflowTask.findMany({
      where: {
        projectId,
        currentStage: stage,
        status: { in: OPEN_TASK_STATUSES },
        ...(exceptTaskId ? { id: { not: exceptTaskId } } : {}),
      },
      select: { id: true, status: true },
    });
    for (const t of stale) {
      await this.prisma.workflowTask.update({
        where: { id: t.id },
        data: {
          status: WorkflowTaskStatus.REJECTED,
          completedAt: new Date(),
          slaStatus: WorkflowSlaStatus.COMPLETED,
          history: {
            create: {
              action: 'CLOSED',
              fromStatus: t.status,
              toStatus: WorkflowTaskStatus.REJECTED,
              performedById: actor.id,
              remarks: reason,
            },
          },
        },
      });
    }
  }

  /**
   * Officer of `role` in the project's districts, else in a state-level office
   * of the project's state. Never outside the project's jurisdiction.
   */
  private async findAuthorizedRegionalOfficer(
    state: string,
    districts: string[],
    role: UserRole,
    excludeUserId?: string,
  ) {
    const base: Prisma.UserWhereInput = {
      role,
      isActive: true,
      accountType: AccountType.GOVERNMENT_OFFICER,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    };
    if (districts.length > 0) {
      const districtOfficer = await this.prisma.user.findFirst({
        where: {
          ...base,
          organization: {
            isActive: true,
            state: { equals: state, mode: 'insensitive' },
            OR: districts.map((d) => ({ district: { equals: d, mode: 'insensitive' as const } })),
          },
        },
        orderBy: { createdAt: 'asc' },
      });
      if (districtOfficer) return districtOfficer;
    }

    return this.prisma.user.findFirst({
      where: {
        ...base,
        organization: {
          isActive: true,
          state: { equals: state, mode: 'insensitive' },
          OR: [{ district: null }, { district: '' }],
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** True when an office covers the project: same state and (if district-level) one of its districts. */
  private isOfficerInProjectJurisdiction(
    org: { state?: string | null; district?: string | null } | null | undefined,
    project: { state?: string | null; districts?: unknown } | null | undefined,
  ): boolean {
    if (!org || !project) return false;
    const norm = (v?: string | null) => (v ?? '').trim().toLowerCase();
    if (!org.state) return false; // central offices are not routed operational tasks
    if (norm(org.state) !== norm(project.state)) return false;
    if (!org.district) return true;
    const districts = Array.isArray(project.districts) ? (project.districts as string[]) : [];
    return districts.some((d) => norm(d) === norm(org.district));
  }

  private async notifySafely(data: Prisma.NotificationUncheckedCreateInput) {
    try {
      await this.prisma.notification.create({ data });
    } catch (err) {
      this.logger.error(`Notification for task ${data.entityId} failed: ${(err as Error).message}`);
    }
  }

  /**
   * Records the decision in the audit trail and notifies the people it affects.
   * Best-effort: a failure here is logged loudly but never undoes the decision.
   * The implementing agency is told the new status only; officer remarks can be
   * internal, so they are never copied into its notification.
   */
  private async recordDecision(
    task: { id: string; title: string; projectId: string; status: string; assignedOfficerId: string | null; project?: { code?: string; implementingAgencyOrgId?: string } | null },
    actor: AuthenticatedUser,
    action:
      | 'WORKFLOW_COMPLETED'
      | 'WORKFLOW_REJECTED'
      | 'WORKFLOW_ON_HOLD'
      | 'WORKFLOW_REASSIGNED'
      | 'WORKFLOW_ASSIGNED_FROM_QUEUE',
    toStatus: string,
    remarks?: string,
    newOfficerId?: string,
  ): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: actor.id,
          organizationId: actor.organizationId,
          action,
          entityType: 'WorkflowTask',
          entityId: task.id,
          previousState: { status: task.status, assignedOfficerId: task.assignedOfficerId },
          newState: {
            status: toStatus,
            projectId: task.projectId,
            ...(newOfficerId ? { assignedOfficerId: newOfficerId } : {}),
            ...(remarks ? { remarks } : {}),
          },
        },
      });

      const projectCode = task.project?.code ?? 'project';
      const verb = {
        WORKFLOW_COMPLETED: 'completed',
        WORKFLOW_REJECTED: 'returned / rejected',
        WORKFLOW_ON_HOLD: 'placed on hold',
        WORKFLOW_REASSIGNED: 'reassigned',
        WORKFLOW_ASSIGNED_FROM_QUEUE: 'assigned',
      }[action];
      const isAssignment = action === 'WORKFLOW_REASSIGNED' || action === 'WORKFLOW_ASSIGNED_FROM_QUEUE';
      const link = `/dashboard/workflow/${task.id}`;
      // A queue assignment already notified the new officer directly.
      const officerIds = new Set<string>(
        [task.assignedOfficerId, action === 'WORKFLOW_REASSIGNED' ? newOfficerId : null].filter(
          (v): v is string => !!v,
        ),
      );
      officerIds.delete(actor.id);
      const notes: Prisma.NotificationCreateManyInput[] = [...officerIds].map((recipientId) => ({
        recipientId,
        type: isAssignment ? NotificationType.WORKFLOW_ASSIGNED : NotificationType.STATUS_CHANGE,
        title: `Task ${verb}: ${task.title}`,
        message: `${actor.fullName} ${verb} "${task.title}" (${projectCode}).${remarks ? ` Remarks: ${remarks}` : ''}`,
        entityType: 'WORKFLOW',
        entityId: task.id,
        linkUrl: link,
      }));
      if (!isAssignment && task.project?.implementingAgencyOrgId) {
        const piaUsers = await this.prisma.user.findMany({
          where: { organizationId: task.project.implementingAgencyOrgId, isActive: true, id: { not: actor.id } },
          select: { id: true },
        });
        for (const u of piaUsers) {
          notes.push({
            recipientId: u.id,
            type: NotificationType.STATUS_CHANGE,
            title: `Approval step ${verb}: ${projectCode}`,
            message: `The government review step "${task.title}" for ${projectCode} is now ${toStatus.replace(/_/g, ' ')}.`,
            entityType: 'PROJECT',
            entityId: task.projectId,
            linkUrl: `/dashboard/projects/${task.projectId}`,
          });
        }
      }
      if (notes.length) await this.prisma.notification.createMany({ data: notes });
    } catch (err) {
      this.logger.error(`Audit/notification for ${action} on task ${task.id} failed: ${(err as Error).message}`);
    }
  }

  /**
   * Only the officer the task is assigned to may decide it. Administrators
   * manage assignments but take no operational decisions; seniority, a shared
   * role or a shared jurisdiction give no right to act on someone else's task.
   */
  private assertOfficerTaskAuthority(task: any, actor: AuthenticatedUser) {
    if (!OPEN_TASK_STATUSES.includes(task.status)) {
      throw new ConflictException(`Task is already ${task.status}`);
    }
    if (actor.role === UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Administrators cannot take workflow decisions; reassign the task instead');
    }
    if (!task.assignedOfficerId) {
      throw new ForbiddenException('This task is waiting for an administrator to assign an officer');
    }
    if (task.assignedOfficerId !== actor.id) {
      throw new ForbiddenException('Forbidden: This task is assigned to another officer');
    }
    if (taskMakerId(task) === actor.id) {
      throw new ForbiddenException('You cannot decide on a task that reviews your own submission');
    }
  }
}
