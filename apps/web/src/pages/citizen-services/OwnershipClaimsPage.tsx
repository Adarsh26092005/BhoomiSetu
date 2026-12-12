import * as React from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { EmptyState, QueryState } from '@/components/ui/data-state'
import { Pager } from '@/components/ui/pager'
import { ROUTES } from '@/constants/routes'
import { useSessionUser } from '@/hooks/use-session-user'
import { cn } from '@/lib/utils'
import { CLAIM_STATUS, useClaims, type ClaimStatus } from '@/services/citizen-lands.service'
import { FilterChip } from './CitizenRegistrationsPage'

const STATUS_FILTERS: { label: string; value?: ClaimStatus }[] = [
    { label: 'Awaiting verification', value: 'PENDING' },
    { label: 'Verified', value: 'VERIFIED' },
    { label: 'Rejected', value: 'REJECTED' },
    { label: 'All', value: undefined },
]

export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
    return <span className={cn('inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', CLAIM_STATUS[status].tone)}>{CLAIM_STATUS[status].label}</span>
}

/** Officer queue of ownership claims on land within the officer's jurisdiction (server-scoped). */
export function OwnershipClaimsPage() {
    const { role } = useSessionUser()
    const isVerifier = role === 'REVENUE_OFFICER'
    const [status, setStatus] = React.useState<ClaimStatus | undefined>('PENDING')
    const [assigned, setAssigned] = React.useState<'me' | 'unassigned' | 'all'>(isVerifier ? 'me' : 'all')
    const [page, setPage] = React.useState(1)
    const query = useClaims({ status, assigned, page })

    return (
        <div className="space-y-5">
            <PageHeader
                eyebrow="Citizen services"
                title="Ownership claims"
                description={
                    isVerifier
                        ? 'Citizens claiming to be recorded owners of land in your jurisdiction. Match each claimant to an owner on the record, or reject the claim.'
                        : 'Ownership claims in your jurisdiction. Unassigned claims can be routed to a Revenue Officer whose office covers the land; the Revenue Officer decides.'
                }
            />
            <div className="flex flex-wrap items-center gap-2">
                {STATUS_FILTERS.map((f) => (
                    <FilterChip key={f.label} active={status === f.value} onClick={() => { setStatus(f.value); setPage(1) }}>
                        {f.label}
                    </FilterChip>
                ))}
                <span className="mx-1 h-5 w-px bg-ink-200" aria-hidden />
                {(isVerifier ? (['me', 'all'] as const) : (['all', 'unassigned'] as const)).map((a) => (
                    <FilterChip key={a} active={assigned === a} onClick={() => { setAssigned(a); setPage(1) }}>
                        {a === 'me' ? 'Assigned to me' : a === 'unassigned' ? 'Unassigned' : 'Whole jurisdiction'}
                    </FilterChip>
                ))}
            </div>
            <Card>
                <QueryState
                    query={query}
                    isEmpty={(d) => d.items.length === 0}
                    empty={<EmptyState title="No claims here" description="Nothing matches these filters in your jurisdiction." />}
                >
                    {(data) => (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="border-b border-ink-100 text-left text-[11px] uppercase tracking-wide text-ink-500">
                                        <tr>
                                            <th className="px-4 py-2.5 font-semibold sm:px-5">Claim</th>
                                            <th className="px-4 py-2.5 font-semibold">Claimant</th>
                                            <th className="px-4 py-2.5 font-semibold">Land</th>
                                            <th className="px-4 py-2.5 font-semibold">Verifying officer</th>
                                            <th className="px-4 py-2.5 font-semibold">Filed</th>
                                            <th className="px-4 py-2.5 font-semibold">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-ink-100">
                                        {data.items.map((c) => (
                                            <tr key={c.id} className="hover:bg-ink-50/60">
                                                <td className="px-4 py-3 sm:px-5">
                                                    <Link to={ROUTES.ownershipClaimDetail(c.id)} className="font-mono font-semibold text-brand-800 hover:underline">{c.claimNumber}</Link>
                                                    {c.canDecide && <span className="ml-2 rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-800">Your action</span>}
                                                </td>
                                                <td className="px-4 py-3 text-ink-900">{c.claimantName}</td>
                                                <td className="px-4 py-3 text-ink-700">
                                                    Survey no. {c.parcel.surveyNumber}, {c.parcel.village}
                                                    <span className="block text-xs text-ink-500">{c.parcel.district}, {c.parcel.state}</span>
                                                </td>
                                                <td className="px-4 py-3 text-ink-700">
                                                    {c.assignedOfficer?.fullName ?? <span className="font-semibold text-amber-700">Unassigned</span>}
                                                    {c.assignedOrg && <span className="block text-xs text-ink-500">{c.assignedOrg.name}</span>}
                                                </td>
                                                <td className="px-4 py-3 text-ink-600">{new Date(c.createdAt).toLocaleDateString('en-IN')}</td>
                                                <td className="px-4 py-3"><ClaimStatusBadge status={c.status} /></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <Pager page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
                        </>
                    )}
                </QueryState>
            </Card>
        </div>
    )
}
