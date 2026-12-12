import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'crypto';
import {
  AccountType,
  DocumentCategory,
  DocumentVerificationStatus,
  NotificationType,
  Prisma,
  ProjectStatus,
  UserRole,
  WorkflowTaskStatus,
} from '@prisma/client';
import { PrivateStorageService } from '../storage/private-storage.service';
import { UploadedFileLike, validateCitizenDocument } from '../storage/file-validation';
import { DecideDocumentDto, UploadDocumentDto } from './dto/document-write.dto';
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
    private readonly storage: PrivateStorageService,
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
  // ==========================================================================
  // Writes: upload, new version, officer verification, download
  // ==========================================================================

  /** The project, if the actor's jurisdiction covers it (else 404, no existence leak). */
  private async scopedProject(projectId: string, actor: AuthenticatedUser) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { assignments: { where: { isActive: true }, select: { userId: true, isActive: true } } },
    });
    const scope = await this.jurisdiction.resolveEffectiveScope(actor);
    if (!project || !this.jurisdiction.canAccessProject(scope, project)) throw new NotFoundException('Project not found');
    return project;
  }

  /** Who may add records to a project, and which. Administrators and viewers never do. */
  private assertMayUpload(actor: AuthenticatedUser, project: { status: ProjectStatus; implementingAgencyOrgId: string }, category: DocumentCategory) {
    if (actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.VIEWER || actor.accountType === AccountType.CITIZEN) {
      throw new ForbiddenException('Only the implementing agency and the responsible officers add project documents');
    }
    if (project.status === ProjectStatus.COMPLETED) throw new ConflictException('The project is completed; its records are closed');
    if (isPia(actor)) {
      if (actor.organizationId !== project.implementingAgencyOrgId) throw new ForbiddenException('Not your agency’s project');
      if (!PIA_CATEGORIES.includes(category)) {
        throw new ForbiddenException(`An implementing agency uploads ${PIA_CATEGORIES.map((c) => c.toLowerCase().replace(/_/g, ' ')).join(', ')} documents only`);
      }
      if (!PIA_STAGES.includes(project.status)) {
        throw new ConflictException('The agency adds documents only until verification is over');
      }
    }
  }

  private storageKey(projectId: string, documentId: string, version: number, ext: string) {
    return `project-documents/${projectId}/${documentId}-v${version}.${ext}`;
  }

  async upload(dto: UploadDocumentDto, file: UploadedFileLike | undefined, actor: AuthenticatedUser) {
    const project = await this.scopedProject(dto.projectId, actor);
    this.assertMayUpload(actor, project, dto.category);
    if (dto.parcelId) {
      const parcel = await this.prisma.parcel.findFirst({ where: { id: dto.parcelId, projectId: project.id } });
      if (!parcel) throw new BadRequestException('That parcel is not part of this project');
    }
    const f = validateCitizenDocument(file);
    const id = randomUUID();
    const key = this.storageKey(project.id, id, 1, f.extension);
    await this.storage.put(key, f.buffer, f.mimeType);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.document.create({
          data: {
            id,
            documentNumber: `DOC-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`,
            title: dto.title.trim(),
            category: dto.category,
            projectId: project.id,
            parcelId: dto.parcelId ?? null,
            fileName: f.fileName,
            fileType: f.extension === 'pdf' ? 'PDF' : 'IMAGE',
            fileSizeKb: Math.max(1, Math.ceil(f.sizeBytes / 1024)),
            mimeType: f.mimeType,
            storageProvider: this.storage.driverName ?? 'private',
            storageBucket: 'private',
            storageKey: key,
            checksumSha256: f.checksumSha256,
            isInternalOnly: !isPia(actor) && !!dto.internalOnly,
            uploadedById: actor.id,
            remarks: dto.remarks?.trim() || null,
            versions: {
              create: {
                versionNumber: 1,
                fileName: f.fileName,
                fileSizeKb: Math.max(1, Math.ceil(f.sizeBytes / 1024)),
                mimeType: f.mimeType,
                storageKey: key,
                checksumSha256: f.checksumSha256,
                uploadedById: actor.id,
                remarks: dto.remarks?.trim() || null,
              },
            },
            activities: { create: { action: 'UPLOAD', actorId: actor.id, remarks: dto.remarks?.trim() || null } },
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            organizationId: actor.organizationId,
            action: 'DOCUMENT_UPLOADED',
            entityType: 'Document',
            entityId: id,
            newState: { projectId: project.id, category: dto.category, title: dto.title, version: 1 },
          },
        });
      });
    } catch (err) {
      await this.storage.discard(key);
      throw err;
    }
    await this.notifyReviewers(project.id, id, `New document to verify: ${dto.title}`);
    return this.findOne(id, actor);
  }

  async addVersion(id: string, file: UploadedFileLike | undefined, remarks: string | undefined, actor: AuthenticatedUser) {
    const doc = await this.prisma.document.findFirst({ where: { AND: [{ id }, await this.scopeWhere(actor)] } });
    if (!doc) throw new NotFoundException('Document not found');
    const project = await this.scopedProject(doc.projectId, actor);
    this.assertMayUpload(actor, project, doc.category);
    if (doc.verificationStatus === DocumentVerificationStatus.VERIFIED) {
      throw new ConflictException('A verified document cannot be replaced; upload a new document instead');
    }
    const f = validateCitizenDocument(file);
    const version = doc.currentVersion + 1;
    const key = this.storageKey(doc.projectId, doc.id, version, f.extension);
    await this.storage.put(key, f.buffer, f.mimeType);
    try {
      await this.prisma.$transaction(async (tx) => {
        const res = await tx.document.updateMany({
          where: { id: doc.id, currentVersion: doc.currentVersion },
          data: {
            currentVersion: version,
            fileName: f.fileName,
            fileType: f.extension === 'pdf' ? 'PDF' : 'IMAGE',
            fileSizeKb: Math.max(1, Math.ceil(f.sizeBytes / 1024)),
            mimeType: f.mimeType,
            storageKey: key,
            checksumSha256: f.checksumSha256,
            verificationStatus: DocumentVerificationStatus.PENDING,
            verifiedById: null,
            verifiedAt: null,
          },
        });
        if (res.count !== 1) throw new ConflictException('The document changed meanwhile; reload and try again');
        await tx.documentVersion.create({
          data: {
            documentId: doc.id,
            versionNumber: version,
            fileName: f.fileName,
            fileSizeKb: Math.max(1, Math.ceil(f.sizeBytes / 1024)),
            mimeType: f.mimeType,
            storageKey: key,
            checksumSha256: f.checksumSha256,
            uploadedById: actor.id,
            remarks: remarks?.trim() || null,
          },
        });
        await tx.documentActivity.create({ data: { documentId: doc.id, action: 'VERSION_UPDATE', actorId: actor.id, remarks: remarks?.trim() || `Version ${version}` } });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            organizationId: actor.organizationId,
            action: 'DOCUMENT_VERSION_UPLOADED',
            entityType: 'Document',
            entityId: doc.id,
            previousState: { version: doc.currentVersion, verificationStatus: doc.verificationStatus },
            newState: { version, verificationStatus: DocumentVerificationStatus.PENDING },
          },
        });
      });
    } catch (err) {
      await this.storage.discard(key);
      throw err;
    }
    await this.notifyReviewers(doc.projectId, doc.id, `Corrected document to verify: ${doc.title} (version ${version})`);
    return this.findOne(doc.id, actor);
  }

  /** An officer verifies or rejects the current version. Never the person who uploaded it. */
  async decide(id: string, dto: DecideDocumentDto, actor: AuthenticatedUser) {
    if (!VERIFIER_ROLES.includes(actor.role)) {
      throw new ForbiddenException('Documents are verified by the Verification Officer, Land Acquisition Officer or a District, State or Central officer');
    }
    const doc = await this.prisma.document.findFirst({
      where: { AND: [{ id }, await this.scopeWhere(actor)] },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!doc) throw new NotFoundException('Document not found');
    const current = doc.versions[0];
    if ((current?.uploadedById ?? doc.uploadedById) === actor.id) {
      throw new ForbiddenException('You cannot verify a document you uploaded');
    }
    if (doc.verificationStatus !== DocumentVerificationStatus.PENDING && doc.verificationStatus !== DocumentVerificationStatus.UNDER_REVIEW) {
      throw new ConflictException(`This document is already ${doc.verificationStatus.toLowerCase()}`);
    }
    const remarks = dto.remarks?.trim();
    if (dto.decision === 'REJECTED' && !remarks) throw new BadRequestException('Say why the document is rejected, so it can be corrected');
    const status = dto.decision === 'VERIFIED' ? DocumentVerificationStatus.VERIFIED : DocumentVerificationStatus.REJECTED;
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.document.updateMany({
        where: { id: doc.id, currentVersion: doc.currentVersion, verificationStatus: doc.verificationStatus },
        data: { verificationStatus: status, verifiedById: actor.id, verifiedAt: now, remarks: remarks || doc.remarks },
      });
      if (res.count !== 1) throw new ConflictException('The document changed meanwhile; reload and try again');
      if (current) await tx.documentVersion.update({ where: { id: current.id }, data: { verificationStatus: status, remarks: remarks || current.remarks } });
      await tx.documentActivity.create({ data: { documentId: doc.id, action: dto.decision === 'VERIFIED' ? 'VERIFY' : 'REJECT', actorId: actor.id, remarks: remarks || null } });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          organizationId: actor.organizationId,
          action: dto.decision === 'VERIFIED' ? 'DOCUMENT_VERIFIED' : 'DOCUMENT_REJECTED',
          entityType: 'Document',
          entityId: doc.id,
          previousState: { verificationStatus: doc.verificationStatus, version: doc.currentVersion },
          newState: { verificationStatus: status, version: doc.currentVersion, remarks: remarks || null },
        },
      });
      await tx.notification.create({
        data: {
          recipientId: current?.uploadedById ?? doc.uploadedById,
          type: NotificationType.DOCUMENT_VERIFICATION,
          title: dto.decision === 'VERIFIED' ? `Document verified: ${doc.title}` : `Document rejected: ${doc.title}`,
          message: dto.decision === 'VERIFIED' ? 'The document was verified by an officer.' : `Rejected: ${remarks}. Upload a corrected version.`,
          entityType: 'DOCUMENT',
          entityId: doc.id,
          linkUrl: `/dashboard/documents/${doc.id}`,
        },
      });
    });
    return this.findOne(doc.id, actor);
  }

  async download(id: string, actor: AuthenticatedUser) {
    const doc = await this.prisma.document.findFirst({
      where: { AND: [{ id }, await this.scopeWhere(actor)] },
      select: { fileName: true, mimeType: true, storageKey: true, storageProvider: true },
    });
    if (!doc) throw new NotFoundException('Document not found');
    if (!STORED_PROVIDERS.includes(doc.storageProvider)) {
      throw new NotFoundException('This is a reference record: no file was uploaded to NLAMS for it');
    }
    const content = await this.storage.get(doc.storageKey);
    return { fileName: doc.fileName, mimeType: doc.mimeType || 'application/octet-stream', content };
  }

  /** Tell the officers holding open review tasks on the project (best effort). */
  private async notifyReviewers(projectId: string, documentId: string, title: string) {
    try {
      const tasks = await this.prisma.workflowTask.findMany({
        where: {
          projectId,
          status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.IN_REVIEW, WorkflowTaskStatus.ON_HOLD] },
          assignedOfficerId: { not: null },
          assignedRoleId: { in: [UserRole.VERIFICATION_OFFICER, UserRole.LAND_ACQUISITION_OFFICER, UserRole.DISTRICT_OFFICER] },
        },
        select: { assignedOfficerId: true },
      });
      const ids = [...new Set(tasks.map((t) => t.assignedOfficerId!))];
      if (ids.length) {
        await this.prisma.notification.createMany({
          data: ids.map((recipientId) => ({
            recipientId,
            type: NotificationType.DOCUMENT_VERIFICATION,
            title,
            message: 'A project document is waiting for verification.',
            entityType: 'DOCUMENT',
            entityId: documentId,
            linkUrl: `/dashboard/documents/${documentId}`,
          })),
        });
      }
    } catch {
      /* notifications never undo the upload */
    }
  }
}

const isPia = (a: AuthenticatedUser) => a.accountType === AccountType.PIA_USER || a.role === UserRole.PROJECT_IMPLEMENTING_AGENCY;

/** What an implementing agency supplies with its proposal. */
const PIA_CATEGORIES: DocumentCategory[] = [
  DocumentCategory.PROJECT_PROPOSAL,
  DocumentCategory.SURVEY_RECORD,
  DocumentCategory.TITLE_DOCUMENT,
  DocumentCategory.OTHER,
];
const PIA_STAGES: ProjectStatus[] = [
  ProjectStatus.DRAFT,
  ProjectStatus.SUBMITTED,
  ProjectStatus.UNDER_SCRUTINY,
  ProjectStatus.DOCUMENT_VERIFICATION,
];
const VERIFIER_ROLES: UserRole[] = [
  UserRole.VERIFICATION_OFFICER,
  UserRole.LAND_ACQUISITION_OFFICER,
  UserRole.DISTRICT_OFFICER,
  UserRole.STATE_OFFICER,
  UserRole.CENTRAL_OFFICER,
];
/** Files actually held in NLAMS private storage (older seeded rows are references only). */
const STORED_PROVIDERS = ['supabase', 'local'];
