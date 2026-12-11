import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/services/api-client'
import { projectsService } from '@/services/projects.service'
import { workflowService } from '@/services/workflow.service'
import { approvalService } from '@/services/approval.service'
import { auditService } from '@/services/audit.service'

/**
 * Every dashboard source is a real, jurisdiction-scoped API call.
 * A source is only requested when the current role's dashboard uses it.
 */
export type Source =
    | 'projectSummary'
    | 'projects'
    | 'parcelSummary'
    | 'myTasks'
    | 'scopeTasks'
    | 'approvals'
    | 'documents'
    | 'compensation'
    | 'possession'
    | 'rehabilitation'
    | 'audit'

export interface ParcelSummary {
    totalParcels: number
    verifiedParcels: number
    disputedParcels: number
    compensationPendingParcels: number
    possessionTakenParcels: number
    totalAreaHectares: number
    totalCompensationInr: number
}

const STALE = 60_000

export function useDashboardData(sources: Set<Source>, userId?: string) {
    const on = (s: Source) => sources.has(s)
    return {
        projectSummary: useQuery({ queryKey: ['projects', 'summary'], queryFn: () => projectsService.getSummaryMetrics(), enabled: on('projectSummary'), staleTime: STALE }),
        projects: useQuery({ queryKey: ['projects', 'list', 'dashboard'], queryFn: () => projectsService.list({ limit: 100 }), enabled: on('projects'), staleTime: STALE }),
        parcelSummary: useQuery({ queryKey: ['parcels', 'summary'], queryFn: () => apiClient.get<ParcelSummary>('/parcels/summary'), enabled: on('parcelSummary'), staleTime: STALE }),
        myTasks: useQuery({
            queryKey: ['workflow', 'mine', userId],
            queryFn: () => workflowService.query({ assignedOfficerId: userId, limit: 50 }),
            enabled: on('myTasks') && Boolean(userId),
            staleTime: STALE,
        }),
        scopeTasks: useQuery({ queryKey: ['workflow', 'scope-open'], queryFn: () => workflowService.query({ limit: 100 }), enabled: on('scopeTasks'), staleTime: STALE }),
        approvals: useQuery({
            queryKey: ['approval-requests', 'dashboard'],
            queryFn: () => approvalService.listApprovalRequests({ status: 'PENDING', limit: 5 }),
            enabled: on('approvals'),
            staleTime: STALE,
        }),
        documents: useQuery({
            queryKey: ['documents', 'dashboard-counts'],
            queryFn: () => apiClient.get<{ total: number; statusCounts: Record<string, number> }>('/documents?limit=1'),
            enabled: on('documents'),
            staleTime: STALE,
        }),
        compensation: useQuery({
            queryKey: ['compensation', 'dashboard-totals'],
            queryFn: () =>
                apiClient.get<{ total: number; totals: { count: number; totalPayableAmountInr: number; amountDisbursedInr: number; amountPendingInr: number } | null }>(
                    '/compensation?limit=1',
                ),
            enabled: on('compensation'),
            staleTime: STALE,
        }),
        possession: useQuery({
            queryKey: ['possession', 'dashboard-counts'],
            queryFn: () => apiClient.get<{ total: number; statusCounts: Record<string, number> }>('/possession?limit=1'),
            enabled: on('possession'),
            staleTime: STALE,
        }),
        rehabilitation: useQuery({
            queryKey: ['rehabilitation', 'dashboard-count'],
            queryFn: () => apiClient.get<{ total: number }>('/rehabilitation?limit=1'),
            enabled: on('rehabilitation'),
            staleTime: STALE,
        }),
        audit: useQuery({ queryKey: ['audit', 'dashboard'], queryFn: () => auditService.list({ limit: 8 }), enabled: on('audit'), staleTime: STALE }),
    }
}

export type DashboardData = ReturnType<typeof useDashboardData>
