import { apiClient } from './api-client'
import { day, personName, qs, unavailable, type PageResponse } from './server-actions'
import type { CompensationRecord } from '@/types'

const MODULE = 'compensation'

function mapAssessment(a: any): CompensationRecord {
    return {
        id: a.id,
        projectId: a.project?.id,
        projectCode: a.project?.code ?? '',
        projectName: a.project?.title ?? '',
        parcelId: a.parcel?.id,
        surveyNumber: a.parcel?.surveyNumber ?? '',
        awardId: a.awardId ?? undefined,
        awardDate: day(a.awardDate),
        awardAuthority: a.awardAuthority ?? undefined,
        assessmentId: a.assessmentNumber,
        landownerCount: a.entitlements?.length ?? a._count?.entitlements ?? 0,
        landAreaHectares: a.landAreaHectares,
        landClassification: a.landClassification,
        assessmentStatus: a.assessmentStatus,
        paymentStatus: a.paymentStatus,
        totalMarketValueInr: a.totalMarketValueInr,
        solatiumAmountInr: a.solatiumAmountInr,
        additionalCompensationInr: a.additionalCompensationInr,
        statutoryBenefitsInr: a.statutoryBenefitsInr,
        deductionsInr: a.deductionsInr,
        totalAssessedAmountInr: a.totalAssessedAmountInr,
        totalPayableAmountInr: a.totalPayableAmountInr,
        amountDisbursedInr: a.amountDisbursedInr,
        amountPendingInr: a.amountPendingInr,
        assessmentDate: day(a.assessmentDate) ?? day(a.createdAt) ?? '',
        awardDeclaredDate: day(a.awardDeclaredDate),
        approvedDate: day(a.approvedDate),
        lastUpdatedAt: a.updatedAt,
        assessingOfficer: a.assessingOfficer ? personName(a.assessingOfficer) : undefined,
        remarks: a.remarks ?? undefined,
        isSynthetic: Boolean(a.metadata?.disclaimer),
        landowners: (a.entitlements ?? []).map((e: any) => ({
            id: e.id,
            compensationId: a.id,
            parcelId: e.parcelId,
            landownerId: e.landownerId,
            displayName: e.landowner?.fullName ?? '—',
            ownershipShare: e.ownershipShare,
            eligibleAreaHectares: e.eligibleAreaHectares,
            marketValueShareInr: e.marketValueShareInr,
            solatiumShareInr: e.solatiumShareInr,
            additionalBenefitsInr: e.additionalBenefitsInr,
            deductionsInr: e.deductionsInr,
            payableAmountInr: e.payableAmountInr,
            disbursedAmountInr: e.disbursedAmountInr,
            pendingAmountInr: e.pendingAmountInr,
            paymentStatus: e.paymentStatus,
            bankReferenceMasked: e.bankReferenceMasked ?? '—',
            remarks: e.remarks ?? undefined,
        })),
        transactions: (a.transactions ?? []).map((t: any) => ({
            id: t.id,
            compensationId: a.id,
            landownerId: t.landownerId ?? undefined,
            transactionReference: t.transactionReference,
            date: day(t.transactedAt) ?? '',
            amountInr: t.amountInr,
            paymentStatus: t.paymentStatus,
            recordedBy: personName(t.recordedBy),
            remarks: t.remarks ?? undefined,
        })),
        // No compensation-specific event log exists server-side; the audit trail is the source of history.
        timeline: [],
    }
}

export const compensationService = {
    async list(projectId?: string, parcelId?: string): Promise<CompensationRecord[]> {
        const res = await apiClient.get<PageResponse<any>>(`/compensation${qs({ projectId, parcelId, limit: 100 })}`)
        return res.items.map(mapAssessment)
    },

    async getById(id: string): Promise<CompensationRecord | undefined> {
        return mapAssessment(await apiClient.get<any>(`/compensation/${id}`))
    },

    async getByProjectId(projectId: string): Promise<CompensationRecord[]> {
        return this.list(projectId)
    },

    async getByParcelId(parcelId: string): Promise<CompensationRecord | undefined> {
        const [first] = await this.list(undefined, parcelId)
        return first ? this.getById(first.id) : undefined
    },

    // Write actions: no server endpoint exists. Nothing is approved or paid.
    async approveAssessment(_id: string, _remarks?: string): Promise<CompensationRecord> {
        return unavailable('Approving an assessment', MODULE)
    },
    async returnAssessment(_id: string, _remarks: string): Promise<CompensationRecord> {
        return unavailable('Returning an assessment', MODULE)
    },
    async placeOnHold(_id: string, _remarks: string): Promise<CompensationRecord> {
        return unavailable('Placing an assessment on hold', MODULE)
    },
    async resumeReview(_id: string, _remarks?: string): Promise<CompensationRecord> {
        return unavailable('Resuming an assessment review', MODULE)
    },
    async recordDisbursement(
        _id: string,
        _amountInr: number,
        _transactionReference: string,
        _remarks?: string,
    ): Promise<CompensationRecord> {
        return unavailable('Recording a disbursement', MODULE)
    },
}
