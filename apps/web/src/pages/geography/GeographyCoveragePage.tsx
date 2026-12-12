import * as React from 'react'
import { AlertTriangle, CheckCircle2, Database, ExternalLink, Landmark, MapPinned, PencilLine, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import { GeoHero, HeroStats } from '@/components/geography/GeoHero'
import { AtlasLegend, IndiaAtlasMap } from '@/components/geography/IndiaAtlasMap'
import { ATLAS_METRICS, type AtlasMetric } from '@/components/geography/atlas'
import { Link } from 'react-router-dom'
import { ROUTES } from '@/constants/routes'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { ErrorState, TableSkeleton } from '@/components/ui/data-state'
import { toast } from '@/components/ui/toast'
import { useSessionUser } from '@/hooks/use-session-user'
import {
    INTEGRATION_STATUS,
    LEVEL_LABEL,
    type AdminUnit,
    type IntegrationStatus,
    type LandRecordIntegration,
    useGeographyCoverage,
    useGeographySummary,
    useStartStateSync,
    useStateReconciliation,
    useStateSyncStatus,
    useLgdStates,
    useLgdUnits,
    useUpdateIntegration,
} from '@/services/geography.service'

const input = 'h-10 w-full rounded-lg border border-ink-300 bg-paper px-3 text-sm font-normal'
const fmt = (n: number) => n.toLocaleString('en-IN')
const day = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

/**
 * Where NLAMS's geography comes from: what is loaded from the Local Government Directory, when it
 * was last synchronised, which State/UT land-record systems are connected (none, until authorised),
 * and the gaps that open government data does not cover.
 */
export function GeographyCoveragePage() {
    const coverage = useGeographyCoverage()
    const notInstalled = (coverage.error as { statusCode?: number } | null)?.statusCode === 503

    return (
        <div className="space-y-5">
            <GeoHero
                eyebrow="Geography · Local Government Directory"
                title="India, every administrative level"
                subtitle={<>All 36 States/UTs from the Ministry of Panchayati Raj's LGD, down to villages, panchayats and urban wards. Open any State/UT to explore it and check it against LGD.</>}
            >
                {coverage.data && (
                    <HeroStats items={coverage.data.levels.map((l) => ({ label: LEVEL_LABEL[l.level].replace(/ \(.*\)/, ''), value: l.active }))} />
                )}
            </GeoHero>

            {coverage.isLoading && <Card><TableSkeleton /></Card>}
            {coverage.isError && notInstalled && (
                <Card>
                    <CardBody className="flex items-start gap-3 text-sm text-ink-700">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <div>
                            <p className="font-semibold text-ink-900">LGD geography is not installed on this database yet</p>
                            <p className="mt-1">The geography tables are added by a database migration, then loaded with <code className="rounded bg-ink-100 px-1">npm run lgd:load</code>. Until then, forms use the built-in LGD list of States/UTs and districts.</p>
                        </div>
                    </CardBody>
                </Card>
            )}
            {coverage.isError && !notInstalled && <Card><ErrorState error={coverage.error} onRetry={() => coverage.refetch()} /></Card>}

            {coverage.data && (
                <>
                    <Atlas />

                    <Explorer />

                    <Card>
                        <CardHeader icon={<RefreshCw className="h-4 w-4" />} title="Synchronisation" description="Latest load of each LGD dataset. Units LGD stops publishing are retired, never deleted." />
                        {coverage.data.latestRuns.length === 0 ? (
                            <CardBody className="text-sm text-ink-600">No LGD snapshot has been loaded yet.</CardBody>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="border-b border-ink-100 text-left text-[11px] uppercase tracking-wide text-ink-500">
                                        <tr>
                                            <th className="px-4 py-2.5 font-semibold sm:px-5">Dataset</th>
                                            <th className="px-4 py-2.5 font-semibold">LGD snapshot</th>
                                            <th className="px-4 py-2.5 font-semibold">Result</th>
                                            <th className="px-4 py-2.5 text-right font-semibold">Read</th>
                                            <th className="px-4 py-2.5 text-right font-semibold">New</th>
                                            <th className="px-4 py-2.5 text-right font-semibold">Changed</th>
                                            <th className="px-4 py-2.5 text-right font-semibold">Retired</th>
                                            <th className="px-4 py-2.5 text-right font-semibold">Rejected</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-ink-100">
                                        {coverage.data.latestRuns.map((r) => (
                                            <tr key={r.id}>
                                                <td className="px-4 py-2.5 font-medium text-ink-900 sm:px-5">{r.dataset.replace(/_/g, ' ')}</td>
                                                <td className="px-4 py-2.5 text-ink-700">{day(r.observedOn)}</td>
                                                <td className="px-4 py-2.5">
                                                    <span className={r.status === 'SUCCEEDED' ? 'text-emerald-700' : r.status === 'FAILED' ? 'text-rust-700' : 'text-ink-600'} title={r.error ?? undefined}>
                                                        {r.status === 'SUCCEEDED' ? 'Loaded' : r.status === 'FAILED' ? 'Failed' : r.status === 'RUNNING' ? 'Running' : 'Skipped'}
                                                    </span>
                                                    <span className="block text-xs text-ink-500">{day(r.finishedAt ?? r.startedAt)}</span>
                                                </td>
                                                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(r.rowsRead)}</td>
                                                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(r.inserted)}</td>
                                                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(r.updated)}</td>
                                                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(r.retired)}</td>
                                                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(r.rejected)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <CardBody className="border-t border-ink-100 text-xs text-ink-600">
                            {coverage.data.sources.map((s) => (
                                <p key={s.id}>
                                    Source: <span className="font-semibold text-ink-800">{s.name}</span>
                                    {s.upstreamUrl && <> · <a href={s.upstreamUrl} target="_blank" rel="noreferrer" className="text-brand-700 underline">{s.upstreamUrl}</a></>}
                                    {' '}· mirror <a href={s.url} target="_blank" rel="noreferrer" className="text-brand-700 underline">release</a>
                                    {s.licence && <> · {s.licence}</>}
                                </p>
                            ))}
                        </CardBody>
                    </Card>

                    <IntegrationRegister rows={coverage.data.landRecordIntegrations} />

                    <Card>
                        <CardHeader icon={<AlertTriangle className="h-4 w-4" />} title="Known data gaps" description="What open government data does not provide. NLAMS does not fill these with invented values." />
                        <CardBody>
                            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-700">
                                {coverage.data.gaps.map((g) => <li key={g}>{g}</li>)}
                            </ul>
                        </CardBody>
                    </Card>
                </>
            )}
        </div>
    )
}

/** State → district → sub-district → villages, straight from the loaded LGD units. */
function Explorer() {
    const states = useLgdStates()
    const [state, setState] = React.useState<AdminUnit | null>(null)
    const [district, setDistrict] = React.useState<AdminUnit | null>(null)
    const [sub, setSub] = React.useState<AdminUnit | null>(null)
    const [q, setQ] = React.useState('')
    const districts = useLgdUnits(state ? { level: 'DISTRICT', parent: state.id, limit: 200 } : null)
    const subs = useLgdUnits(district ? { level: 'SUBDISTRICT', parent: district.id, limit: 200 } : null)
    const villages = useLgdUnits(sub ? { level: 'VILLAGE', parent: sub.id, q: q.trim() || undefined, limit: 200 } : null)

    const pick = (list: AdminUnit[] | undefined, id: string) => list?.find((u) => u.id === id) ?? null
    return (
        <Card>
            <CardHeader icon={<MapPinned className="h-4 w-4" />} title="Explore LGD units" description="Names and codes exactly as published in the Local Government Directory." />
            <CardBody className="space-y-4">
                <div className="grid gap-3 text-xs font-semibold text-ink-700 sm:grid-cols-3">
                    <label className="space-y-1">State / UT
                        <select className={input} value={state?.id ?? ''} onChange={(e) => { setState(pick(states.data, e.target.value)); setDistrict(null); setSub(null) }}>
                            <option value="">Select</option>
                            {states.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">District
                        <select className={input} disabled={!state} value={district?.id ?? ''} onChange={(e) => { setDistrict(pick(districts.data?.items, e.target.value)); setSub(null) }}>
                            <option value="">Select</option>
                            {districts.data?.items.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">Sub-district
                        <select className={input} disabled={!district} value={sub?.id ?? ''} onChange={(e) => setSub(pick(subs.data?.items, e.target.value))}>
                            <option value="">Select</option>
                            {subs.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    </label>
                </div>
                {sub && (
                    <div className="space-y-2">
                        <input className={input + ' max-w-sm'} placeholder="Filter villages by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter villages by name" />
                        <div className="max-h-80 overflow-y-auto rounded-lg border border-ink-100">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-paper text-left text-[11px] uppercase tracking-wide text-ink-500">
                                    <tr>
                                        <th className="px-3 py-2 font-semibold">Village</th>
                                        <th className="px-3 py-2 font-semibold">LGD code</th>
                                        <th className="px-3 py-2 font-semibold">Census 2011</th>
                                        <th className="px-3 py-2 font-semibold">Status / category</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-ink-100">
                                    {villages.data?.items.map((v) => (
                                        <tr key={v.id}>
                                            <td className="px-3 py-1.5 text-ink-900">{v.name}{v.nameLocal && <span className="ml-1.5 text-ink-500">{v.nameLocal}</span>}</td>
                                            <td className="px-3 py-1.5 tabular-nums text-ink-700">{v.lgdCode}</td>
                                            <td className="px-3 py-1.5 tabular-nums text-ink-700">{v.census2011Code ?? '—'}</td>
                                            <td className="px-3 py-1.5 text-ink-600">{v.category ?? '—'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {villages.data && villages.data.items.length === 0 && <p className="px-3 py-3 text-sm text-ink-600">No village matches.</p>}
                        </div>
                        {villages.data?.truncated && <p className="text-xs text-ink-500">Showing the first 200 — filter by name to narrow.</p>}
                    </div>
                )}
            </CardBody>
        </Card>
    )
}

function IntegrationRegister({ rows }: { rows: LandRecordIntegration[] }) {
    const { role } = useSessionUser()
    const canEdit = role === 'SUPER_ADMIN'
    const update = useUpdateIntegration()
    const [editing, setEditing] = React.useState<LandRecordIntegration | null>(null)
    const [form, setForm] = React.useState({ status: 'NOT_INTEGRATED' as IntegrationStatus, recordSystem: '', portalUrl: '', authorizationReference: '', coverageNotes: '' })
    const open = (r: LandRecordIntegration) => {
        setEditing(r)
        setForm({ status: r.status, recordSystem: r.recordSystem ?? '', portalUrl: r.portalUrl ?? '', authorizationReference: r.authorizationReference ?? '', coverageNotes: r.coverageNotes ?? '' })
    }
    const active = rows.filter((r) => r.status === 'ACTIVE').length

    return (
        <Card>
            <CardHeader
                icon={<Landmark className="h-4 w-4" />}
                title="State land-record integrations"
                description={`Records of Rights, survey numbers and ownership are held by each State/UT. NLAMS reads them only through an authorised integration — ${active} of ${rows.length} active.`}
            />
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="border-b border-ink-100 text-left text-[11px] uppercase tracking-wide text-ink-500">
                        <tr>
                            <th className="px-4 py-2.5 font-semibold sm:px-5">State / UT</th>
                            <th className="px-4 py-2.5 font-semibold">Status</th>
                            <th className="px-4 py-2.5 font-semibold">Record system</th>
                            <th className="px-4 py-2.5 font-semibold">Authorisation</th>
                            {canEdit && <th className="px-4 py-2.5" />}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-ink-100">
                        {rows.map((r) => (
                            <tr key={r.id}>
                                <td className="px-4 py-2.5 font-medium text-ink-900 sm:px-5">{r.stateName}<span className="ml-1.5 text-xs font-normal text-ink-500">LGD {r.lgdStateCode}</span></td>
                                <td className="px-4 py-2.5">
                                    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${INTEGRATION_STATUS[r.status].tone}`}>{INTEGRATION_STATUS[r.status].label}</span>
                                </td>
                                <td className="px-4 py-2.5 text-ink-700">
                                    {r.recordSystem ?? '—'}
                                    {r.portalUrl && <a href={r.portalUrl} target="_blank" rel="noreferrer" className="ml-1 inline-flex text-brand-700" aria-label="Open portal"><ExternalLink className="h-3.5 w-3.5" /></a>}
                                </td>
                                <td className="px-4 py-2.5 text-ink-700">{r.authorizationReference ?? '—'}</td>
                                {canEdit && (
                                    <td className="px-4 py-2.5 text-right">
                                        <Button size="sm" variant="outline" onClick={() => open(r)}><PencilLine className="h-3.5 w-3.5" /> Update</Button>
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {rows.length === 0 && <CardBody className="text-sm text-ink-600"><Database className="mr-1 inline h-4 w-4" />The register is created when the LGD States/UTs are loaded.</CardBody>}

            <ConfirmDialog
                open={editing !== null}
                title={editing ? `Land records — ${editing.stateName}` : ''}
                description="Record only what is true: an integration is authorised or active only with a MoU, government order or API agreement."
                confirmLabel="Save"
                pending={update.isPending}
                error={update.error instanceof Error ? update.error.message : null}
                onConfirm={() => {
                    if (!editing) return
                    update.mutate(
                        {
                            stateCode: editing.lgdStateCode,
                            body: {
                                status: form.status,
                                recordSystem: form.recordSystem.trim() || null,
                                portalUrl: form.portalUrl.trim() || null,
                                authorizationReference: form.authorizationReference.trim() || null,
                                coverageNotes: form.coverageNotes.trim() || null,
                            },
                        },
                        { onSuccess: () => { toast.success('Integration register updated'); setEditing(null) } },
                    )
                }}
                onCancel={() => { setEditing(null); update.reset() }}
            >
                <div className="grid gap-3 text-xs font-semibold text-ink-700">
                    <label className="space-y-1">Status
                        <select className={input} value={form.status} onChange={(e) => setForm((s) => ({ ...s, status: e.target.value as IntegrationStatus }))}>
                            {(Object.keys(INTEGRATION_STATUS) as IntegrationStatus[]).map((s) => <option key={s} value={s}>{INTEGRATION_STATUS[s].label}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">Record system<input className={input} value={form.recordSystem} onChange={(e) => setForm((s) => ({ ...s, recordSystem: e.target.value }))} /></label>
                    <label className="space-y-1">Portal (https)<input className={input} value={form.portalUrl} onChange={(e) => setForm((s) => ({ ...s, portalUrl: e.target.value }))} /></label>
                    <label className="space-y-1">Authorisation reference<input className={input} value={form.authorizationReference} onChange={(e) => setForm((s) => ({ ...s, authorizationReference: e.target.value }))} /></label>
                    <label className="space-y-1">Coverage notes<textarea className={input + ' h-20 py-2'} value={form.coverageNotes} onChange={(e) => setForm((s) => ({ ...s, coverageNotes: e.target.value }))} /></label>
                </div>
            </ConfirmDialog>
        </Card>
    )
}

/** One State/UT, level by level: what LGD publishes vs what NLAMS holds; a Super Admin can re-sync it. */
export function StateVerification({ fixedStateCode }: { fixedStateCode?: number }) {
    const { role } = useSessionUser()
    const states = useLgdStates()
    const [chosen, setStateCode] = React.useState<number | null>(null)
    const stateCode = fixedStateCode ?? chosen
    const [checked, setChecked] = React.useState<number | null>(fixedStateCode ?? null)
    const check = useStateReconciliation(checked)
    const sync = useStateSyncStatus()
    const start = useStartStateSync()
    const running = !!sync.data?.running


    const latestSync = sync.data && sync.data.stateCode === stateCode ? sync.data : null
    return (
        <Card>
            <CardHeader
                icon={<ShieldCheck className="h-4 w-4" />}
                title="Verify a State/UT against LGD"
                description="Compares every level NLAMS holds for the State/UT with the verified LGD snapshot: nothing missing, nothing outdated, nothing extra, every parent link intact."
            />
            <CardBody className="space-y-4">
                <div className="flex flex-wrap items-end gap-2">
                    {fixedStateCode === undefined && <label className="space-y-1 text-xs font-semibold text-ink-700">State / UT
                        <select className={input + ' min-w-64'} value={stateCode ?? ''} onChange={(e) => setStateCode(e.target.value ? Number(e.target.value) : null)}>
                            <option value="">Select</option>
                            {states.data?.map((s) => <option key={s.id} value={s.lgdCode}>{s.name}</option>)}
                        </select>
                    </label>}
                    <Button size="sm" disabled={stateCode === null || check.isFetching} onClick={() => { setChecked(stateCode); if (checked === stateCode) void check.refetch() }}>
                        {check.isFetching ? 'Checking every level…' : checked === stateCode ? 'Check again' : 'Check against LGD'}
                    </Button>
                    {role === 'SUPER_ADMIN' && (
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={stateCode === null || running || start.isPending}
                            onClick={() =>
                                stateCode !== null &&
                                start.mutate(stateCode, {
                                    onSuccess: () => toast.success('Sync started'),
                                    onError: (e) => toast.error(e instanceof Error ? e.message : 'Sync could not start'),
                                })
                            }
                        >
                            <RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} /> {running ? `Syncing ${sync.data?.stateName ?? ''}…` : 'Sync this State/UT'}
                        </Button>
                    )}
                </div>

                {latestSync && (latestSync.running || latestSync.results || latestSync.error) && (
                    <div className="rounded-lg border border-ink-100 bg-ink-50/50 px-3 py-2 text-xs text-ink-700">
                        <p className="font-semibold text-ink-900">{latestSync.running ? 'Sync in progress' : latestSync.error ? 'Sync failed' : 'Last sync'} — {latestSync.stateName}</p>
                        {latestSync.error && <p className="text-rust-700">{latestSync.error}</p>}
                        {latestSync.log.map((l) => <p key={l} className="font-mono">{l}</p>)}
                    </div>
                )}

                {check.isError && <ErrorState error={check.error} onRetry={() => check.refetch()} />}
                {check.data && !check.isFetching && (
                    <div className="space-y-2">
                        <p className={`flex items-center gap-1.5 text-sm font-semibold ${check.data.matches ? 'text-emerald-700' : 'text-rust-700'}`}>
                            {check.data.matches ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                            {check.data.stateName}: {check.data.matches ? 'every level matches LGD' : 'differences from LGD found'}
                            <span className="font-normal text-ink-500">· LGD snapshot {day(check.data.snapshot.observedOn)} · checked {new Date(check.data.checkedAt).toLocaleTimeString('en-IN')}</span>
                        </p>
                        <div className="overflow-x-auto rounded-lg border border-ink-100">
                            <table className="w-full text-sm">
                                <thead className="border-b border-ink-100 text-left text-[11px] uppercase tracking-wide text-ink-500">
                                    <tr>
                                        <th className="px-3 py-2 font-semibold">Level</th>
                                        <th className="px-3 py-2 text-right font-semibold">Published by LGD</th>
                                        <th className="px-3 py-2 text-right font-semibold">Valid</th>
                                        <th className="px-3 py-2 text-right font-semibold">In NLAMS</th>
                                        <th className="px-3 py-2 text-right font-semibold">Missing</th>
                                        <th className="px-3 py-2 text-right font-semibold">Outdated</th>
                                        <th className="px-3 py-2 text-right font-semibold">Extra</th>
                                        <th className="px-3 py-2 text-right font-semibold">Broken links</th>
                                        <th className="px-3 py-2 text-right font-semibold">Rejected</th>
                                        <th className="px-3 py-2 font-semibold">Result</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-ink-100">
                                    {check.data.levels.map((l) => (
                                        <tr key={l.level}>
                                            <td className="px-3 py-1.5 font-medium text-ink-900">{LEVEL_LABEL[l.level]}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(l.published)}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(l.expected)}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(l.loaded)}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(l.missing)}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(l.outdated)}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(l.extra)}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(l.brokenParents)}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums" title={l.samples.rejected.map((r) => `${r.code}: ${r.reason}`).join('\n') || undefined}>{fmt(l.rejected)}</td>
                                            <td className="px-3 py-1.5">
                                                {l.matches ? <span className="text-emerald-700">Matches</span> : <span className="text-rust-700" title={[...l.samples.missing, ...l.samples.outdated, ...l.samples.extra].join(', ')}>Differs</span>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <p className="text-xs text-ink-500">
                            Rejected: published by LGD but invalid (for example, a parent unit LGD does not publish); listed in the sync log, never guessed.
                            {' '}Villages linked to a block: {fmt(check.data.villageLinks.withBlock)} of {fmt(check.data.villageLinks.villages)}; to a gram panchayat: {fmt(check.data.villageLinks.withGramPanchayat)}.
                        </p>
                    </div>
                )}
            </CardBody>
        </Card>
    )
}

/** The national atlas: India coloured by an LGD count, with a ranked list beside it. */
function Atlas() {
    const summary = useGeographySummary()
    const [metric, setMetric] = React.useState<AtlasMetric>('villages')
    const rows = summary.data ?? []
    const ranked = [...rows].sort((a, b) => b[metric] - a[metric])
    const max = Math.max(0, ...rows.map((r) => r[metric]))
    const label = ATLAS_METRICS.find((m) => m.key === metric)!.label
    return (
        <Card className="overflow-hidden">
            <CardHeader icon={<MapPinned className="h-4 w-4" />} title="Atlas of India" description="Shaded by the selected LGD count. Hover a State/UT for its figures; click to open it." />
            <CardBody className="space-y-4">
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Map measure">
                    {ATLAS_METRICS.map((m) => (
                        <button
                            key={m.key}
                            type="button"
                            role="tab"
                            aria-selected={metric === m.key}
                            onClick={() => setMetric(m.key)}
                            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${metric === m.key ? 'bg-[#0b3d2c] text-white shadow-sm' : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100'}`}
                        >
                            {m.label}
                        </button>
                    ))}
                </div>
                {summary.isLoading && <TableSkeleton />}
                {summary.isError && <ErrorState error={summary.error} onRetry={() => summary.refetch()} />}
                {rows.length > 0 && (
                    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                        <div className="rounded-2xl bg-gradient-to-b from-[#eef9f2] to-white p-2 sm:p-4">
                            <IndiaAtlasMap rows={rows} metric={metric} />
                            <div className="mt-2 flex justify-center"><AtlasLegend max={max} label={label} /></div>
                        </div>
                        <ol className="max-h-[640px] space-y-1 overflow-y-auto pr-1">
                            {ranked.map((r, i) => (
                                <li key={r.lgdCode}>
                                    <Link to={ROUTES.geographyState(r.lgdCode)} className="group flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-emerald-50">
                                        <span className="w-5 text-right text-[11px] tabular-nums text-ink-400">{i + 1}</span>
                                        <span className="min-w-0 flex-1">
                                            <span className="flex items-baseline justify-between gap-2">
                                                <span className="truncate text-sm font-medium text-ink-900 group-hover:text-emerald-800">{r.name}{r.type === 'UT' && <span className="ml-1.5 text-[10px] font-semibold text-emerald-700">UT</span>}</span>
                                                <span className="text-xs tabular-nums text-ink-700">{fmt(r[metric])}</span>
                                            </span>
                                            <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-emerald-50">
                                                <span className="block h-full rounded-full bg-gradient-to-r from-[#4ade80] to-[#0b3d2c]" style={{ width: `${max ? (r[metric] / max) * 100 : 0}%` }} />
                                            </span>
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ol>
                    </div>
                )}
            </CardBody>
        </Card>
    )
}
