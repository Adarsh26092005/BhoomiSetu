import { useSessionUser } from '@/hooks/use-session-user'
import * as React from 'react'
import { MessageSquare, Send, User } from 'lucide-react'
import type { WorkflowComment } from '@/types'
import { useAddWorkflowComment } from '@/hooks/use-workflow'
import { formatDateTime } from '@/lib/format'
import { Button } from '@/components/ui/button'

interface WorkflowCommentsProps {
    workflowTaskId: string
    comments: WorkflowComment[]
}

export function WorkflowComments({ workflowTaskId, comments }: WorkflowCommentsProps) {
    const { mutate: addComment, isPending } = useAddWorkflowComment()
    const { isPia, isViewer } = useSessionUser()
    const [commentText, setCommentText] = React.useState('')
    // Officers' notes default to internal (hidden from the agency); agency comments are always visible.
    const [internalOnly, setInternalOnly] = React.useState(true)

    const handlePost = (e: React.FormEvent) => {
        e.preventDefault()
        if (!commentText.trim() || isPending) return

        addComment(
            { id: workflowTaskId, comment: commentText.trim(), isInternalOnly: isPia ? false : internalOnly },
            {
                onSuccess: () => {
                    setCommentText('')
                },
            },
        )
    }

    return (
        <div className="rounded-xl border border-ink-200 bg-paper p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-ink-100 pb-3">
                <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded bg-ink-100 text-ink-700">
                        <MessageSquare className="h-4 w-4" />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-ink-900">Comments</h3>
                        <p className="text-[11px] text-ink-500">Discussion on this review step</p>
                    </div>
                </div>

                <span className="font-mono text-xs text-ink-500">
                    {comments.length} Comments
                </span>
            </div>

            {/* Comments Thread */}
            <div className="space-y-3">
                {comments.length === 0 ? (
                    <p className="text-xs text-ink-400 italic py-3 text-center">
                        No internal scrutiny notes posted yet. Use the form below to record an observation.
                    </p>
                ) : (
                    comments.map((c) => (
                        <div
                            key={c.id}
                            className="rounded-lg border border-ink-100 bg-ink-50/40 p-3.5 space-y-1.5 text-xs"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                    <User className="h-3.5 w-3.5 text-ink-500" />
                                    <strong className="text-ink-900">{c.author}</strong>
                                    <span className="text-ink-400 text-[10px]">
                                        ({String(c.authorRole).replace(/_/g, ' ')})
                                    </span>
                                </div>
                                <span className="font-mono text-[10px] text-ink-400">
                                    {formatDateTime(c.createdAt)}
                                </span>
                            </div>

                            <p className="text-ink-800 text-xs pl-5">
                                {c.comment}
                            </p>
                        </div>
                    ))
                )}
            </div>

            {/* Post Comment Form */}
            {!isViewer && (
            <form onSubmit={handlePost} className="pt-2 border-t border-ink-100 space-y-2">
                <label htmlFor="workflow-comment" className="sr-only">Comment</label>
                <textarea
                    id="workflow-comment"
                    maxLength={2000}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add an observation or query on this review step"
                    rows={2}
                    className="w-full rounded-md border border-ink-300 p-2.5 text-xs text-ink-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                    {isPia ? (
                        <span className="text-[11px] text-ink-500">Visible to the reviewing officers.</span>
                    ) : (
                        <label className="flex items-center gap-1.5 text-[11px] text-ink-600">
                            <input type="checkbox" checked={internalOnly} onChange={(e) => setInternalOnly(e.target.checked)} className="accent-brand-700" />
                            Internal note (hidden from the implementing agency)
                        </label>
                    )}
                    <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={isPending || !commentText.trim()}
                        className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                    >
                        <Send className="h-3.5 w-3.5" />
                        <span>{isPending ? 'Posting…' : 'Post comment'}</span>
                    </Button>
                </div>
            </form>
            )}
        </div>
    )
}
