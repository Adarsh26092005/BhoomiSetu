import * as React from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { RequestErrorState, TableSkeleton } from '@/components/ui/data-state'
import { useWorkflowTask } from '@/hooks/use-workflow'
import { WorkflowDetailHeader } from '@/components/workflow/WorkflowDetailHeader'
import { WorkflowProjectContext } from '@/components/workflow/WorkflowProjectContext'
import { WorkflowAssignmentCard } from '@/components/workflow/WorkflowAssignmentCard'
import { WorkflowActionPanel } from '@/components/workflow/WorkflowActionPanel'
import { WorkflowTimeline } from '@/components/workflow/WorkflowTimeline'
import { WorkflowComments } from '@/components/workflow/WorkflowComments'
import { WorkflowRelatedDocuments } from '@/components/workflow/WorkflowRelatedDocuments'
import { ReassignWorkflowModal } from '@/components/workflow/ReassignWorkflowModal'
import { ROUTES } from '@/constants/routes'
import { Button } from '@/components/ui/button'

export function WorkflowDetailPage() {
    const { id } = useParams<{ id: string }>()
    const navigate = useNavigate()
    const { data: task, isLoading, isError, error, refetch } = useWorkflowTask(id)
    const [isReassignModalOpen, setIsReassignModalOpen] = React.useState(false)

    if (isLoading) {
        return <Card><TableSkeleton rows={8} /></Card>
    }

    if (isError || !task) {
        return (
            <Card className="mx-auto my-8 max-w-xl">
                <RequestErrorState
                    error={error ?? { statusCode: 404 }}
                    notFoundTitle="Workflow task not found"
                    onRetry={() => refetch()}
                    back={
                        <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.workflow)}>
                            <ArrowLeft className="h-4 w-4" /> Back to workflow
                        </Button>
                    }
                />
            </Card>
        )
    }

    return (
        <div className="space-y-6">
            {/* 1. Header & Navigation */}
            <WorkflowDetailHeader task={task} />

            {/* 2. Primary 12-Column Responsive Workspace */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Left 8 Cols: Action Panel, Timeline, Comments */}
                <div className="space-y-6 lg:col-span-8">
                    <WorkflowActionPanel task={task} />
                    <WorkflowTimeline history={task.history} />
                    <WorkflowComments workflowTaskId={task.id} comments={task.comments} />
                </div>

                {/* Right 4 Cols: Assignment Card, Scheme Context, Documents */}
                <div className="space-y-6 lg:col-span-4">
                    <WorkflowAssignmentCard
                        task={task}
                        onOpenReassign={() => setIsReassignModalOpen(true)}
                    />
                    <WorkflowProjectContext task={task} />
                    <WorkflowRelatedDocuments projectId={task.projectId} />
                </div>
            </div>

            {/* 3. Reassignment Modal */}
            <ReassignWorkflowModal
                isOpen={isReassignModalOpen}
                onClose={() => setIsReassignModalOpen(false)}
                task={task}
            />
        </div>
    )
}
