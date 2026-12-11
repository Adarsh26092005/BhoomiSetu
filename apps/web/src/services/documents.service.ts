import { apiClient } from './api-client'
import { day, personName, qs, unavailable, type PageResponse } from './server-actions'
import type { ProjectDocument, VerificationStatus } from '@/types'

function mapDocument(d: any): ProjectDocument {
    return {
        id: d.id,
        documentNumber: d.documentNumber ?? undefined,
        title: d.title,
        category: d.category,
        projectId: d.project?.id,
        projectCode: d.project?.code,
        projectTitle: d.project?.title,
        parcelId: d.parcel?.id ?? undefined,
        surveyNumber: d.parcel?.surveyNumber ?? undefined,
        fileName: d.fileName,
        fileType: d.fileType,
        fileSizeKb: d.fileSizeKb,
        version: d.currentVersion,
        uploadedBy: personName(d.uploadedBy),
        uploadedAt: day(d.createdAt) ?? '',
        verifiedBy: d.verifiedBy ? personName(d.verifiedBy) : undefined,
        verifiedAt: day(d.verifiedAt),
        verificationStatus: d.verificationStatus,
        status: d.verificationStatus,
        remarks: d.remarks ?? undefined,
        mimeType: d.mimeType ?? undefined,
        isConfidential: d.isConfidential,
        isInternalOnly: d.isInternalOnly,
        isSynthetic: Boolean(d.metadata?.disclaimer || d.metadata?.isSynthetic),
        versions: (d.versions ?? []).map((v: any) => ({
            version: v.versionNumber,
            fileName: v.fileName,
            fileSizeKb: v.fileSizeKb,
            uploadedBy: personName(v.uploadedBy),
            uploadedAt: day(v.createdAt) ?? '',
            verificationStatus: v.verificationStatus,
            remarks: v.remarks ?? undefined,
        })),
        activities: (d.activities ?? []).map((a: any) => ({
            id: a.id,
            action: a.action,
            actorName: a.actor?.fullName ?? '—',
            actorRole: a.actor?.designation ?? '',
            timestamp: a.createdAt,
            remarks: a.remarks ?? undefined,
        })),
    }
}

export const documentsService = {
    /** Up to 100 documents within the caller's jurisdiction (server-enforced). */
    async list(projectId?: string, parcelId?: string): Promise<ProjectDocument[]> {
        const res = await apiClient.get<PageResponse<any>>(`/documents${qs({ projectId, parcelId, limit: 100 })}`)
        return res.items.map(mapDocument)
    },

    async getById(id: string): Promise<ProjectDocument | undefined> {
        return mapDocument(await apiClient.get<any>(`/documents/${id}`))
    },

    // The documents API is read-only: no verification or upload endpoint exists yet.
    async verify(_id: string, _newStatus: VerificationStatus, _remarks?: string): Promise<ProjectDocument> {
        return unavailable('Document verification', 'documents')
    },

    async createMock(_data: Partial<ProjectDocument>): Promise<ProjectDocument> {
        return unavailable('Document upload', 'documents')
    },
}
