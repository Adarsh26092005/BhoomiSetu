import * as React from 'react'
import { AlertTriangle, Inbox, Lock, PlugZap, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

export function Skeleton({ className }: { className?: string }) {
    return <div className={cn('animate-pulse rounded bg-ink-100', className)} aria-hidden />
}

/** Placeholder rows while a table or list loads. */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
    return (
        <div className="space-y-2 p-4" role="status" aria-label="Loading">
            {Array.from({ length: rows }).map((_, r) => (
                <div key={r} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                    {Array.from({ length: cols }).map((__, c) => (
                        <Skeleton key={c} className="h-4" />
                    ))}
                </div>
            ))}
        </div>
    )
}

interface StateProps {
    title: string
    description?: React.ReactNode
    action?: React.ReactNode
    className?: string
}

function StateFrame({ icon, tone, title, description, action, className, role }: StateProps & { icon: React.ReactNode; tone: string; role?: string }) {
    return (
        <div className={cn('flex flex-col items-center justify-center gap-2 px-6 py-10 text-center', className)} role={role}>
            <span className={cn('flex h-10 w-10 items-center justify-center rounded-full', tone)} aria-hidden>{icon}</span>
            <p className="text-sm font-semibold text-ink-900">{title}</p>
            {description && <div className="max-w-md text-xs text-ink-500">{description}</div>}
            {action && <div className="pt-1">{action}</div>}
        </div>
    )
}

export function EmptyState(props: StateProps) {
    return <StateFrame {...props} icon={<Inbox className="h-5 w-5" />} tone="bg-ink-100 text-ink-500" />
}

export function ErrorState({ error, onRetry, ...props }: Partial<StateProps> & { error?: unknown; onRetry?: () => void }) {
    const message = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined
    return (
        <StateFrame
            role="alert"
            title={props.title ?? 'Could not load this information'}
            description={props.description ?? message ?? 'The server did not respond. Check that the API is running and try again.'}
            className={props.className}
            icon={<AlertTriangle className="h-5 w-5" />}
            tone="bg-rust-50 text-rust-600"
            action={
                onRetry && (
                    <Button variant="outline" size="sm" onClick={onRetry}>
                        <RefreshCw className="h-3.5 w-3.5" /> Try again
                    </Button>
                )
            }
        />
    )
}

export function PermissionDenied({ title = 'You do not have access to this page', ...props }: Partial<StateProps>) {
    return (
        <StateFrame
            {...props}
            title={title}
            description={props.description ?? 'Your role or jurisdiction does not include this information. Contact your administrator if you need access.'}
            icon={<Lock className="h-5 w-5" />}
            tone="bg-amber-50 text-amber-700"
        />
    )
}

/** Explains an action that the server does not support yet, instead of a button that pretends. */
export function ActionUnavailable({ action, module, className }: { action: string; module: string; className?: string }) {
    return (
        <div className={cn('flex items-start gap-3 rounded-lg border border-dashed border-ink-300 bg-ink-50/60 p-4', className)} role="note">
            <PlugZap className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" aria-hidden />
            <div className="space-y-1 text-xs">
                <p className="font-semibold text-ink-800">{action} — not yet available</p>
                <p className="text-ink-600">
                    The {module} API is read-only in this release. Records shown here come from the server; actions will be
                    enabled once the corresponding audited endpoints exist. Nothing can be changed from this screen.
                </p>
            </div>
        </div>
    )
}

/** Wraps a query result in the right loading / error / empty / content state. */
export function QueryState<T>({
    query,
    isEmpty,
    empty,
    loading,
    children,
}: {
    query: { isLoading: boolean; isError: boolean; error: unknown; data: T | undefined; refetch: () => unknown }
    isEmpty?: (data: T) => boolean
    empty?: React.ReactNode
    loading?: React.ReactNode
    children: (data: T) => React.ReactNode
}) {
    if (query.isLoading) return <>{loading ?? <TableSkeleton />}</>
    if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />
    if (query.data === undefined) return <>{empty ?? <EmptyState title="Nothing to show" />}</>
    if (isEmpty?.(query.data)) return <>{empty ?? <EmptyState title="Nothing to show" />}</>
    return <>{children(query.data)}</>
}

/** Picks the right state for a failed request: 403 → no access, 404 → not found, else error + retry. */
export function RequestErrorState({ error, notFoundTitle = 'Record not found', onRetry, back }: { error: unknown; notFoundTitle?: string; onRetry?: () => void; back?: React.ReactNode }) {
    const status = (error as { statusCode?: number } | null)?.statusCode
    if (status === 403) return <PermissionDenied title="This record is outside your jurisdiction" action={back} />
    if (status === 404) return <EmptyState title={notFoundTitle} description="It may have been removed, or it is not visible to your account." action={back} />
    return <ErrorState error={error} onRetry={onRetry} />
}
