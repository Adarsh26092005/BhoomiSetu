import { ConflictException, Injectable } from '@nestjs/common';
import { DocumentCategory, DocumentVerificationStatus, ProjectStatus, WorkflowTaskStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

/**
 * What should be in place before a project moves forward.
 *
 * Kept in this one table so the rules can be read (and changed) together. Each check is either
 * BLOCKING (the move is refused) or ADVISORY (shown to the officer, who may still approve):
 *  - blocking: the project's land is selected on the GIS cadastre before submission, and is still
 *    there when the project leaves verification;
 *  - advisory: the proposal document and its verification, every document verified, the survey and
 *    revenue checks, and the statutory record for each later step (gazette, award, compensation,
 *    possession, R&R). Until verified documents exist the responsible officer approves directly,
 *    and the checklist records what was outstanding when they did.
 * Rejecting a project and putting it on hold are never checked.
 */
export interface ReadinessCheck {
  key: string;
  label: string;
  ok: boolean;
  /** true: the move is refused while this is unmet. false: advisory only. */
  blocking: boolean;
  detail?: string;
}

const OPEN_TASK: WorkflowTaskStatus[] = [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.IN_REVIEW, WorkflowTaskStatus.ON_HOLD];

/** Moves that are never gated: stopping or parking a project. */
const STOP_TARGETS: ProjectStatus[] = [ProjectStatus.REJECTED, ProjectStatus.ON_HOLD, ProjectStatus.DRAFT];

/** Leaving verification: the approval levels and the notification. */
const POST_VERIFICATION_TARGETS: ProjectStatus[] = [
  ProjectStatus.DISTRICT_APPROVAL,
  ProjectStatus.STATE_APPROVAL,
  ProjectStatus.CENTRAL_APPROVAL,
  ProjectStatus.NOTIFICATION_ISSUED,
];

/** Stages from which every document must already be decided before moving on. */
const DOCUMENTS_SETTLED_FROM: ProjectStatus[] = [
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
];

/** The verified record each statutory step needs. */
const STAGE_RECORD: Partial<Record<ProjectStatus, { category: DocumentCategory; label: string }>> = {
  [ProjectStatus.AWARD_DECLARED]: { category: DocumentCategory.GAZETTE_NOTIFICATION, label: 'Verified gazette notification' },
  [ProjectStatus.COMPENSATION_ASSESSED]: { category: DocumentCategory.AWARD_DOCUMENT, label: 'Verified award document' },
  [ProjectStatus.COMPENSATION_DISBURSED]: { category: DocumentCategory.COMPENSATION_DOCUMENT, label: 'Verified compensation statement / payment evidence' },
  [ProjectStatus.POSSESSION_COMPLETED]: { category: DocumentCategory.POSSESSION_DOCUMENT, label: 'Verified possession record' },
};

export const DOCUMENT_CATEGORY_LABEL: Record<DocumentCategory, string> = {
  GAZETTE_NOTIFICATION: 'Gazette notification',
  SURVEY_RECORD: 'Survey record',
  TITLE_DOCUMENT: 'Title document',
  AWARD_DOCUMENT: 'Award document',
  COMPENSATION_DOCUMENT: 'Compensation document',
  POSSESSION_DOCUMENT: 'Possession document',
  OBJECTION_FILING: 'Objection filing',
  R_AND_R_DOCUMENT: 'R&R document',
  COURT_ORDER: 'Court order',
  PROJECT_PROPOSAL: 'Project proposal',
  OTHER: 'Other',
};

@Injectable()
export class ProjectReadinessService {
  constructor(private readonly prisma: PrismaService) {}

  /** The checks that apply to moving `project` to `target` (empty when the move is not gated). */
  async check(project: { id: string; status: ProjectStatus }, target: ProjectStatus): Promise<ReadinessCheck[]> {
    if (STOP_TARGETS.includes(target)) return [];
    const [docs, parcels, openChecks] = await Promise.all([
      this.prisma.document.findMany({
        where: { projectId: project.id, isActive: true },
        select: { title: true, category: true, verificationStatus: true },
      }),
      this.prisma.parcel.findMany({
        where: { projectId: project.id, isActive: true },
        select: { id: true, spatialGeometry: true },
      }),
      this.prisma.workflowTask.findMany({
        where: { projectId: project.id, taskType: { in: ['SURVEY_VERIFICATION', 'REVENUE_VERIFICATION'] }, status: { in: OPEN_TASK } },
        select: { taskType: true, assignedOfficerId: true },
      }),
    ]);
    const verified = (c: DocumentCategory) =>
      docs.some((d) => d.category === c && d.verificationStatus === DocumentVerificationStatus.VERIFIED);
    const checks: ReadinessCheck[] = [];

    const withBoundary = parcels.filter((p) => p.spatialGeometry !== null).length;
    if (target === ProjectStatus.SUBMITTED) {
      checks.push({
        key: 'land-selected',
        label: 'Land for the project selected on the map',
        ok: withBoundary > 0,
        blocking: true,
        detail: withBoundary > 0 ? `${withBoundary} parcel(s) selected` : 'Select the required land under Land parcels before submitting.',
      });
      const has = docs.some((d) => d.category === DocumentCategory.PROJECT_PROPOSAL);
      checks.push({
        key: 'proposal-uploaded',
        label: 'Project proposal document uploaded',
        ok: has,
        blocking: false,
        detail: has ? undefined : 'Recommended: upload the proposal under Documents.',
      });
    }

    if (POST_VERIFICATION_TARGETS.includes(target)) {
      checks.push({
        key: 'proposal-verified',
        label: 'Project proposal verified by an officer',
        ok: verified(DocumentCategory.PROJECT_PROPOSAL),
        blocking: false,
      });
      checks.push({
        key: 'parcels-on-gis',
        label: 'Affected land parcels recorded on the GIS cadastre',
        ok: withBoundary > 0,
        blocking: true,
        detail: withBoundary > 0 ? `${withBoundary} parcel(s) with a boundary` : 'Add the affected parcels under Land parcels.',
      });
      for (const [type, label] of [
        ['SURVEY_VERIFICATION', 'Survey and boundary verification completed'],
        ['REVENUE_VERIFICATION', 'Revenue record and landowner verification completed'],
      ] as const) {
        const open = openChecks.filter((t) => t.taskType === type);
        checks.push({
          key: type.toLowerCase(),
          label,
          ok: open.length === 0,
          blocking: false,
          detail: open.length === 0 ? undefined : open.some((t) => !t.assignedOfficerId) ? 'Task is unassigned: an administrator must assign it.' : 'Waiting for the assigned officer to complete the task.',
        });
      }
    }

    const record = STAGE_RECORD[target];
    if (record) checks.push({ key: `record-${record.category.toLowerCase()}`, label: record.label, ok: verified(record.category), blocking: false });
    if (target === ProjectStatus.COMPLETED && project.status === ProjectStatus.R_AND_R_IN_PROGRESS) {
      checks.push({ key: 'record-r_and_r_document', label: 'Verified R&R record', ok: verified(DocumentCategory.R_AND_R_DOCUMENT), blocking: false });
    }

    if (DOCUMENTS_SETTLED_FROM.includes(project.status) || POST_VERIFICATION_TARGETS.includes(target)) {
      const waiting = docs.filter(
        (d) => d.verificationStatus === DocumentVerificationStatus.PENDING || d.verificationStatus === DocumentVerificationStatus.UNDER_REVIEW,
      );
      const rejected = docs.filter((d) => d.verificationStatus === DocumentVerificationStatus.REJECTED);
      checks.push({
        key: 'documents-decided',
        label: 'Every project document verified (none pending or rejected)',
        ok: waiting.length === 0 && rejected.length === 0,
        blocking: false,
        detail:
          waiting.length || rejected.length
            ? [waiting.length ? `${waiting.length} awaiting verification` : '', rejected.length ? `${rejected.length} rejected (upload a corrected version)` : '']
                .filter(Boolean)
                .join(', ')
            : undefined,
      });
    }
    return checks;
  }

  /** Refuses the move (409) listing every unmet blocking condition; advisory ones never block. */
  async assertReady(project: { id: string; status: ProjectStatus }, target: ProjectStatus): Promise<void> {
    const unmet = (await this.check(project, target)).filter((c) => !c.ok && c.blocking);
    if (unmet.length) {
      throw new ConflictException(
        `Cannot move to ${target} yet: ${unmet.map((c) => (c.detail ? `${c.label} (${c.detail})` : c.label)).join('; ')}`,
      );
    }
  }
}
