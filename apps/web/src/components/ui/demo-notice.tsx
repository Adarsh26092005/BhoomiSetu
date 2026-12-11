import { FlaskConical } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Labels seeded synthetic records. All projects, parcels and the records that
 * hang off them in the development database carry a "DEMO / ILLUSTRATIVE DATA"
 * disclaimer; this keeps that visible wherever they are shown.
 */
export function DemoDataNotice({ className, children }: { className?: string; children?: React.ReactNode }) {
    return (
        <div className={cn('flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800', className)} role="note">
            <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
                {children ?? (
                    <>
                        <strong>Synthetic demonstration records.</strong> Served live from the NLAMS API, but seeded for demonstration — not actual government acquisition records.
                    </>
                )}
            </span>
        </div>
    )
}

export function DemoTag({ className }: { className?: string }) {
    return (
        <span className={cn('inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800', className)} title="Synthetic demonstration record">
            <FlaskConical className="h-3 w-3" aria-hidden /> Demo
        </span>
    )
}
