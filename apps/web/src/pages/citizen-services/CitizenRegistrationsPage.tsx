import * as React from 'react'
import { Link } from 'react-router-dom'
import { IdCard } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { EmptyState, QueryState } from '@/components/ui/data-state'
import { Pager } from '@/components/ui/pager'
import { ROUTES } from '@/constants/routes'
import { useSessionUser } from '@/hooks/use-session-user'
import { cn } from '@/lib/utils'
import { ID_PROOF_LABEL, useCitizenRegistrations, type CitizenProfileStatus, type CitizenRegistrationQuery } from '@/services/citizen.service'
import { CitizenStatusBadge } from './citizen-status'

const STATUS_FILTERS: { label: string; value?: CitizenProfileStatus }[] = [
    { label: 'Awaiting verification', value: 'PENDING' },
    { label: 'Verified', value: 'VERIFIED' },
    { label: 'Rejected', value: 'REJECTED' },
    { label: 'All', value: undefined },
]

/** Officer queue of citizen registrations within the officer's jurisdiction (server-scoped). */
export function CitizenRegistrationsPage() {
    const { role } = useSessionUser()
    const isVerifier = role === 'REVENUE_OFFICER'
    const [status, setStatus] = React.useState<CitizenProfileStatus | undefined>('PENDING')
    const [assigned, setAssigned] = React.useState<CitizenRegistrationQuery['assigned']>(isVerifier ? 'me' : 'all')
    const [page, setPage] = React.useState(1)
    const query = useCitizenRegistrations({ status, assigned, page, limit: 20 })

    return (
        <div className="space-y-5">
            <PageHeader
                eyebrow="Citizen services"
                title="Citizen registrations"
                description={
                    isVerifier
                        ? 'Verify the identity of citizens who registered in your jurisdiction. Only registrations assigned to you can be decided by you.'
                        : 'Citizen registrations in your jurisdiction. Unassigned ones can be routed to a Revenue Officer whose office covers the citizen’s residence; the Revenue Officer decides.'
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
                    empty={<EmptyState title="No registrations here" description="Nothing matches these filters in your jurisdiction." />}
                >
                    {(data) => (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="border-b border-ink-100 text-left text-[11px] uppercase tracking-wide text-ink-500">
                                        <tr>
                                            <th className="px-4 py-2.5 font-semibold sm:px-5">Citizen</th>
                                            <th className="px-4 py-2.5 font-semibold">Residence</th>
                                            <th className="px-4 py-2.5 font-semibold">Identity document</th>
                                            <th className="px-4 py-2.5 font-semibold">Verifying officer</th>
                                            <th className="px-4 py-2.5 font-semibold">Registered</th>
                                            <th className="px-4 py-2.5 font-semibold">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-ink-100">
                                        {data.items.map((r) => (
                                            <tr key={r.id} className="hover:bg-ink-50/60">
                                                <td className="px-4 py-3 sm:px-5">
                                                    <Link to={ROUTES.citizenRegistrationDetail(r.id)} className="font-semibold text-brand-800 hover:underline">
                                                        {r.fullName}
                                                    </Link>
                                                    {r.canDecide && <span className="ml-2 rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-800">Your action</span>}
                                                </td>
                                                <td className="px-4 py-3 text-ink-700">
                                                    {[r.village, r.tehsil].filter(Boolean).join(', ')}
                                                    <span className="block text-xs text-ink-500">{r.district}, {r.state}</span>
                                                </td>
                                                <td className="px-4 py-3 text-ink-700">
                                                    {ID_PROOF_LABEL[r.idProofType] ?? r.idProofType}
                                                    <span className="block font-mono text-xs text-ink-500">{r.idProofNumberMasked}</span>
                                                </td>
                                                <td className="px-4 py-3 text-ink-700">
                                                    {r.assignedOfficer?.fullName ?? <span className="font-semibold text-amber-700">Unassigned</span>}
                                                    {r.assignedOrg && <span className="block text-xs text-ink-500">{r.assignedOrg.name}</span>}
                                                </td>
                                                <td className="px-4 py-3 text-ink-600">{new Date(r.createdAt).toLocaleDateString('en-IN')}</td>
                                                <td className="px-4 py-3"><CitizenStatusBadge status={r.status} /></td>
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

            <p className="flex items-center gap-1.5 text-[11px] text-ink-500">
                <IdCard className="h-3.5 w-3.5" /> Only masked identity numbers are stored. Opening a document is recorded in the audit trail.
            </p>
        </div>
    )
}

export function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                'rounded-full border px-3 py-1 text-xs font-semibold transition',
                active ? 'border-brand-700 bg-brand-700 text-paper' : 'border-ink-200 bg-paper text-ink-700 hover:bg-ink-50',
            )}
        >
            {children}
        </button>
    )
}
