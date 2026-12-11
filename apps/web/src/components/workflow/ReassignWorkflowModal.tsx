import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { X, UserCog, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react'
import type { WorkflowTask } from '@/types'
import { useAssignQueuedWorkflow, useReassignWorkflow } from '@/hooks/use-workflow'
import { usersService } from '@/services/users.service'
import { useAuthStore } from '@/store/auth.store'
import { Button } from '@/components/ui/button'

interface ReassignWorkflowModalProps {
    isOpen: boolean
    onClose: () => void
    task: WorkflowTask
}

/**
 * Reassigns a task to a real, active government officer within the caller's
 * jurisdiction (the users API is jurisdiction-scoped; the server re-checks the
 * target officer's scope on submit). A queued task (no officer yet) is
 * assigned instead, and then a reason is required.
 */
export function ReassignWorkflowModal({ isOpen, onClose, task }: ReassignWorkflowModalProps) {
    const reassignMutation = useReassignWorkflow()
    const assignMutation = useAssignQueuedWorkflow()
    const assigning = Boolean(task.isUnassigned)
    const { isPending, error, reset } = assigning ? assignMutation : reassignMutation
    const currentUserId = useAuthStore((s) => s.session?.user?.id)
    const [officerId, setOfficerId] = React.useState('')
    const [remarks, setRemarks] = React.useState('')
    const [submitted, setSubmitted] = React.useState(false)

    const officers = useQuery({
        queryKey: ['users', 'reassign-candidates'],
        queryFn: () => usersService.list({ accountType: 'GOVERNMENT_OFFICER', isActive: true, limit: 100 }),
        enabled: isOpen,
        staleTime: 60_000,
    })

    if (!isOpen) return null

    const candidates = (officers.data?.items ?? []).filter(
        // The server only accepts an officer holding the same role as the task.
        (u: { id: string; role: string }) =>
            u.id !== currentUserId && u.id !== task.assignedOfficerId && u.role === task.assignedRole,
    )

    const close = () => {
        reset()
        setOfficerId('')
        setRemarks('')
        onClose()
    }

    const handleReassign = (e: React.FormEvent) => {
        e.preventDefault()
        if (!officerId || isPending) return
        if (assigning && !remarks.trim()) return
        const target = candidates.find((u: { id: string }) => u.id === officerId)
        const onSuccess = () => {
            setSubmitted(true)
            setTimeout(() => {
                setSubmitted(false)
                close()
            }, 1200)
        }
        if (assigning) {
            assignMutation.mutate({ id: task.id, officerId, remarks: remarks.trim() }, { onSuccess })
            return
        }
        reassignMutation.mutate(
            {
                id: task.id,
                newOfficer: officerId,
                remarks: remarks.trim() || `Reassigned from ${task.assignedOfficer} to ${target?.fullName ?? 'selected officer'}`,
            },
            { onSuccess },
        )
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/50 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="reassign-title">
            <div className="relative w-full max-w-lg bg-paper rounded-xl border border-ink-200 shadow-2xl overflow-hidden">
                <div className="flex items-center justify-between px-6 py-4 border-b border-ink-200 bg-ink-50/70">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink-900 text-paper">
                            <UserCog className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 id="reassign-title" className="text-sm font-bold text-ink-900">{assigning ? 'Assign queued task' : 'Reassign workflow task'}</h2>
                            <p className="text-[11px] text-ink-500">
                                {assigning
                                    ? "Give this waiting task to an officer of its role in the project's jurisdiction"
                                    : 'Transfer decision responsibility to another officer in your jurisdiction'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={close}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-ink-100 hover:text-ink-900"
                        aria-label="Close dialog"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {submitted ? (
                    <div className="p-8 text-center space-y-3" role="status">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-signal-50 text-signal-700">
                            <CheckCircle2 className="h-6 w-6" />
                        </div>
                        <h3 className="text-base font-bold text-ink-900">{assigning ? 'Task assigned' : 'Task reassigned'}</h3>
                        <p className="text-xs text-ink-500 max-w-sm mx-auto">The server recorded the assignment and notified the officer.</p>
                    </div>
                ) : (
                    <form onSubmit={handleReassign} className="p-6 space-y-4 text-xs">
                        <div className="rounded-lg border border-ink-200 bg-ink-50 p-3 space-y-1">
                            <span className="font-semibold text-ink-900 block">Current assignment</span>
                            <p className="text-ink-600">
                                {assigning ? (
                                    <>
                                        <strong>{task.title}</strong> has no officer yet. It needs an active {task.assignedRole.replace(/_/g, ' ')} serving this project's district or state.
                                    </>
                                ) : (
                                    <>
                                        <strong>{task.title}</strong> is assigned to <strong className="text-ink-900">{task.assignedOfficer}</strong> ({task.assignedRole.replace(/_/g, ' ')}).
                                    </>
                                )}
                            </p>
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="reassign-officer" className="font-semibold text-ink-800">{assigning ? 'Officer *' : 'New officer *'}</label>
                            {officers.isLoading ? (
                                <p className="flex items-center gap-2 text-ink-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading officers in your jurisdiction…</p>
                            ) : officers.isError ? (
                                <p className="text-rust-700">Could not load officers: {(officers.error as Error).message}</p>
                            ) : candidates.length === 0 ? (
                                <p className="text-ink-600">No other active officer is visible in your jurisdiction.</p>
                            ) : (
                                <select
                                    id="reassign-officer"
                                    required
                                    value={officerId}
                                    onChange={(e) => setOfficerId(e.target.value)}
                                    className="h-10 w-full rounded-md border border-ink-300 bg-paper px-3 text-xs text-ink-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/30"
                                >
                                    <option value="">Select an officer…</option>
                                    {candidates.map((u: { id: string; fullName: string; role: string; designation?: string; organization?: { name?: string } }) => (
                                        <option key={u.id} value={u.id}>
                                            {u.fullName} — {u.role.replace(/_/g, ' ')}{u.organization?.name ? ` · ${u.organization.name}` : ''}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="reassign-remarks" className="font-semibold text-ink-800">Reason / order reference{assigning ? ' *' : ''}</label>
                            <textarea
                                id="reassign-remarks"
                                required={assigning}
                                value={remarks}
                                onChange={(e) => setRemarks(e.target.value)}
                                maxLength={1000}
                                placeholder="Transfer memo number or reason"
                                rows={2}
                                className="w-full rounded-md border border-ink-300 p-2.5 text-xs text-ink-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/30"
                            />
                        </div>

                        {error && (
                            <div role="alert" className="flex items-start gap-2 rounded-md border border-rust-200 bg-rust-50 p-2.5 text-rust-800">
                                <AlertTriangle className="h-4 w-4 shrink-0" />
                                <span>{(error as Error).message}</span>
                            </div>
                        )}

                        <div className="pt-3 border-t border-ink-200 flex items-center justify-end gap-2.5">
                            <Button type="button" variant="outline" size="sm" onClick={close} disabled={isPending}>
                                Cancel
                            </Button>
                            <Button type="submit" variant="primary" size="sm" disabled={isPending || !officerId || (assigning && !remarks.trim())} className="flex items-center gap-1.5">
                                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCog className="h-4 w-4" />}
                                <span>{isPending ? 'Saving…' : assigning ? 'Confirm assignment' : 'Confirm reassignment'}</span>
                            </Button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    )
}
