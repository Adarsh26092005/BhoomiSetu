import { cn } from '@/lib/utils'
import type { CitizenProfileStatus } from '@/services/citizen.service'

const TONE: Record<CitizenProfileStatus, string> = {
    PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
    NEEDS_INFO: 'bg-amber-50 text-amber-800 ring-amber-200',
    VERIFIED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    REJECTED: 'bg-rust-50 text-rust-800 ring-rust-200',
    SUSPENDED: 'bg-ink-100 text-ink-700 ring-ink-200',
}
const LABEL: Record<CitizenProfileStatus, string> = {
    PENDING: 'Pending',
    NEEDS_INFO: 'Needs information',
    VERIFIED: 'Verified',
    REJECTED: 'Rejected',
    SUSPENDED: 'Suspended',
}

export function CitizenStatusBadge({ status, className }: { status: CitizenProfileStatus; className?: string }) {
    return (
        <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', TONE[status], className)}>
            {LABEL[status]}
        </span>
    )
}
