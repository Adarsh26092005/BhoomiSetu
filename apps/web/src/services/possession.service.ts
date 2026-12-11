import { apiClient } from './api-client'
import { day, personName, qs, unavailable, type PageResponse } from './server-actions'
import type { PossessionRecord, SiteVerificationResult } from '@/types'

const MODULE = 'possession'

function mapPossession(r: any): PossessionRecord {
    return {
        id: r.id,
        projectId: r.project?.id,
        projectCode: r.project?.code ?? '',
        projectName: r.project?.title ?? '',
        parcelId: r.parcel?.id,
        surveyNumber: r.parcel?.surveyNumber ?? '',
        possessionStatus: r.possessionStatus,
        possessionType: r.possessionType,
        slaStatus: r.slaStatus,
        landAreaHectares: r.landAreaHectares,
        landClassification: r.landClassification,
        village: r.parcel?.village ?? '',
        tehsil: '',
        district: r.parcel?.district ?? '',
        state: r.parcel?.state ?? '',
        assignedOfficer: personName(r.assignedOfficer),
        assignedRole: r.assignedOfficer?.designation ?? '',
        organization: '',
        scheduledDate: day(r.scheduledDate),
        noticeDate: day(r.noticeDate),
        noticeReference: r.noticeReference ?? undefined,
        noticeDocumentId: r.noticeDocument?.id ?? r.noticeDocumentId ?? undefined,
        siteVerificationDate: day(r.siteVerificationDate),
        siteVerificationOfficer: r.siteVerificationOfficer ?? undefined,
        siteVerificationResult: (r.siteVerificationResult ?? undefined) as SiteVerificationResult | undefined,
        siteObservations: r.siteObservations ?? undefined,
        possessionDate: day(r.possessionDate),
        certificateId: r.certificateId ?? undefined,
        certificateDocumentId: r.certificateDocument?.id ?? r.certificateDocumentId ?? undefined,
        certificateDate: day(r.certificateDate),
        compensationStatus: r.compensationStatus,
        totalCompensationInr: r.totalCompensationInr,
        disbursedCompensationInr: r.disbursedCompensationInr,
        pendingCompensationInr: r.pendingCompensationInr,
        readinessStatus: r.readinessStatus,
        holdReason: r.holdReason ?? undefined,
        disputeReason: r.disputeReason ?? undefined,
        remarks: r.remarks ?? undefined,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        isSynthetic: Boolean(r.metadata?.disclaimer),
        readinessChecklist: (r.checklistItems ?? []).map((c: any) => ({
            id: c.id,
            label: c.label,
            status: c.status,
            supportingRef: c.supportingRef ?? undefined,
            isBlocking: c.isBlocking,
            notes: c.notes ?? undefined,
        })),
        timeline: (r.timeline ?? []).map((t: any) => ({
            id: t.id,
            possessionId: r.id,
            timestamp: t.timestamp,
            actor: t.actor?.fullName ?? '—',
            role: t.actor?.designation ?? '',
            organization: '',
            action: t.action,
            remarks: t.remarks ?? undefined,
        })),
        remarksList: (r.remarksList ?? []).map((m: any) => ({
            id: m.id,
            possessionId: r.id,
            author: m.author?.fullName ?? '—',
            role: m.author?.designation ?? '',
            organization: '',
            timestamp: m.createdAt,
            remark: m.remark,
        })),
    }
}

export const possessionService = {
    async list(projectId?: string, parcelId?: string): Promise<PossessionRecord[]> {
        const res = await apiClient.get<PageResponse<any>>(`/possession${qs({ projectId, parcelId, limit: 100 })}`)
        return res.items.map(mapPossession)
    },

    async getById(id: string): Promise<PossessionRecord | undefined> {
        return mapPossession(await apiClient.get<any>(`/possession/${id}`))
    },

    async getByProjectId(projectId: string): Promise<PossessionRecord[]> {
        return this.list(projectId)
    },

    async getByParcelId(parcelId: string): Promise<PossessionRecord | undefined> {
        const [first] = await this.list(undefined, parcelId)
        return first ? this.getById(first.id) : undefined
    },

    // Write actions: the possession API is read-only. Nothing is issued or recorded.
    async prepareNotice(_id: string, _data: { noticeReference: string; remarks?: string }): Promise<PossessionRecord> {
        return unavailable('Preparing a possession notice', MODULE)
    },
    async issueNotice(_id: string, _data?: { remarks?: string }): Promise<PossessionRecord> {
        return unavailable('Issuing a possession notice', MODULE)
    },
    async schedulePossession(_id: string, _data: { scheduledDate: string; officer: string; remarks?: string }): Promise<PossessionRecord> {
        return unavailable('Scheduling possession', MODULE)
    },
    async recordSiteVerification(_id: string, _data: { visitDate: string; officer: string; result: SiteVerificationResult; observations: string; remarks?: string; }): Promise<PossessionRecord> {
        return unavailable('Recording a site verification', MODULE)
    },
    async recordPossession(_id: string, _data: { possessionDate: string; officer: string; remarks?: string; }): Promise<PossessionRecord> {
        return unavailable('Recording possession', MODULE)
    },
    async generateMockCertificate(_id: string, _data: { certificateRef: string; remarks?: string }): Promise<PossessionRecord> {
        return unavailable('Issuing a possession certificate', MODULE)
    },
    async addRemark(_id: string, _remarkText: string): Promise<PossessionRecord> {
        return unavailable('Adding a remark', MODULE)
    },
    async placeOnHold(_id: string, _reason: string): Promise<PossessionRecord> {
        return unavailable('Placing a record on hold', MODULE)
    },
    async resumeReview(_id: string, _remarks?: string): Promise<PossessionRecord> {
        return unavailable('Resuming a review', MODULE)
    },
}
