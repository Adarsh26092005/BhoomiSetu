import * as React from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search, ShieldAlert, ShieldCheck } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { EmptyState, QueryState } from '@/components/ui/data-state'
import { Pager } from '@/components/ui/pager'
import { ROUTES } from '@/constants/routes'
import { useSessionUser } from '@/hooks/use-session-user'
import { RECORD_SOURCE_LABEL, humanize, useLandRegister, useLedgerVerification } from '@/services/citizen-lands.service'

const LEDGER_ROLES = ['SUPER_ADMIN', 'CENTRAL_OFFICER', 'STATE_OFFICER', 'DISTRICT_OFFICER']

/**
 * Land register: parcels recorded from government land records, outside acquisition projects. Only
 * the Revenue Officer of the jurisdiction records or corrects them (enforced by the API).
 */
export function LandRegisterPage() {
    const { role } = useSessionUser()
    const isKeeper = role === 'REVENUE_OFFICER'
    const [search, setSearch] = React.useState('')
    const [applied, setApplied] = React.useState('')
    const [page, setPage] = React.useState(1)
    const query = useLandRegister({ search: applied || undefined, page })
    const [checkLedger, setCheckLedger] = React.useState(false)
    const ledger = useLedgerVerification(checkLedger)

    return (
        <div className="space-y-5">
            <PageHeader
                eyebrow="Citizen services"
                title="Land register"
                description="Land recorded from the Record of Rights and equivalent government records, within your jurisdiction. Citizens can claim only land that is recorded here or in an acquisition project."
                actions={
                    isKeeper ? (
                        <Link to={ROUTES.landRegisterNew}>
                            <Button size="sm"><Plus className="h-4 w-4" /> Record a parcel</Button>
                        </Link>
                    ) : undefined
                }
            />

            <form
                className="flex max-w-xl gap-2"
                onSubmit={(e) => {
                    e.preventDefault()
                    setApplied(search.trim())
                    setPage(1)
                }}
            >
                <label className="relative flex-1">
                    <span className="sr-only">Search the register</span>
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                    <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Survey no., village, ULPIN or record reference"
                        className="h-10 w-full rounded-lg border border-ink-300 bg-paper pl-9 pr-3 text-sm"
                    />
                </label>
                <Button type="submit" variant="outline">Search</Button>
            </form>

            <Card>
                <QueryState
                    query={query}
                    isEmpty={(d) => d.items.length === 0}
                    empty={<EmptyState title="No land recorded" description={applied ? 'Nothing matches this search in your jurisdiction.' : 'No parcel has been recorded in the register in your jurisdiction yet.'} />}
                >
                    {(data) => (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="border-b border-ink-100 text-left text-[11px] uppercase tracking-wide text-ink-500">
                                        <tr>
                                            <th className="px-4 py-2.5 font-semibold sm:px-5">Survey no.</th>
                                            <th className="px-4 py-2.5 font-semibold">Location</th>
                                            <th className="px-4 py-2.5 font-semibold">Area</th>
                                            <th className="px-4 py-2.5 font-semibold">Owners</th>
                                            <th className="px-4 py-2.5 font-semibold">Source record</th>
                                            <th className="px-4 py-2.5 font-semibold">Flags</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-ink-100">
                                        {data.items.map((p) => (
                                            <tr key={p.id} className="hover:bg-ink-50/60">
                                                <td className="px-4 py-3 sm:px-5">
                                                    <Link to={ROUTES.landRegisterDetail(p.id)} className="font-semibold text-brand-800 hover:underline">{p.surveyNumber}</Link>
                                                    {p.ulpin && <span className="block font-mono text-xs text-ink-500">{p.ulpin}</span>}
                                                </td>
                                                <td className="px-4 py-3 text-ink-700">
                                                    {[p.village, p.tehsil].filter(Boolean).join(', ')}
                                                    <span className="block text-xs text-ink-500">{p.district}, {p.state}</span>
                                                </td>
                                                <td className="px-4 py-3 text-ink-700">{p.areaHectares} ha<span className="block text-xs text-ink-500">{humanize(p.landType)}</span></td>
                                                <td className="px-4 py-3 text-ink-700">{p.ownerCount}</td>
                                                <td className="px-4 py-3 text-ink-700">
                                                    {p.recordSource ? RECORD_SOURCE_LABEL[p.recordSource] ?? p.recordSource : '—'}
                                                    <span className="block text-xs text-ink-500">{p.recordRefNumber}</span>
                                                </td>
                                                <td className="px-4 py-3 text-xs">
                                                    {p.activeEncumbrances > 0 && <span className="mr-1 rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800">{p.activeEncumbrances} encumbrance</span>}
                                                    {!p.hasBoundary && <span className="rounded bg-ink-50 px-1.5 py-0.5 text-ink-600">No boundary</span>}
                                                </td>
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

            {role && LEDGER_ROLES.includes(role) && (
                <Card>
                    <CardHeader
                        title="Ownership ledger integrity"
                        description="Every register and ownership event is chained by SHA-256. The check recomputes the whole chain."
                        icon={<ShieldCheck className="h-4 w-4" />}
                        actions={
                            <Button size="sm" variant="outline" disabled={ledger.isFetching} onClick={() => (checkLedger ? ledger.refetch() : setCheckLedger(true))}>
                                {ledger.isFetching ? 'Checking…' : 'Run check'}
                            </Button>
                        }
                    />
                    {ledger.data && (
                        <CardBody className="text-sm">
                            {ledger.data.valid ? (
                                <p className="flex items-center gap-2 text-emerald-800">
                                    <ShieldCheck className="h-4 w-4" /> Chain intact — {ledger.data.entriesChecked} entries verified.
                                </p>
                            ) : (
                                <p role="alert" className="flex items-center gap-2 text-rust-800">
                                    <ShieldAlert className="h-4 w-4" /> Chain broken at entry {ledger.data.brokenAt}: {ledger.data.problems?.join('; ')}
                                </p>
                            )}
                        </CardBody>
                    )}
                    {ledger.isError && <CardBody className="text-sm text-rust-800">The check could not be run.</CardBody>}
                </Card>
            )}
        </div>
    )
}
