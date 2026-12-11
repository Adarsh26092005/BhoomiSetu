import { Link } from 'react-router-dom'
import { Clock, FileCheck2, GitBranch, ListChecks, ShieldCheck } from 'lucide-react'
import type { AcquisitionProject } from '@/types'
import { useProjectTimeline } from '@/hooks/use-projects'
import type { ProjectTimelineEntry } from '@/services/projects.service'
import { formatDateTime } from '@/lib/format'
import { EmptyState, RequestErrorState, Skeleton } from '@/components/ui/data-state'

interface ProjectActivityStreamProps {
    project: AcquisitionProject
}

const CATEGORY_ICON: Record<ProjectTimelineEntry['category'], typeof ShieldCheck> = {
    STAGE: GitBranch,
    SUBMISSION: FileCheck2,
    TASK: ListChecks,
    RECORD: ShieldCheck,
}

const humanise = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())

/**
 * Project timeline from GET /projects/:id/timeline: stage changes, every
 * submission and its decision, and workflow task events, scoped server-side.
 * Shown newest first. Agencies receive no internal task remarks.
 */
export function ProjectActivityStream({ project }: ProjectActivityStreamProps) {
    const { data, isLoading, isError, error, refetch } = useProjectTimeline(project.id)
    const entries = [...(data ?? [])].reverse()

    return (
        <section className="space-y-4 rounded-xl border border-ink-200 bg-paper p-5 shadow-xs sm:p-6" aria-labelledby="project-activity-title">
            <div className="flex items-center justify-between border-b border-ink-100 pb-3">
                <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded bg-ink-100 text-ink-700">
                        <Clock className="h-4 w-4" aria-hidden />
                    </div>
                    <div>
                        <h3 id="project-activity-title" className="text-sm font-bold text-ink-900">Project timeline</h3>
                        <p className="text-[11px] text-ink-500">Submissions, decisions and stage changes on {project.code}, newest first</p>
                    </div>
                </div>
                <Link to={`/dashboard/audit?entityType=Project&q=${encodeURIComponent(project.id)}`} className="text-[11px] font-semibold text-brand-700 hover:underline">
                    Full audit log
                </Link>
            </div>

            {isLoading ? (
                <div className="space-y-2">
                    <Skeleton className="h-12" />
                    <Skeleton className="h-12" />
                    <Skeleton className="h-12" />
                </div>
            ) : isError ? (
                <RequestErrorState error={error} onRetry={() => void refetch()} />
            ) : entries.length === 0 ? (
                <EmptyState title="No recorded actions yet" description="Submissions, decisions and stage changes on this project will appear here." />
            ) : (
                <ol className="space-y-2">
                    {entries.map((event, i) => {
                        const Icon = CATEGORY_ICON[event.category] ?? ShieldCheck
                        return (
                            <li key={`${event.at}-${event.type}-${i}`} className="flex items-start gap-3 rounded-lg border border-ink-100 bg-ink-50/40 p-3 text-xs">
                                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-signal-600" aria-hidden />
                                <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-ink-900">{event.title}</span>
                                        <time className="shrink-0 font-mono text-[10px] text-ink-500" dateTime={event.at}>
                                            {formatDateTime(event.at)}
                                        </time>
                                    </div>
                                    <p className="text-[11px] text-ink-600">
                                        {event.actor ? (
                                            <>
                                                By <strong className="text-ink-800">{event.actor.name}</strong> ({humanise(event.actor.role)})
                                            </>
                                        ) : (
                                            'Recorded by the system'
                                        )}
                                    </p>
                                    {event.remarks && <p className="rounded bg-paper p-2 text-[11px] text-ink-700">“{event.remarks}”</p>}
                                </div>
                            </li>
                        )
                    })}
                </ol>
            )}
        </section>
    )
}
