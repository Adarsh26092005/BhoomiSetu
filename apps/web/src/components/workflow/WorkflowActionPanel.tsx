import * as React from 'react'
import { CheckCircle2, XCircle, PauseCircle, ShieldAlert, Info, Eye, Undo2 } from 'lucide-react'
import type { WorkflowTask } from '@/types'
import { useApproveWorkflow, useRejectWorkflow, usePutWorkflowOnHold } from '@/hooks/use-workflow'
import { useReturnForCorrection } from '@/hooks/use-projects'
import { useSessionUser } from '@/hooks/use-session-user'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/components/ui/toast'

type Decision = 'COMPLETE' | 'REJECT' | 'HOLD' | 'RETURN'

const DECISIONS: Record<Decision, { title: string; confirm: string; tone: 'success' | 'danger' | 'primary'; remarksRequired: boolean; done: string }> = {
    COMPLETE: {
        title: 'Complete this review step?',
        confirm: 'Complete step',
        tone: 'success',
        remarksRequired: false,
        done: 'Review step completed',
    },
    REJECT: {
        title: 'Return / reject this review step?',
        confirm: 'Return step',
        tone: 'danger',
        remarksRequired: true,
        done: 'Review step returned',
    },
    HOLD: {
        title: 'Place this review step on hold?',
        confirm: 'Place on hold',
        tone: 'primary',
        remarksRequired: true,
        done: 'Review step placed on hold',
    },
    RETURN: {
        title: 'Return this proposal to the agency for correction?',
        confirm: 'Return for correction',
        tone: 'danger',
        remarksRequired: true,
        done: 'Proposal returned for correction',
    },
}

const CLOSED = new Set(['COMPLETED', 'REJECTED'])

/**
 * Officer decision panel. Each action is confirmed, sent to the workflow API
 * (which re-checks the officer's authority and jurisdiction), audited and
 * notified server-side. Completing a step records the decision; it does not
 * by itself change the project's lifecycle status.
 */
export function WorkflowActionPanel({ task }: { task: WorkflowTask }) {
    const approve = useApproveWorkflow()
    const reject = useRejectWorkflow()
    const hold = usePutWorkflowOnHold()
    const giveBack = useReturnForCorrection()
    const { isPia, isViewer, isSuperAdmin, canDecideTask } = useSessionUser()
    // Only a submitted proposal that nobody has accepted yet can go back to its agency.
    const canReturn = task.taskType === 'SCRUTINY' && task.currentStage === 'SUBMITTED'

    const [remarks, setRemarks] = React.useState('')
    const [pendingDecision, setPendingDecision] = React.useState<Decision | null>(null)
    const [dialogError, setDialogError] = React.useState<string | null>(null)

    const isPending = approve.isPending || reject.isPending || hold.isPending || giveBack.isPending
    const closed = CLOSED.has(task.status)

    const open = (d: Decision) => {
        setDialogError(null)
        if (DECISIONS[d].remarksRequired && !remarks.trim()) {
            setDialogError(null)
            toast.info('Remarks required', 'Enter the reason in the remarks box before returning, rejecting or holding.')
            document.getElementById('workflow-remarks')?.focus()
            return
        }
        setPendingDecision(d)
    }

    const confirm = () => {
        if (!pendingDecision || isPending) return
        const d = pendingDecision
        const text = remarks.trim()
        const onSuccess = () => {
            toast.success(DECISIONS[d].done, 'Recorded on the server, added to the audit trail and notified.')
            setPendingDecision(null)
            setRemarks('')
        }
        const onError = (e: Error) => setDialogError(e.message)
        if (d === 'COMPLETE') approve.mutate({ id: task.id, remarks: text || undefined }, { onSuccess, onError })
        if (d === 'REJECT') reject.mutate({ id: task.id, remarks: text }, { onSuccess, onError })
        if (d === 'HOLD') hold.mutate({ id: task.id, remarks: text }, { onSuccess, onError })
        if (d === 'RETURN') giveBack.mutate({ projectId: task.projectId, remarks: text }, { onSuccess, onError })
    }

    if (!canDecideTask(task)) {
        return (
            <Card>
                <CardHeader title="Decision" icon={<Eye className="h-4 w-4" />} />
                <CardBody className="text-xs text-ink-600">
                    {isPia
                        ? 'Government officers review this step. You will be notified when its status changes.'
                        : isViewer
                          ? 'Your account is read-only.'
                          : isSuperAdmin
                            ? task.isUnassigned
                                ? 'No officer holds this step yet. Use Assign Officer to give it to an eligible officer.'
                                : 'Administrators assign work but do not take workflow decisions. Use Reassign if the step is stuck.'
                            : task.isUnassigned
                              ? 'This step is waiting for an administrator to assign an officer. Nobody can decide it until then.'
                              : `Assigned to ${task.assignedOfficer}. Only the assigned officer can decide this step.`}
                    <div className="mt-2 flex items-center gap-2">
                        <span className="text-ink-500">Current status:</span>
                        <StatusBadge status={task.status} type="workflow" />
                    </div>
                </CardBody>
            </Card>
        )
    }

    return (
        <Card>
            <CardHeader
                title="Officer decision"
                description="Actions are checked by the server against your role, assignment and jurisdiction."
                icon={<ShieldAlert className="h-4 w-4" />}
                actions={<StatusBadge status={task.status} type="workflow" />}
            />
            <CardBody className="space-y-4">
                {closed ? (
                    <p className="flex items-start gap-2 rounded-md border border-ink-200 bg-ink-50 p-3 text-xs text-ink-600">
                        <Info className="mt-0.5 h-4 w-4 shrink-0" /> This step is closed ({task.status.replace(/_/g, ' ').toLowerCase()}). No further decision can be recorded.
                    </p>
                ) : (
                    <>
                        <div className="space-y-1.5 text-xs">
                            <label htmlFor="workflow-remarks" className="font-semibold text-ink-800">
                                Remarks <span className="font-normal text-ink-500">(required to return or hold)</span>
                            </label>
                            <textarea
                                id="workflow-remarks"
                                value={remarks}
                                onChange={(e) => setRemarks(e.target.value)}
                                maxLength={2000}
                                placeholder="Findings, objections, or the reason for returning / holding this step"
                                rows={3}
                                className="w-full rounded-md border border-ink-300 bg-paper p-3 text-sm text-ink-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
                            />
                        </div>
                        <div className="flex flex-wrap justify-end gap-2 border-t border-ink-100 pt-3">
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={isPending || task.status === 'ON_HOLD'}
                                onClick={() => open('HOLD')}
                                className="border-amber-300 text-amber-800 hover:bg-amber-50"
                            >
                                <PauseCircle className="h-4 w-4" /> Place on hold
                            </Button>
                            {canReturn && (
                                <Button variant="outline" size="sm" disabled={isPending} onClick={() => open('RETURN')} className="border-rust-300 text-rust-700 hover:bg-rust-50">
                                    <Undo2 className="h-4 w-4" /> Return for correction
                                </Button>
                            )}
                            <Button variant="outline" size="sm" disabled={isPending} onClick={() => open('REJECT')} className="border-rust-300 text-rust-700 hover:bg-rust-50">
                                <XCircle className="h-4 w-4" /> Return / reject
                            </Button>
                            <Button variant="success" size="sm" disabled={isPending} onClick={() => open('COMPLETE')}>
                                <CheckCircle2 className="h-4 w-4" /> Complete step
                            </Button>
                        </div>
                    </>
                )}
            </CardBody>

            <ConfirmDialog
                open={pendingDecision !== null}
                title={pendingDecision ? DECISIONS[pendingDecision].title : ''}
                confirmLabel={pendingDecision ? DECISIONS[pendingDecision].confirm : ''}
                tone={pendingDecision ? DECISIONS[pendingDecision].tone : 'primary'}
                pending={isPending}
                error={dialogError}
                onCancel={() => setPendingDecision(null)}
                onConfirm={confirm}
                description={
                    <div className="space-y-2">
                        <p>
                            <strong>{task.title}</strong> · {task.projectCode}
                        </p>
                        {remarks.trim() && <p className="rounded bg-ink-50 p-2 text-ink-700">“{remarks.trim()}”</p>}
                        {pendingDecision === 'RETURN' ? (
                            <p>
                                The project goes back to draft. The implementing agency sees your remarks, corrects the proposal and submits it again
                                as a new version; this submission is kept unchanged in its history.
                            </p>
                        ) : (
                            <p>
                                The decision is recorded in the task history and audit trail, and the assigned officer and implementing agency are
                                notified. {pendingDecision === 'COMPLETE' && 'The project’s lifecycle status is not changed by this step.'}
                            </p>
                        )}
                    </div>
                }
            />
        </Card>
    )
}
