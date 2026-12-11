import { apiClient } from './api-client';
import type {
  WorkflowTask,
  UserRole,
  OrganizationType,
  WorkflowActionType,
} from '@/types';


function mapBackendToWorkflowTask(raw: any): WorkflowTask {
  return {
    id: raw.id,
    projectId: raw.projectId,
    projectName: raw.project?.title || 'Land Acquisition Scheme',
    projectCode: raw.project?.code || 'NLAMS-PRJ',
    currentStage: raw.currentStage || raw.project?.status || 'SUBMITTED',
    targetStage: raw.targetStage || undefined,
    taskType: raw.taskType || 'SCRUTINY',
    title: raw.title || 'Statutory Action Item',
    description: raw.description || '',
    assignedRole: (raw.assignedRoleId || raw.assignedOfficer?.role || 'LAND_ACQUISITION_OFFICER') as UserRole,
    // A queued task has no officer yet: say so instead of implying one exists.
    assignedOfficer:
      raw.assignedOfficer?.fullName ||
      (raw.assignedOfficerId ? 'Assigned officer' : 'Unassigned: awaiting an administrator'),
    assignedOfficerId: raw.assignedOfficerId || raw.assignedOfficer?.id || undefined,
    isUnassigned: !raw.assignedOfficerId && !raw.assignedOfficer,
    assignedOrganization: (raw.assignedOrg?.type || raw.assignedOrg?.name || (raw.assignedOfficerId ? 'DISTRICT_AUTHORITY' : 'Not yet assigned')) as OrganizationType,
    status: raw.status || 'PENDING',
    priority: raw.priority || 'MEDIUM',
    createdAt: raw.createdAt ? new Date(raw.createdAt).toISOString() : new Date().toISOString(),
    dueAt: raw.dueAt ? new Date(raw.dueAt).toISOString() : new Date().toISOString(),
    completedAt: raw.completedAt ? new Date(raw.completedAt).toISOString() : undefined,
    slaDays: raw.slaDays || 7,
    slaStatus: raw.slaStatus || 'ON_TRACK',
    remarks: raw.remarks || undefined,
    availableActions: Array.isArray(raw.availableActions)
      ? (raw.availableActions as WorkflowActionType[])
      : ['APPROVE', 'REJECT', 'HOLD'],
    history: Array.isArray(raw.history)
      ? raw.history.map((h: any) => ({
          id: h.id,
          workflowTaskId: h.taskId || raw.id,
          action: h.action,
          fromStatus: h.fromStatus,
          toStatus: h.toStatus,
          performedBy: h.performedBy?.fullName || 'Officer',
          performedByRole: h.performedBy?.role || 'GOVERNMENT_OFFICER',
          organization: 'GOVERNMENT_AUTHORITY',
          timestamp: h.createdAt || new Date().toISOString(),
          remarks: h.remarks || undefined,
        }))
      : [],
    comments: Array.isArray(raw.comments)
      ? raw.comments.map((c: any) => ({
          id: c.id,
          workflowTaskId: c.taskId || raw.id,
          author: c.author?.fullName || 'Authorized Officer',
          authorRole: c.author?.role || 'GOVERNMENT_OFFICER',
          comment: c.comment,
          createdAt: c.createdAt || new Date().toISOString(),
        }))
      : [],
  };
}

/**
 * Workflow tasks come only from the API. A failed request surfaces as an error
 * in the UI; it never falls back to sample tasks.
 */
function unwrap(res: any): WorkflowTask {
  return mapBackendToWorkflowTask(res?.data?.id ? res.data : res);
}

export const workflowService = {
  /** Filtered, paginated task query (server applies jurisdiction scope). */
  async query(params: { assignedOfficerId?: string; status?: string; projectId?: string; limit?: number; page?: number }): Promise<{ items: WorkflowTask[]; total: number }> {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
    const res = await apiClient.get<any>(`/workflow/tasks?${q.toString()}`);
    const items = (res?.items ?? []).map(mapBackendToWorkflowTask);
    return { items, total: res?.total ?? items.length };
  },

  async list(projectId?: string): Promise<WorkflowTask[]> {
    const url = projectId ? `/workflow/tasks?projectId=${encodeURIComponent(projectId)}&limit=100` : '/workflow/tasks?limit=100';
    const res = await apiClient.get<any>(url);
    const rawList = res?.items || (Array.isArray(res) ? res : res?.data?.items || []);
    return rawList.map(mapBackendToWorkflowTask);
  },

  async getById(id: string): Promise<WorkflowTask | undefined> {
    return unwrap(await apiClient.get<any>(`/workflow/tasks/${id}`));
  },

  /** The project's open task, or undefined when none is open (a 200 with no body). */
  async getByProjectId(projectId: string): Promise<WorkflowTask | undefined> {
    const res = await apiClient.get<any>(`/workflow/projects/${projectId}/active-task`);
    return res?.id || res?.data?.id ? unwrap(res) : undefined;
  },

  async approve(id: string, remarks?: string): Promise<WorkflowTask> {
    return unwrap(await apiClient.post<any>(`/workflow/tasks/${id}/complete`, { remarks }));
  },

  async reject(id: string, remarks: string): Promise<WorkflowTask> {
    return unwrap(await apiClient.post<any>(`/workflow/tasks/${id}/reject`, { remarks }));
  },

  async putOnHold(id: string, remarks: string): Promise<WorkflowTask> {
    return unwrap(await apiClient.post<any>(`/workflow/tasks/${id}/hold`, { remarks }));
  },

  async reassign(
    id: string,
    newOfficerId: string,
    _newRole?: UserRole,
    _newOrg?: OrganizationType | string,
    remarks?: string,
  ): Promise<WorkflowTask> {
    return unwrap(await apiClient.patch<any>(`/workflow/tasks/${id}/reassign`, { newOfficerId, remarks }));
  },

  /** Administrator assigns a queued (unassigned) task; a reason is required. */
  async assignQueued(id: string, officerId: string, remarks: string): Promise<unknown> {
    return apiClient.post<any>(`/workflow/tasks/${id}/assign`, { officerId, remarks });
  },

  async addComment(id: string, comment: string, isInternalOnly = true): Promise<unknown> {
    return apiClient.post<any>(`/workflow/tasks/${id}/comments`, { comment, isInternalOnly });
  },
};
