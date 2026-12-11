import * as React from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger'

const TONES: Record<Tone, string> = {
    neutral: 'bg-ink-100 text-ink-700',
    brand: 'bg-brand-50 text-brand-700',
    success: 'bg-signal-50 text-signal-700',
    warning: 'bg-amber-50 text-amber-700',
    danger: 'bg-rust-50 text-rust-700',
}

interface StatCardProps {
    label: string
    value: React.ReactNode
    hint?: React.ReactNode
    icon?: React.ReactNode
    tone?: Tone
    to?: string
    loading?: boolean
}

/** KPI tile. Pass `loading` to show a skeleton; never pass invented numbers. */
export function StatCard({ label, value, hint, icon, tone = 'neutral', to, loading }: StatCardProps) {
    const body = (
        <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{label}</p>
                {loading ? (
                    <div className="h-7 w-20 animate-pulse rounded bg-ink-100" />
                ) : (
                    <p className="tabular text-2xl font-bold text-ink-900">{value}</p>
                )}
                {hint && !loading && <p className="text-xs text-ink-500">{hint}</p>}
            </div>
            {icon && <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-md', TONES[tone])} aria-hidden>{icon}</span>}
        </div>
    )
    const cls = 'block rounded-lg border border-ink-200 bg-paper p-4 shadow-card'
    return to ? (
        <Link to={to} className={cn(cls, 'transition-colors hover:border-brand-300 hover:shadow-raised')}>
            {body}
        </Link>
    ) : (
        <div className={cls}>{body}</div>
    )
}
