import { useAuthStore } from '@/store/auth.store'
import type { UserRole } from '@/types'

/** Current user plus the role facts most screens need. */
export function useSessionUser() {
    const user = useAuthStore((s) => s.session?.user)
    const scope = useAuthStore((s) => s.effectiveScope || s.session?.user?.effectiveScope)
    const role = user?.role as UserRole | undefined
    const isPia = user?.accountType === 'PIA_USER' || role === 'PROJECT_IMPLEMENTING_AGENCY'
    return {
        user,
        role,
        scope,
        isPia,
        isSuperAdmin: role === 'SUPER_ADMIN',
        isViewer: role === 'VIEWER',
        /** Government officers who can hold workflow tasks (server re-checks each action). */
        canActOnWorkflow: !isPia && role !== 'VIEWER' && role !== 'SUPER_ADMIN',
        /** Only the officer a task is assigned to may decide it; administrators never do. */
        canDecideTask: (task: { assignedOfficerId?: string }) =>
            !isPia && role !== 'VIEWER' && role !== 'SUPER_ADMIN' && !!user?.id && task.assignedOfficerId === user.id,
        /** Reassignment is an administrative act (server enforces same role and jurisdiction). */
        canReassignTask: role === 'SUPER_ADMIN',
    }
}
