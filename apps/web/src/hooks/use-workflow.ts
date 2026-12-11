import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { workflowService } from '@/services/workflow.service'

export const workflowKeys = {
    all: ['workflow'] as const,
    list: (projectId?: string) => ['workflow', 'list', projectId ?? 'all'] as const,
    detail: (id: string) => ['workflow', id] as const,
    byProject: (projectId: string) => ['workflow', 'project', projectId] as const,
}

export function useWorkflowTasks(projectId?: string) {
    return useQuery({
        queryKey: workflowKeys.list(projectId),
        queryFn: () => workflowService.list(projectId),
    })
}

export function useWorkflowTask(id: string | undefined) {
    return useQuery({
        queryKey: workflowKeys.detail(id ?? ''),
        queryFn: () => workflowService.getById(id as string),
        enabled: Boolean(id),
    })
}

export function useWorkflowByProject(projectId: string | undefined) {
    return useQuery({
        queryKey: workflowKeys.byProject(projectId ?? ''),
        queryFn: () => workflowService.getByProjectId(projectId as string),
        enabled: Boolean(projectId),
    })
}

/** After any decision: refetch everything the decision can change. */
function useInvalidateAfterDecision() {
    const queryClient = useQueryClient()
    return () =>
        Promise.all([
            queryClient.invalidateQueries({ queryKey: workflowKeys.all }),
            queryClient.invalidateQueries({ queryKey: ['projects'] }),
            queryClient.invalidateQueries({ queryKey: ['notifications'] }),
            queryClient.invalidateQueries({ queryKey: ['audit'] }),
        ])
}

export function useApproveWorkflow() {
    const refresh = useInvalidateAfterDecision()
    return useMutation({
        mutationFn: ({ id, remarks }: { id: string; remarks?: string }) => workflowService.approve(id, remarks),
        onSuccess: refresh,
    })
}

export function useRejectWorkflow() {
    const refresh = useInvalidateAfterDecision()
    return useMutation({
        mutationFn: ({ id, remarks }: { id: string; remarks: string }) => workflowService.reject(id, remarks),
        onSuccess: refresh,
    })
}

export function usePutWorkflowOnHold() {
    const refresh = useInvalidateAfterDecision()
    return useMutation({
        mutationFn: ({ id, remarks }: { id: string; remarks: string }) => workflowService.putOnHold(id, remarks),
        onSuccess: refresh,
    })
}

export function useReassignWorkflow() {
    const refresh = useInvalidateAfterDecision()
    return useMutation({
        mutationFn: ({ id, newOfficer, remarks }: { id: string; newOfficer: string; remarks?: string }) =>
            workflowService.reassign(id, newOfficer, undefined, undefined, remarks),
        onSuccess: refresh,
    })
}

export function useAssignQueuedWorkflow() {
    const refresh = useInvalidateAfterDecision()
    return useMutation({
        mutationFn: ({ id, officerId, remarks }: { id: string; officerId: string; remarks: string }) =>
            workflowService.assignQueued(id, officerId, remarks),
        onSuccess: refresh,
    })
}

export function useAddWorkflowComment() {
    const refresh = useInvalidateAfterDecision()
    return useMutation({
        mutationFn: ({ id, comment, isInternalOnly }: { id: string; comment: string; isInternalOnly?: boolean }) =>
            workflowService.addComment(id, comment, isInternalOnly),
        onSuccess: refresh,
    })
}
