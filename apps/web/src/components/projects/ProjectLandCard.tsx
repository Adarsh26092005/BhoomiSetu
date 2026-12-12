import * as React from 'react'
import { Link } from 'react-router-dom'
import { Link2, Loader2, Map as MapIcon, Maximize2, Plus, Search, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/data-state'
import { toast } from '@/components/ui/toast'
import { LgdPlaceDatalists } from '@/components/common/LgdPlaceDatalists'
import { ROUTES } from '@/constants/routes'
import { useSessionUser } from '@/hooks/use-session-user'
import type { GeoGeometry } from '@/services/citizen-lands.service'
import {
    projectRecordsService,
    useProjectParcels,
    useRecordMutation,
    type NewProjectParcel,
} from '@/services/project-records.service'
import { useQuery } from '@tanstack/react-query'
import { ParcelDrawMap } from './ParcelDrawMap'

const LAND_ROLES = ['SURVEY_OFFICER', 'LAND_ACQUISITION_OFFICER', 'REVENUE_OFFICER']
const LAND_STAGES = ['DRAFT', 'SUBMITTED', 'UNDER_SCRUTINY', 'DOCUMENT_VERIFICATION', 'DISTRICT_APPROVAL', 'STATE_APPROVAL', 'CENTRAL_APPROVAL', 'ON_HOLD']
const LAND_TYPES = ['AGRICULTURAL', 'HOMESTEAD', 'FOREST', 'COMMERCIAL', 'GOVERNMENT_WASTE']

const errText = (e: unknown) => (e instanceof Error ? e.message : 'The request failed')
const humanize = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())

type OwnerRow = { fullName: string; fatherOrSpouseName: string; sharePercent: string }

export function ProjectLandCard({ project }: { project: { id: string; status: string; state: string; districts: string[] } }) {
    const { role, isPia } = useSessionUser()
    const parcels = useProjectParcels(project.id)
    // The agency selects its land while the proposal is a draft; officers record it afterwards.
    const canAdd = isPia ? project.status === 'DRAFT' : !!role && LAND_ROLES.includes(role) && LAND_STAGES.includes(project.status)
    const [mode, setMode] = React.useState<'none' | 'draw' | 'register'>('none')
    const rows = React.useMemo(() => parcels.data ?? [], [parcels.data])
    const existing = React.useMemo(() => rows.map((p) => p.spatialGeometry).filter((g): g is GeoGeometry => !!g), [rows])
    const totalHa = rows.reduce((s, p) => s + p.areaHectares, 0)

    return (
        <section className="rounded-xl border border-ink-200 bg-paper p-5 shadow-xs sm:p-6 space-y-4" aria-labelledby="project-land">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 pb-3">
                <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                        <MapIcon className="h-4 w-4" aria-hidden />
                    </div>
                    <div>
                        <h3 id="project-land" className="text-sm font-bold text-ink-900">Land parcels (GIS cadastre)</h3>
                        <p className="text-[11px] text-ink-500">
                            {rows.length} parcel(s) · {totalHa.toFixed(2)} ha. Recorded by the Survey, Land Acquisition or Revenue officer; shown on the GIS cadastre.
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    {rows.length > 0 && (
                        <Link to={`${ROUTES.gis}?projectId=${project.id}`} className="inline-flex items-center gap-1.5 rounded-md border border-ink-300 px-2.5 py-1.5 text-xs font-semibold text-ink-800 hover:bg-ink-50">
                            <Maximize2 className="h-3.5 w-3.5" /> Open in GIS
                        </Link>
                    )}
                    {canAdd && (
                        <>
                            <Button type="button" size="sm" variant={mode === 'draw' ? 'primary' : 'outline'} onClick={() => setMode(mode === 'draw' ? 'none' : 'draw')}>
                                <Plus className="h-3.5 w-3.5" /> {isPia ? 'Select land on map' : 'Survey new parcel'}
                            </Button>
                            <Button type="button" size="sm" variant={mode === 'register' ? 'primary' : 'outline'} onClick={() => setMode(mode === 'register' ? 'none' : 'register')}>
                                <Link2 className="h-3.5 w-3.5" /> Add from land register
                            </Button>
                        </>
                    )}
                </div>
            </div>

            {mode === 'draw' && <DrawParcelForm project={project} existing={existing} isPia={isPia} onDone={() => setMode('none')} />}
            {mode === 'register' && <RegisterPicker projectId={project.id} onDone={() => setMode('none')} />}

            {parcels.isLoading ? (
                <Skeleton className="h-20" />
            ) : parcels.isError ? (
                <ErrorState error={parcels.error} onRetry={() => void parcels.refetch()} />
            ) : rows.length === 0 ? (
                <EmptyState
                    title="No land recorded for this project yet"
                    description={
                        isPia && canAdd
                            ? 'Select the land the project needs: draw it on the map. The area is calculated, recorded land inside it is included and its owners are notified. Submission needs at least one parcel.'
                            : canAdd
                              ? 'Survey the affected parcels and draw their boundaries, or add parcels already in the land register.'
                              : 'The agency selects the land with its proposal; officers can add more after submission.'
                    }
                />
            ) : (
                <div className="overflow-x-auto rounded-lg border border-ink-200">
                    <table className="w-full text-xs">
                        <thead className="bg-ink-50 text-left text-[11px] uppercase tracking-wide text-ink-500">
                            <tr><th className="px-3 py-2">Survey no.</th><th className="px-3 py-2">Village</th><th className="px-3 py-2">District</th><th className="px-3 py-2 text-right">Area (ha)</th><th className="px-3 py-2">Owners</th><th className="px-3 py-2">Boundary</th><th className="px-3 py-2">Status</th></tr>
                        </thead>
                        <tbody className="divide-y divide-ink-100">
                            {rows.map((p) => (
                                <tr key={p.id}>
                                    <td className="px-3 py-2 font-semibold text-ink-900">{p.surveyNumber}</td>
                                    <td className="px-3 py-2">{p.village}{p.tehsil ? `, ${p.tehsil}` : ''}</td>
                                    <td className="px-3 py-2">{p.district}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{p.areaHectares.toFixed(4)}</td>
                                    <td className="px-3 py-2">{p.ownerCount || <span className="text-amber-700">none recorded</span>}</td>
                                    <td className="px-3 py-2">{p.spatialGeometry ? <span className="text-emerald-700">on map</span> : <span className="text-amber-700">missing</span>}</td>
                                    <td className="px-3 py-2">{humanize(p.status)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    )
}

function DrawParcelForm({ project, existing, isPia, onDone }: { project: { id: string; state: string; districts: string[] }; existing: GeoGeometry[]; isPia: boolean; onDone: () => void }) {
    const recorded = useQuery({ queryKey: ['project-records', project.id, 'candidates', ''], queryFn: () => projectRecordsService.candidates(project.id) })
    const reference = React.useMemo(() => (recorded.data ?? []).map((c) => c.spatialGeometry).filter((g): g is GeoGeometry => !!g), [recorded.data])
    const [f, setF] = React.useState({ surveyNumber: isPia ? `Area ${existing.length + 1}` : '', district: project.districts[0] ?? '', tehsil: '', village: '', landType: 'AGRICULTURAL', areaHectares: '', remarks: '' })
    const [geometry, setGeometry] = React.useState<GeoGeometry | null>(null)
    const [drawnHa, setDrawnHa] = React.useState(0)
    const [owners, setOwners] = React.useState<OwnerRow[]>([{ fullName: '', fatherOrSpouseName: '', sharePercent: '100' }])
    const create = useRecordMutation(project.id, (body: NewProjectParcel) => projectRecordsService.createParcel(project.id, body))
    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }))
    const onShape = React.useCallback((g: GeoGeometry | null, ha: number) => {
        setGeometry(g)
        setDrawnHa(ha)
    }, [])

    const submit = (e: React.FormEvent) => {
        e.preventDefault()
        if (!geometry) return toast.error('Draw the boundary', 'Click at least three corners on the map.')
        const area = Number(f.areaHectares || drawnHa.toFixed(4))
        if (!(area > 0)) return toast.error('Enter the area in hectares')
        const filled = owners.filter((o) => o.fullName.trim())
        create.mutate(
            {
                surveyNumber: f.surveyNumber.trim(),
                district: f.district,
                tehsil: f.tehsil.trim() || undefined,
                village: f.village.trim(),
                landType: f.landType,
                areaHectares: Number(area.toFixed(4)),
                spatialGeometry: geometry,
                owners: filled.length ? filled.map((o) => ({ fullName: o.fullName.trim(), fatherOrSpouseName: o.fatherOrSpouseName.trim() || undefined, sharePercent: Number(o.sharePercent) })) : undefined,
                remarks: f.remarks.trim() || undefined,
            },
            {
                onSuccess: (res) => {
                    const extra = [
                        res.recordedLandIncluded ? `${res.recordedLandIncluded} recorded parcel(s) inside it included` : '',
                        res.ownersNotified ? `${res.ownersNotified} landowner(s) notified` : '',
                    ].filter(Boolean).join(', ')
                    toast.success(isPia ? 'Land selected' : 'Parcel recorded', `On the project map and the GIS cadastre.${extra ? ` ${extra}.` : ''}`)
                    onDone()
                },
                onError: (err) => toast.error('Could not record the parcel', errText(err)),
            },
        )
    }

    const input = 'h-9 w-full rounded-md border border-ink-300 bg-paper px-2 text-xs'
    return (
        <form onSubmit={submit} className="space-y-3 rounded-lg border border-brand-200 bg-brand-50/30 p-3">
            <ParcelDrawMap state={project.state} existing={existing} reference={reference} onChange={onShape} />
            {reference.length > 0 && <p className="text-[11px] text-ink-500"><span className="inline-block h-2 w-3 rounded-sm bg-amber-400/60 align-middle" /> Recorded land-register parcels (owners on record): land inside your selection is included and its owners notified.</p>}
            <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs"><span className="font-semibold">{isPia ? 'Name / survey no. *' : 'Survey no. *'}</span><input required value={f.surveyNumber} onChange={set('surveyNumber')} placeholder="e.g. 45/2" className={input} /></label>
                <label className="space-y-1 text-xs"><span className="font-semibold">District *</span>
                    <select value={f.district} onChange={set('district')} className={input}>{project.districts.map((d) => <option key={d}>{d}</option>)}</select>
                </label>
                <label className="space-y-1 text-xs"><span className="font-semibold">Land type</span>
                    <select value={f.landType} onChange={set('landType')} className={input}>{LAND_TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</select>
                </label>
                <label className="space-y-1 text-xs"><span className="font-semibold">Tehsil / taluk</span><input list="pl-place-tehsils" value={f.tehsil} onChange={set('tehsil')} className={input} /></label>
                <label className="space-y-1 text-xs"><span className="font-semibold">Village *</span><input required list="pl-place-villages" value={f.village} onChange={set('village')} className={input} /></label>
                <label className="space-y-1 text-xs"><span className="font-semibold">Area (ha) {drawnHa > 0 && <span className="font-normal text-ink-500">drawn ≈ {drawnHa.toFixed(3)}</span>}</span>
                    <input type="number" step="0.0001" min="0.0001" value={f.areaHectares} onChange={set('areaHectares')} placeholder={drawnHa > 0 ? drawnHa.toFixed(4) : 'from record'} className={input} />
                </label>
            </div>
            <LgdPlaceDatalists idPrefix="pl-place" state={project.state} district={f.district} tehsil={f.tehsil} village={f.village} />
            <div className="space-y-2">
                <p className="text-xs font-semibold text-ink-800">Owners as per the land record <span className="font-normal text-ink-500">(shares total 100%; the Revenue Officer verifies them)</span></p>
                {owners.map((o, i) => (
                    <div key={i} className="grid gap-2 sm:grid-cols-[2fr_2fr_1fr_auto]">
                        <input value={o.fullName} onChange={(e) => setOwners((r) => r.map((x, j) => (j === i ? { ...x, fullName: e.target.value } : x)))} placeholder="Owner full name" className={input} />
                        <input value={o.fatherOrSpouseName} onChange={(e) => setOwners((r) => r.map((x, j) => (j === i ? { ...x, fatherOrSpouseName: e.target.value } : x)))} placeholder="Father / spouse name" className={input} />
                        <input type="number" min="0.01" max="100" step="0.01" value={o.sharePercent} onChange={(e) => setOwners((r) => r.map((x, j) => (j === i ? { ...x, sharePercent: e.target.value } : x)))} placeholder="Share %" className={input} />
                        <button type="button" onClick={() => setOwners((r) => r.filter((_, j) => j !== i))} disabled={owners.length === 1} className="rounded border border-ink-200 px-2 text-ink-500 disabled:opacity-30" aria-label="Remove owner"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                ))}
                <button type="button" onClick={() => setOwners((r) => [...r, { fullName: '', fatherOrSpouseName: '', sharePercent: '' }])} className="text-[11px] font-semibold text-brand-700">+ Add owner</button>
            </div>
            <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={onDone}><X className="h-3.5 w-3.5" /> Cancel</Button>
                <Button type="submit" size="sm" variant="primary" disabled={create.isPending}>{create.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Record parcel</Button>
            </div>
        </form>
    )
}

function RegisterPicker({ projectId, onDone }: { projectId: string; onDone: () => void }) {
    const [search, setSearch] = React.useState('')
    const [q, setQ] = React.useState('')
    const candidates = useQuery({ queryKey: ['project-records', projectId, 'candidates', q], queryFn: () => projectRecordsService.candidates(projectId, q || undefined) })
    const link = useRecordMutation(projectId, (parcelId: string) => projectRecordsService.linkParcel(projectId, parcelId))
    return (
        <div className="space-y-3 rounded-lg border border-brand-200 bg-brand-50/30 p-3">
            <form onSubmit={(e) => { e.preventDefault(); setQ(search.trim()) }} className="flex gap-2">
                <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2 top-2.5 h-3.5 w-3.5 text-ink-400" />
                    <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Survey no., village or record reference" className="h-9 w-full rounded-md border border-ink-300 bg-paper pl-7 pr-2 text-xs" />
                </div>
                <Button type="submit" size="sm" variant="outline">Search</Button>
                <Button type="button" size="sm" variant="outline" onClick={onDone}><X className="h-3.5 w-3.5" /></Button>
            </form>
            {candidates.isLoading ? <Skeleton className="h-16" /> : candidates.isError ? <ErrorState error={candidates.error} /> : (candidates.data ?? []).length === 0 ? (
                <p className="text-xs text-ink-500">No land-register parcels in the project districts that are free to add. The Revenue Officer records land under Land register.</p>
            ) : (
                <ul className="divide-y divide-ink-100 rounded-md border border-ink-200 bg-paper">
                    {(candidates.data ?? []).map((c) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-xs">
                            <div className="min-w-0 flex-1">
                                <p className="font-semibold text-ink-900">Survey {c.surveyNumber} · {c.village}{c.tehsil ? `, ${c.tehsil}` : ''}</p>
                                <p className="text-[11px] text-ink-500">{c.district} · {c.areaHectares.toFixed(4)} ha · {c.ownerCount} owner(s) · {c.hasBoundary ? 'boundary on record' : 'no boundary'}{c.recordRefNumber ? ` · ${c.recordRefNumber}` : ''}</p>
                            </div>
                            <Button type="button" size="sm" variant="primary" disabled={link.isPending}
                                onClick={() => link.mutate(c.id, { onSuccess: () => toast.success(`Survey ${c.surveyNumber} added to the project`), onError: (err) => toast.error('Could not add the parcel', errText(err)) })}>
                                <Link2 className="h-3.5 w-3.5" /> Add
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
