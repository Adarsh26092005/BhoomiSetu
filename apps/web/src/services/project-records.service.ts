import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from './api-client'
import type { GeoGeometry } from './citizen-lands.service'

/**
 * Project records: the documents an agency and officers upload, the officer's verification of each,
 * the affected land on the GIS cadastre, and the readiness checks the server applies before every
 * stage move. Every rule is enforced by the API; these calls only carry the user's intent.
 */

export type DocCategory =
    | 'PROJECT_PROPOSAL' | 'SURVEY_RECORD' | 'TITLE_DOCUMENT' | 'GAZETTE_NOTIFICATION' | 'AWARD_DOCUMENT'
    | 'COMPENSATION_DOCUMENT' | 'POSSESSION_DOCUMENT' | 'R_AND_R_DOCUMENT' | 'OBJECTION_FILING' | 'COURT_ORDER' | 'OTHER'

export const DOC_CATEGORY_LABEL: Record<DocCategory, string> = {
    PROJECT_PROPOSAL: 'Project proposal',
    SURVEY_RECORD: 'Survey record',
    TITLE_DOCUMENT: 'Title document',
    GAZETTE_NOTIFICATION: 'Gazette notification',
    AWARD_DOCUMENT: 'Award document',
    COMPENSATION_DOCUMENT: 'Compensation statement / payment evidence',
    POSSESSION_DOCUMENT: 'Possession record',
    R_AND_R_DOCUMENT: 'R&R record',
    OBJECTION_FILING: 'Objection filing',
    COURT_ORDER: 'Court order',
    OTHER: 'Other',
}

/** Categories an implementing agency may upload (the server enforces the same list). */
export const PIA_DOC_CATEGORIES: DocCategory[] = ['PROJECT_PROPOSAL', 'SURVEY_RECORD', 'TITLE_DOCUMENT', 'OTHER']

export type DocStatus = 'PENDING' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | 'SUPERSEDED'

export interface ProjectDoc {
    id: string
    documentNumber?: string
    title: string
    category: DocCategory
    fileName: string
    fileSizeKb: number
    currentVersion: number
    verificationStatus: DocStatus
    isInternalOnly: boolean
    remarks?: string | null
    createdAt: string
    verifiedAt?: string | null
    uploadedBy?: { id: string; fullName: string; designation?: string | null } | null
    verifiedBy?: { id: string; fullName: string; designation?: string | null } | null
    parcel?: { id: string; surveyNumber: string; village: string } | null
}

export interface ReadinessCheck { key: string; label: string; ok: boolean; blocking: boolean; detail?: string }
/** `ready`: no blocking item is unmet (advisory items may be). `complete`: every item is met. */
export interface Readiness { projectId: string; from: string; target: string; ready: boolean; complete: boolean; checks: ReadinessCheck[] }

export interface ProjectParcelRow {
    id: string
    surveyNumber: string
    village: string
    tehsil?: string | null
    district: string
    areaHectares: number
    landType: string
    status: string
    recordRefNumber?: string | null
    spatialGeometry: GeoGeometry | null
    ownerCount: number
}

export interface RegisterCandidate {
    id: string
    surveyNumber: string
    village: string
    tehsil?: string | null
    district: string
    areaHectares: number
    landType: string
    recordRefNumber?: string | null
    hasBoundary: boolean
    spatialGeometry: GeoGeometry | null
    ownerCount: number
}

export interface NewProjectParcel {
    surveyNumber: string
    khasraNumber?: string
    district: string
    tehsil?: string
    village: string
    landType: string
    areaHectares: number
    spatialGeometry: GeoGeometry
    owners?: { fullName: string; fatherOrSpouseName?: string; sharePercent: number }[]
    remarks?: string
}

export const projectRecordsService = {
    documents: async (projectId: string) =>
        (await apiClient.get<{ items: ProjectDoc[] }>(`/documents?projectId=${projectId}&limit=100`)).items,
    upload: (form: FormData) => apiClient.postForm<ProjectDoc>('/documents', form),
    addVersion: (id: string, form: FormData) => apiClient.postForm<ProjectDoc>(`/documents/${id}/versions`, form),
    decide: (id: string, decision: 'VERIFIED' | 'REJECTED', remarks?: string) =>
        apiClient.post<ProjectDoc>(`/documents/${id}/decision`, { decision, ...(remarks ? { remarks } : {}) }),
    content: (id: string) => apiClient.getBlob(`/documents/${id}/content`),

    readiness: (projectId: string, target: string) =>
        apiClient.get<Readiness>(`/projects/${projectId}/readiness?target=${encodeURIComponent(target)}`),

    parcels: async (projectId: string): Promise<ProjectParcelRow[]> => {
        const res = await apiClient.get<{ items: any[] }>(`/parcels?projectId=${projectId}&limit=100`)
        return (res.items ?? []).map((p) => ({
            id: p.id,
            surveyNumber: p.surveyNumber,
            village: p.village,
            tehsil: p.tehsil,
            district: p.district,
            areaHectares: Number(p.areaHectares) || 0,
            landType: p.landType,
            status: p.status,
            recordRefNumber: p.recordRefNumber,
            spatialGeometry: p.spatialGeometry ?? null,
            ownerCount: Number(p.landownerCount ?? 0),
        }))
    },
    candidates: (projectId: string, search?: string) =>
        apiClient.get<RegisterCandidate[]>(`/projects/${projectId}/register-candidates${search ? `?search=${encodeURIComponent(search)}` : ''}`),
    createParcel: (projectId: string, body: NewProjectParcel) =>
        apiClient.post<{ id: string; recordedLandIncluded?: number; ownersNotified?: number }>(`/projects/${projectId}/parcels`, body),
    linkParcel: (projectId: string, parcelId: string) => apiClient.post<{ id: string }>(`/projects/${projectId}/parcels/link`, { parcelId }),
}

export const recordKeys = {
    documents: (projectId: string) => ['project-records', projectId, 'documents'] as const,
    parcels: (projectId: string) => ['project-records', projectId, 'parcels'] as const,
    readiness: (projectId: string, target: string) => ['project-records', projectId, 'readiness', target] as const,
}

export function useProjectDocuments(projectId: string) {
    return useQuery({ queryKey: recordKeys.documents(projectId), queryFn: () => projectRecordsService.documents(projectId) })
}

export function useProjectParcels(projectId: string) {
    return useQuery({ queryKey: recordKeys.parcels(projectId), queryFn: () => projectRecordsService.parcels(projectId) })
}

export function useReadiness(projectId: string, target: string | undefined) {
    return useQuery({
        queryKey: recordKeys.readiness(projectId, target ?? ''),
        queryFn: () => projectRecordsService.readiness(projectId, target as string),
        enabled: Boolean(target),
        staleTime: 0,
    })
}

/** True while the server reports unmet requirements for the move. */
export function useMoveBlocked(projectId: string, target: string) {
    const q = useReadiness(projectId, target || undefined)
    return !!q.data && !q.data.ready
}

/** After any record change, refresh the project's documents, land, readiness and the wider registers. */
export function useRecordMutation<TVars, TResult>(projectId: string, fn: (v: TVars) => Promise<TResult>) {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: fn,
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: ['project-records', projectId] })
            void qc.invalidateQueries({ queryKey: ['documents'] })
            void qc.invalidateQueries({ queryKey: ['parcels'] })
            void qc.invalidateQueries({ queryKey: ['gis'] })
        },
    })
}
