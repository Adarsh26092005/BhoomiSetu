import { apiClient } from './api-client'
import { day, qs, unavailable, type PageResponse } from './server-actions'
import type {
    RAndRCase,
    RAndREligibilityStatus,
    RAndRBenefitType,
    RAndRBenefitStatus,
    PostRelocationVerificationResult,
} from '@/types'

const MODULE = 'R&R'

/**
 * The database models one R&R case per project holding many households; the
 * screens model one case per household. Household fields come from the case's
 * first household (the demo data has one household per case).
 */
function mapCase(c: any): RAndRCase {
    const h = c.affectedHouseholds?.[0]
    const districts: string[] = Array.isArray(c.project?.districts) ? c.project.districts : []
    return {
        id: c.id,
        caseNumber: c.caseNumber,
        projectId: c.project?.id,
        projectName: c.project?.title ?? '',
        projectCode: c.project?.code ?? '',
        parcelId: h?.parcel?.id ?? '',
        surveyNumber: h?.parcel?.surveyNumber ?? '—',
        householdId: h?.id ?? '',
        household: {
            id: h?.id ?? '',
            householdReference: h?.householdReference ?? '—',
            projectId: c.project?.id,
            parcelId: h?.parcel?.id ?? '',
            village: h?.village ?? '—',
            tehsil: h?.tehsil ?? '',
            district: h?.district ?? districts[0] ?? '—',
            familySize: h?.familySize ?? 0,
            affectedMembers: h?.affectedMembers ?? 0,
            vulnerableMemberCount: h?.vulnerableMemberCount ?? 0,
            livelihoodType: h?.livelihoodType ?? '—',
            relocationRequired: Boolean(h?.relocationRequired),
            documentationStatus: h?.documentationStatus ?? 'PENDING',
        },
        rAndRStatus: c.status,
        eligibilityStatus: c.eligibilityStatus,
        affectedAreaHectares: 0,
        affectedFamilyCount: c.totalAffectedFamilies,
        primaryContactReference: h?.householdReference ?? '—',
        village: h?.village ?? '—',
        tehsil: h?.tehsil ?? '',
        district: h?.district ?? districts[0] ?? '—',
        state: c.project?.state ?? '',
        relocationRequired: Boolean(h?.relocationRequired),
        existingResidenceAffected: Boolean(h?.relocationRequired),
        livelihoodAffected: Boolean(h?.livelihoodType),
        entitlementSummary: `${c.totalEligibleFamilies} of ${c.totalAffectedFamilies} families eligible`,
        assignedOfficer: '—',
        assignedRole: 'R_AND_R_OFFICER',
        organization: 'DISTRICT_AUTHORITY',
        relocationStatus: c.relocationStatus,
        completionPercentage: c.rAndRCompletionPercentage,
        benefitsApprovedInr: c.benefitsApprovedInr,
        benefitsDeliveredInr: c.benefitsDeliveredInr,
        isSynthetic: Boolean(c.metadata?.disclaimer),
        entitlements: (c.entitlements ?? []).map((e: any) => ({
            id: e.id,
            rAndRCaseId: c.id,
            entitlementType: e.entitlementType,
            description: e.description,
            quantityValue: e.quantityValue ?? undefined,
            status: e.status,
            approvalReference: e.approvalReference ?? undefined,
            approvedDate: day(e.approvedDate),
            deliveredDate: day(e.deliveredDate),
            remarks: e.remarks ?? undefined,
        })),
        benefits: (c.benefits ?? []).map((b: any) => ({
            id: b.id,
            rAndRCaseId: c.id,
            benefitType: b.benefitType,
            status: b.status,
            plannedValue: b.plannedValueInr,
            approvedValue: b.approvedValueInr,
            deliveredValue: b.deliveredValueInr,
            deliveryDate: day(b.deliveryDate),
            verificationDate: day(b.verificationDate),
            responsibleOfficer: '—',
            remarks: b.remarks ?? undefined,
        })),
        timeline: [],
        remarksList: [],
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
    }
}

export const RehabilitationService = {
    async list(projectId?: string, _parcelId?: string): Promise<RAndRCase[]> {
        const res = await apiClient.get<PageResponse<any>>(`/rehabilitation${qs({ projectId, limit: 100 })}`)
        return res.items.map(mapCase)
    },

    async getById(id: string): Promise<RAndRCase | null> {
        return mapCase(await apiClient.get<any>(`/rehabilitation/${id}`))
    },

    async getByProjectId(projectId: string): Promise<RAndRCase[]> {
        return this.list(projectId)
    },

    async getByParcelId(parcelId: string): Promise<RAndRCase[]> {
        // Cases are project-level; match on the household parcel.
        const all = await this.list()
        const detailed = await Promise.all(all.map((c) => this.getById(c.id)))
        return detailed.filter((c): c is RAndRCase => Boolean(c && c.parcelId === parcelId))
    },

    // Write actions: the R&R API is read-only. Nothing is approved, delivered or recorded.
    async startEligibilityReview(_id: string): Promise<RAndRCase> {
        return unavailable('Starting an eligibility review', MODULE)
    },
    async recordEligibilityAssessment(_id: string, _data: { status: RAndREligibilityStatus; remarks: string }): Promise<RAndRCase> {
        return unavailable('Recording an eligibility assessment', MODULE)
    },
    async defineEntitlement(_id: string, _data: { entitlementType: RAndRBenefitType; description: string; quantityValue?: string; remarks?: string }): Promise<RAndRCase> {
        return unavailable('Defining an entitlement', MODULE)
    },
    async addBenefit(_id: string, _data: { benefitType: RAndRBenefitType; plannedValue: number; approvedValue: number; responsibleOfficer: string; remarks?: string }): Promise<RAndRCase> {
        return unavailable('Adding a benefit', MODULE)
    },
    async updateBenefit(_id: string, _benefitId: string, _data: { status: RAndRBenefitStatus; deliveredValue?: number; deliveryDate?: string; verificationDate?: string; remarks?: string }): Promise<RAndRCase> {
        return unavailable('Updating a benefit', MODULE)
    },
    async scheduleRelocation(_id: string, _data: { relocationDate: string; siteReference?: string; location?: string; remarks?: string }): Promise<RAndRCase> {
        return unavailable('Scheduling relocation', MODULE)
    },
    async recordRelocation(_id: string, _data: { completionDate: string; remarks?: string }): Promise<RAndRCase> {
        return unavailable('Recording relocation', MODULE)
    },
    async recordPostRelocationVerification(_id: string, _data: { result: PostRelocationVerificationResult; officer: string; date: string; observations: string; remarks?: string }): Promise<RAndRCase> {
        return unavailable('Recording post-relocation verification', MODULE)
    },
    async completeCase(_id: string, _data: { remarks?: string }): Promise<RAndRCase> {
        return unavailable('Completing an R&R case', MODULE)
    },
    async addRemark(_id: string, _remark: string): Promise<RAndRCase> {
        return unavailable('Adding a remark', MODULE)
    },
    async placeOnHold(_id: string, _reason: string): Promise<RAndRCase> {
        return unavailable('Placing a case on hold', MODULE)
    },
    async resumeReview(_id: string, _remarks?: string): Promise<RAndRCase> {
        return unavailable('Resuming a review', MODULE)
    },
}
