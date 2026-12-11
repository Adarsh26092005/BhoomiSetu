import * as React from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { ShieldCheck, Search, ChevronDown, ChevronRight } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { EmptyState, QueryState } from '@/components/ui/data-state'
import { Pager } from '@/components/ui/pager'
import { auditService, type AuditEntry } from '@/services/audit.service'
import { useSessionUser } from '@/hooks/use-session-user'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const ENTITY_TYPES = ['ALL', 'User', 'Organization', 'ApprovalRequest', 'Project', 'WorkflowTask', 'Parcel']

/** Where an audited entity can be opened in the app, if it has a page. */
function entityLink(e: AuditEntry): string | null {
    switch (e.entityType) {
        case 'Project':
            return `/dashboard/projects/${e.entityId}`
        case 'WorkflowTask':
            return `/dashboard/workflow/${e.entityId}`
        case 'Organization':
            return `/dashboard/organizations/${e.entityId}`
        case 'User':
            return `/dashboard/users/${e.entityId}`
        case 'Parcel':
            return `/dashboard/parcels/${e.entityId}`
        default:
            return null
    }
}

function tone(action: string) {
    if (/FAIL|REJECT|SUSPEND|DEACTIVAT/.test(action)) return 'bg-rust-50 text-rust-700 border-rust-200'
    if (/HOLD|PENDING/.test(action)) return 'bg-amber-50 text-amber-800 border-amber-200'
    if (/APPROV|COMPLET|ACTIVAT|SUCCESS|CREATE/.test(action)) return 'bg-signal-50 text-signal-800 border-signal-200'
    return 'bg-ink-50 text-ink-700 border-ink-200'
}

function StateDiff({ before, after }: { before: unknown; after: unknown }) {
    if (!before && !after) return <p className="text-ink-500">No state snapshot recorded.</p>
    return (
        <div className="grid gap-2 sm:grid-cols-2">
            {[['Before', before], ['After', after]].map(([label, v]) => (
                <div key={label as string}>
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-ink-500">{label as string}</p>
                    <pre className="max-h-48 overflow-auto rounded border border-ink-200 bg-ink-50 p-2 font-mono text-[11px] text-ink-800">
                        {v ? JSON.stringify(v, null, 2) : '—'}
                    </pre>
                </div>
            ))}
        </div>
    )
}

export function AuditPage() {
    const { isPia } = useSessionUser()
    const [page, setPage] = React.useState(1)
    const [searchParams] = useSearchParams()
    const [entityType, setEntityType] = React.useState(searchParams.get('entityType') ?? 'ALL')
    const [searchInput, setSearchInput] = React.useState(searchParams.get('q') ?? '')
    const [search, setSearch] = React.useState(searchParams.get('q') ?? '')
    const [open, setOpen] = React.useState<string | null>(null)

    // Debounce free-text search.
    React.useEffect(() => {
        const t = setTimeout(() => {
            setSearch(searchInput.trim())
            setPage(1)
        }, 350)
        return () => clearTimeout(t)
    }, [searchInput])

    const query = useQuery({
        queryKey: ['audit', page, entityType, search],
        queryFn: () => auditService.list({ page, entityType: entityType === 'ALL' ? undefined : entityType, search: search || undefined }),
        placeholderData: keepPreviousData,
    })

    return (
        <div className="space-y-5">
            <PageHeader
                title={isPia ? 'Activity history' : 'Audit trail'}
                description={
                    query.data?.scope === 'NATIONAL'
                        ? 'Every recorded action across the platform. Entries cannot be edited or deleted from the application.'
                        : 'Actions taken by you and by your organisation. Wider history is visible to national-level officers.'
                }
                breadcrumbs={[{ label: 'Dashboard', to: '/dashboard' }, { label: isPia ? 'Activity history' : 'Audit trail' }]}
            />

            <Card>
                <div className="flex flex-col gap-2 border-b border-ink-100 p-3 sm:flex-row sm:items-center sm:p-4">
                    <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
                        <label htmlFor="audit-search" className="sr-only">Search audit trail</label>
                        <input
                            id="audit-search"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            placeholder="Search action, record type, record ID or officer name"
                            className="h-9 w-full rounded-md border border-ink-300 pl-9 pr-3 text-sm focus:border-brand-600 focus:outline-none"
                        />
                    </div>
                    <label htmlFor="audit-entity" className="sr-only">Record type</label>
                    <select
                        id="audit-entity"
                        value={entityType}
                        onChange={(e) => {
                            setEntityType(e.target.value)
                            setPage(1)
                        }}
                        className="h-9 rounded-md border border-ink-300 bg-paper px-3 text-sm"
                    >
                        {ENTITY_TYPES.map((t) => (
                            <option key={t} value={t}>{t === 'ALL' ? 'All record types' : t}</option>
                        ))}
                    </select>
                </div>

                <QueryState
                    query={query}
                    isEmpty={(d) => d.items.length === 0}
                    empty={<EmptyState title="No audit entries match" description="Try clearing the search or record-type filter." />}
                >
                    {(data) => (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[720px] text-left text-xs">
                                    <thead className="bg-ink-50 text-[11px] uppercase tracking-wide text-ink-500">
                                        <tr>
                                            <th scope="col" className="w-8 px-3 py-2.5"><span className="sr-only">Details</span></th>
                                            <th scope="col" className="px-3 py-2.5 font-semibold">When</th>
                                            <th scope="col" className="px-3 py-2.5 font-semibold">Action</th>
                                            <th scope="col" className="px-3 py-2.5 font-semibold">Record</th>
                                            <th scope="col" className="px-3 py-2.5 font-semibold">By</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-ink-100">
                                        {data.items.map((e) => {
                                            const link = entityLink(e)
                                            const expanded = open === e.id
                                            return (
                                                <React.Fragment key={e.id}>
                                                    <tr className="hover:bg-ink-50/60">
                                                        <td className="px-3 py-2.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => setOpen(expanded ? null : e.id)}
                                                                aria-expanded={expanded}
                                                                aria-label={expanded ? 'Hide details' : 'Show details'}
                                                                className="rounded p-0.5 text-ink-500 hover:bg-ink-100"
                                                            >
                                                                {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                                            </button>
                                                        </td>
                                                        <td className="tabular whitespace-nowrap px-3 py-2.5 text-ink-600">{formatDateTime(e.createdAt)}</td>
                                                        <td className="px-3 py-2.5">
                                                            <span className={cn('inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold', tone(e.action))}>
                                                                {e.action}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-2.5">
                                                            <span className="text-ink-900">{e.entityType}</span>{' '}
                                                            {link ? (
                                                                <Link to={link} className="font-mono text-[11px] text-brand-700 hover:underline">{e.entityId.slice(0, 8)}…</Link>
                                                            ) : (
                                                                <span className="font-mono text-[11px] text-ink-500" title={e.entityId}>{e.entityId.slice(0, 8)}…</span>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-ink-700">
                                                            {e.actor ? (
                                                                <>
                                                                    {e.actor.fullName}
                                                                    <span className="block text-[10px] text-ink-500">{e.actor.role.replace(/_/g, ' ')}</span>
                                                                </>
                                                            ) : (
                                                                <span className="text-ink-500">System / unauthenticated</span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                    {expanded && (
                                                        <tr className="bg-ink-50/40">
                                                            <td />
                                                            <td colSpan={4} className="px-3 pb-4 pt-1">
                                                                <StateDiff before={e.previousState} after={e.newState} />
                                                                <p className="mt-2 font-mono text-[10px] text-ink-400">Entry {e.id}</p>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </React.Fragment>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <Pager page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
                        </>
                    )}
                </QueryState>
            </Card>

            <p className="flex items-center gap-1.5 text-[11px] text-ink-500">
                <ShieldCheck className="h-3.5 w-3.5" /> IP addresses, browser details and credential-like values are never shown here.
            </p>
        </div>
    )
}
