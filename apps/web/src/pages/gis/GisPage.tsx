import * as React from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { Crosshair, ExternalLink, Layers, MapPinOff, Search, X } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/data-state'
import { DemoDataNotice, DemoTag } from '@/components/ui/demo-notice'
import { StatusBadge } from '@/components/common/StatusBadge'
import { useProjects } from '@/hooks/use-projects'
import { hasGeometry, listSpatialParcels, type SpatialParcel } from '@/services/gis-parcels.service'
import { PARCEL_STATUS_META } from '@/constants/status'
import { PARCEL_STATUS_COLORS } from '@/components/gis/parcel-status-colors'
import { ParcelLedgerChain } from '@/components/gis/ParcelLedgerChain'
import { formatArea, formatINR } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ParcelStatus } from '@/types'

const CadastreMap = React.lazy(() => import('@/components/gis/CadastreMap').then((m) => ({ default: m.CadastreMap })))

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-ink-500">{label}</dt>
            <dd className="text-sm text-ink-900">{children}</dd>
        </div>
    )
}

function ParcelDetails({ p, onClose }: { p: SpatialParcel; onClose: () => void }) {
    return (
        <div className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
                <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-500">Survey no.</p>
                    <h2 className="text-lg font-bold text-ink-900">{p.surveyNumber}</h2>
                    {p.khasraNumber && <p className="text-xs text-ink-500">Khasra {p.khasraNumber}</p>}
                </div>
                <button type="button" onClick={onClose} className="rounded p-1 text-ink-500 hover:bg-ink-100" aria-label="Clear selection">
                    <X className="h-4 w-4" />
                </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={p.status} type="parcel" />
                {p.metadata?.isSyntheticParcel && <DemoTag />}
                {!hasGeometry(p) && <span className="text-[11px] text-amber-700">No boundary recorded</span>}
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                <Detail label="Village">{p.village}</Detail>
                <Detail label="Tehsil">{p.tehsil || '—'}</Detail>
                <Detail label="District">{p.district}</Detail>
                <Detail label="State">{p.state}</Detail>
                <Detail label="Area"><span className="tabular">{formatArea(p.areaHectares)}</span></Detail>
                <Detail label="Land type">{p.landType.replace(/_/g, ' ').toLowerCase()}</Detail>
                <Detail label="Landowners on record">{p.landownerCount}</Detail>
                <Detail label="Assessed compensation"><span className="tabular">{p.compensationInr ? formatINR(p.compensationInr) : '—'}</span></Detail>
            </dl>
            <div className="rounded-md border border-ink-200 bg-ink-50 p-2.5 text-xs">
                <p className="text-ink-500">Project</p>
                <Link to={`/dashboard/projects/${p.projectId}`} className="font-medium text-brand-700 hover:underline">
                    {p.projectTitle ?? p.projectCode}
                </Link>
                <p className="font-mono text-[11px] text-ink-500">{p.projectCode}</p>
            </div>
            <Link
                to={`/dashboard/parcels/${p.id}`}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-brand-700 px-3 py-2 text-sm font-semibold text-paper hover:bg-brand-800"
            >
                Open parcel record <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <p className="text-[11px] text-ink-500">Ownership details are on the parcel record, subject to your access.</p>
            <ParcelLedgerChain parcelId={p.id} />
        </div>
    )
}

/**
 * GIS cadastre: real parcel geometries from GET /parcels (jurisdiction-scoped).
 * The development data's polygons are synthetic and labelled as such.
 */
export function GisPage() {
    const [params, setParams] = useSearchParams()
    const projectId = params.get('projectId') ?? ''
    const status = params.get('status') ?? ''
    const district = params.get('district') ?? ''
    const selectedId = params.get('parcelId')
    const [searchInput, setSearchInput] = React.useState('')
    const [search, setSearch] = React.useState('')
    const [fitAll, setFitAll] = React.useState(0)

    React.useEffect(() => {
        const t = setTimeout(() => setSearch(searchInput.trim()), 300)
        return () => clearTimeout(t)
    }, [searchInput])

    const setParam = (k: string, v: string | null) => {
        const next = new URLSearchParams(params)
        if (v) next.set(k, v)
        else next.delete(k)
        if (k !== 'parcelId') next.delete('parcelId')
        setParams(next, { replace: true })
    }

    const projects = useProjects({ limit: 100 })
    const parcels = useQuery({
        queryKey: ['parcels', 'spatial', projectId, status, district, search],
        queryFn: () => listSpatialParcels({ projectId: projectId || undefined, status: status || undefined, district: district || undefined, search: search || undefined }),
        placeholderData: keepPreviousData,
    })
    // District options come from the unfiltered-by-district set so the list does not collapse.
    const districtSource = useQuery({
        queryKey: ['parcels', 'spatial', 'districts', projectId],
        queryFn: () => listSpatialParcels({ projectId: projectId || undefined }),
        staleTime: 5 * 60_000,
    })
    const districts = [...new Set((districtSource.data ?? []).map((p) => p.district))].sort()

    const list = parcels.data ?? []
    const withGeometry = list.filter(hasGeometry).length
    const selected = list.find((p) => p.id === selectedId) ?? null
    const anySynthetic = list.some((p) => p.metadata?.isSyntheticParcel)
    const select = (id: string | null) => setParam('parcelId', id)

    const listRef = React.useRef<HTMLUListElement>(null)
    React.useEffect(() => {
        if (selectedId) listRef.current?.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' })
    }, [selectedId])

    const statusesPresent = [...new Set(list.map((p) => p.status))]

    return (
        <div className="space-y-4">
            <PageHeader
                title="GIS cadastre"
                description="Parcel boundaries recorded in NLAMS for your jurisdiction. Select a parcel on the map or in the list."
                breadcrumbs={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'GIS cadastre' }]}
                actions={
                    <Button variant="outline" size="sm" onClick={() => setFitAll((n) => n + 1)} disabled={!withGeometry}>
                        <Crosshair className="h-4 w-4" /> Fit all parcels
                    </Button>
                }
            />

            {anySynthetic && (
                <DemoDataNotice>
                    <strong>Synthetic boundaries.</strong> These parcel polygons are seeded demonstration geometry stored in the NLAMS database — not surveyed cadastral records.
                </DemoDataNotice>
            )}

            <Card className="p-3">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
                        <label htmlFor="gis-search" className="sr-only">Search parcels</label>
                        <input
                            id="gis-search"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            placeholder="Survey no., khasra, village"
                            className="h-9 w-full rounded-md border border-ink-300 pl-9 pr-3 text-sm focus:border-brand-600 focus:outline-none"
                        />
                    </div>
                    <label className="sr-only" htmlFor="gis-project">Project</label>
                    <select id="gis-project" value={projectId} onChange={(e) => setParam('projectId', e.target.value || null)} className="h-9 rounded-md border border-ink-300 bg-paper px-3 text-sm">
                        <option value="">All projects</option>
                        {(projects.data ?? []).map((p) => (
                            <option key={p.id} value={p.id}>{p.code} — {p.title}</option>
                        ))}
                    </select>
                    <label className="sr-only" htmlFor="gis-district">District</label>
                    <select id="gis-district" value={district} onChange={(e) => setParam('district', e.target.value || null)} className="h-9 rounded-md border border-ink-300 bg-paper px-3 text-sm">
                        <option value="">All districts</option>
                        {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                    <label className="sr-only" htmlFor="gis-status">Acquisition status</label>
                    <select id="gis-status" value={status} onChange={(e) => setParam('status', e.target.value || null)} className="h-9 rounded-md border border-ink-300 bg-paper px-3 text-sm">
                        <option value="">All statuses</option>
                        {(Object.keys(PARCEL_STATUS_META) as ParcelStatus[]).map((s) => (
                            <option key={s} value={s}>{PARCEL_STATUS_META[s].label}</option>
                        ))}
                    </select>
                </div>
            </Card>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                <Card className="relative h-[460px] overflow-hidden lg:h-[calc(100vh-17rem)] lg:min-h-[520px]">
                    <React.Suspense fallback={<Skeleton className="h-full w-full rounded-none" />}>
                        <CadastreMap parcels={list} selectedId={selectedId} onSelect={select} fitAllSignal={fitAll} />
                    </React.Suspense>
                    {statusesPresent.length > 0 && (
                        <div className="absolute bottom-8 right-2 z-10 max-w-[200px] rounded-md border border-ink-200 bg-paper/95 p-2 text-[11px] shadow-sm">
                            <p className="mb-1 flex items-center gap-1 font-semibold text-ink-700"><Layers className="h-3 w-3" /> Acquisition status</p>
                            <ul className="space-y-0.5">
                                {statusesPresent.map((s) => (
                                    <li key={s} className="flex items-center gap-1.5 text-ink-700">
                                        <span className="h-2.5 w-3.5 shrink-0 rounded-sm border border-ink-900/20" style={{ background: PARCEL_STATUS_COLORS[s] }} aria-hidden />
                                        {PARCEL_STATUS_META[s]?.label ?? s}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {parcels.isFetching && !parcels.isLoading && (
                        <span className="absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded-full bg-ink-900/80 px-2.5 py-0.5 text-[11px] text-paper">Updating…</span>
                    )}
                </Card>

                <Card className="flex max-h-[640px] flex-col overflow-hidden lg:h-[calc(100vh-17rem)] lg:min-h-[520px] lg:max-h-none">
                    {selected ? (
                        <div className="overflow-y-auto">
                            <ParcelDetails p={selected} onClose={() => select(null)} />
                        </div>
                    ) : (
                        <>
                            <div className="border-b border-ink-100 px-4 py-2.5 text-xs text-ink-600">
                                {parcels.isLoading ? 'Loading parcels…' : `${list.length} parcel${list.length === 1 ? '' : 's'} · ${withGeometry} mapped`}
                                {list.length - withGeometry > 0 && (
                                    <span className="ml-1 text-amber-700">· {list.length - withGeometry} without boundary</span>
                                )}
                            </div>
                            {parcels.isLoading ? (
                                <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
                            ) : parcels.isError ? (
                                <ErrorState error={parcels.error} onRetry={() => parcels.refetch()} />
                            ) : list.length === 0 ? (
                                <EmptyState title="No parcels match" description="Change the filters, or the parcels in your jurisdiction have not been recorded yet." />
                            ) : (
                                <ul ref={listRef} className="flex-1 divide-y divide-ink-100 overflow-y-auto" aria-label="Parcels">
                                    {list.map((p) => (
                                        <li key={p.id} data-id={p.id}>
                                            <button
                                                type="button"
                                                onClick={() => select(p.id)}
                                                className={cn('flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-ink-50', selectedId === p.id && 'bg-brand-50')}
                                            >
                                                <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: PARCEL_STATUS_COLORS[p.status] }} aria-hidden />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate text-sm font-medium text-ink-900">Sy. {p.surveyNumber} · {p.village}</span>
                                                    <span className="block truncate text-[11px] text-ink-500">
                                                        {p.projectCode} · {PARCEL_STATUS_META[p.status]?.label ?? p.status} · {formatArea(p.areaHectares)}
                                                    </span>
                                                </span>
                                                {!hasGeometry(p) && <MapPinOff className="h-3.5 w-3.5 text-amber-600" aria-label="No boundary recorded" />}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </>
                    )}
                </Card>
            </div>
        </div>
    )
}
