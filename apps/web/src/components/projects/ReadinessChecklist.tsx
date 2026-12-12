import { CheckCircle2, Circle, Loader2 } from 'lucide-react'
import { useReadiness } from '@/services/project-records.service'

/** What the server still needs before this move; the move button stays disabled until everything is met. */
export function ReadinessChecklist({ projectId, target }: { projectId: string; target: string }) {
    const q = useReadiness(projectId, target || undefined)
    if (!target || q.isLoading) {
        return target ? <p className="flex items-center gap-1.5 text-[11px] text-ink-500"><Loader2 className="h-3 w-3 animate-spin" /> Checking requirements…</p> : null
    }
    if (q.isError || !q.data || q.data.checks.length === 0) return null
    return (
        <div className={`rounded-lg border p-3 ${q.data.complete ? 'border-emerald-200 bg-emerald-50/60' : q.data.ready ? 'border-sky-200 bg-sky-50/60' : 'border-amber-200 bg-amber-50/60'}`}>
            <p className={`mb-1.5 text-[11px] font-bold ${q.data.complete ? 'text-emerald-900' : q.data.ready ? 'text-sky-900' : 'text-amber-900'}`}>
                {q.data.complete
                    ? 'All records in place'
                    : q.data.ready
                      ? 'You may approve: the open items below are advisory and will be noted'
                      : 'Required before moving on'}
            </p>
            <ul className="space-y-1">
                {q.data.checks.map((c) => (
                    <li key={c.key} className="flex items-start gap-1.5 text-[11px]">
                        {c.ok ? <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <Circle className="mt-px h-3.5 w-3.5 shrink-0 text-amber-600" />}
                        <span className={c.ok ? 'text-ink-700' : 'text-ink-900'}>
                            {c.label}
                            {!c.ok && <span className={`ml-1 rounded px-1 text-[9px] font-bold uppercase ${c.blocking ? 'bg-amber-200 text-amber-900' : 'bg-ink-100 text-ink-600'}`}>{c.blocking ? 'required' : 'advisory'}</span>}
                            {c.detail && <span className="text-ink-500"> · {c.detail}</span>}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    )
}
