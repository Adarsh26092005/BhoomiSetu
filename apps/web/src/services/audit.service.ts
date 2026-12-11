import { apiClient } from './api-client'
import { qs, type PageResponse } from './server-actions'

export interface AuditEntry {
    id: string
    action: string
    entityType: string
    entityId: string
    organizationId?: string | null
    previousState?: unknown
    newState?: unknown
    correlationId?: string | null
    createdAt: string
    actor?: { id: string; fullName: string; role: string; designation?: string } | null
}

export type AuditPage = PageResponse<AuditEntry> & { scope: 'NATIONAL' | 'OWN_AND_ORGANIZATION' }

export interface AuditQuery {
    page?: number
    limit?: number
    entityType?: string
    entityId?: string
    action?: string
    search?: string
}

export const auditService = {
    list(q: AuditQuery = {}) {
        return apiClient.get<AuditPage>(`/audit-logs${qs({ ...q, limit: q.limit ?? 25 })}`)
    },
}
