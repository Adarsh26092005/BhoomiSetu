import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, History, Landmark, Loader2, Map as MapIcon, Users } from 'lucide-react'
import { ParcelBoundaryMap } from '@/components/gis/ParcelBoundaryMap'
import { ROUTES } from '@/constants/routes'
import { ENCUMBRANCE_LABEL, RECORD_SOURCE_LABEL, humanize, useMyLand } from '@/services/citizen-lands.service'

const fmtDate = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

export function MyLandDetailPage() {
    const { parcelId } = useParams<{ parcelId: string }>()
    const { data: l, isLoading, error } = useMyLand(parcelId)

    const back = (
        <Link to={ROUTES.citizenLands} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to my lands
        </Link>
    )
    if (isLoading) {
        return (
            <div className="flex items-center gap-2 text-sm text-ink-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading the land record…
            </div>
        )
    }
    if (error || !l) {
        return (
            <div className="space-y-4">
                {back}
                <div role="alert" className="rounded-2xl border border-rust-200 bg-rust-50 p-5 text-sm text-rust-800">
                    This land record is not available. {error instanceof Error ? error.message : ''}
                </div>
            </div>
        )
    }

    return (
        <div className="space-y-6">
            {back}
            <section className="rounded-3xl bg-gradient-to-br from-[#3b1f05] via-[#5a3510] to-[#11543b] p-6 text-white shadow-xl sm:p-8">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-200">Survey no. {l.surveyNumber}</p>
                <h1 className="mt-1 text-2xl font-extrabold tracking-tight">
                    {[l.village, l.tehsil].filter(Boolean).join(', ')}
                </h1>
                <p className="text-sm text-white/75">
                    {l.district}, {l.state} {l.ulpin && <span className="font-mono">· ULPIN {l.ulpin}</span>}
                </p>
                <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                    {l.myShare ? (
                        <span className="rounded-full bg-white/15 px-3 py-1">
                            Your share {l.myShare.sharePercent}% · {l.myShare.areaHectares} ha · since {fmtDate(l.myShare.since)}
                        </span>
                    ) : (
                        <span className="rounded-full bg-white/15 px-3 py-1">You no longer own this land</span>
                    )}
                    {l.underAcquisition && (
                        <span className="rounded-full bg-rust-600/80 px-3 py-1">
                            Under acquisition: {l.underAcquisition.title} ({humanize(l.underAcquisition.status)})
                        </span>
                    )}
                </div>
            </section>

            <div className="grid gap-6 lg:grid-cols-5">
                <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm lg:col-span-3">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                        <MapIcon className="h-4 w-4 text-emerald-700" /> Recorded boundary
                    </h2>
                    <ParcelBoundaryMap geometry={l.spatialGeometry} className="mt-3 h-72" />
                </section>
                <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm lg:col-span-2">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                        <Landmark className="h-4 w-4 text-emerald-700" /> Record
                    </h2>
                    <dl className="mt-3 grid gap-3 text-sm">
                        <Item label="Total area" value={`${l.areaHectares} ha`} />
                        <Item label="Land type" value={humanize(l.landType)} />
                        <Item label="Khasra no." value={l.khasraNumber} />
                        <Item label="Source record" value={l.recordSource ? `${RECORD_SOURCE_LABEL[l.recordSource] ?? l.recordSource} · ${l.recordRefNumber ?? ''}` : null} />
                        <Item label="Recorded on" value={fmtDate(l.recordedAt)} />
                    </dl>
                </section>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                        <Users className="h-4 w-4 text-emerald-700" /> Recorded owners
                    </h2>
                    <ul className="mt-3 divide-y divide-ink-100 text-sm">
                        {l.owners.map((o, i) => (
                            <li key={i} className="flex justify-between py-2">
                                <span className="font-semibold text-ink-900">
                                    {o.fullName} {o.isYou && <span className="ml-1 rounded bg-emerald-50 px-1.5 text-[10px] font-bold text-emerald-800">You</span>}
                                </span>
                                <span className="text-ink-600">{o.sharePercent}%</span>
                            </li>
                        ))}
                    </ul>
                </section>
                <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                        <AlertTriangle className="h-4 w-4 text-amber-600" /> Encumbrances
                    </h2>
                    {l.encumbrances.length === 0 ? (
                        <p className="mt-3 text-sm text-ink-600">No active encumbrance is recorded on this land.</p>
                    ) : (
                        <ul className="mt-3 space-y-2 text-sm">
                            {l.encumbrances.map((e) => (
                                <li key={e.id} className="rounded-lg bg-amber-50 p-3 text-amber-900">
                                    <p className="font-semibold">
                                        {ENCUMBRANCE_LABEL[e.type] ?? e.type} {e.holder && <span className="font-normal">· {e.holder}</span>}
                                    </p>
                                    <p className="text-xs">Ref. {e.referenceNumber} · recorded {fmtDate(e.recordedAt)}</p>
                                    {e.description && <p className="mt-1 text-xs">{e.description}</p>}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            {l.myHistory.length > 1 || !l.isCurrentOwner ? (
                <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                        <History className="h-4 w-4 text-emerald-700" /> Your ownership history
                    </h2>
                    <ul className="mt-3 divide-y divide-ink-100 text-sm">
                        {l.myHistory.map((h, i) => (
                            <li key={i} className="flex justify-between py-2">
                                <span>{h.sharePercent}% · {h.areaHectares} ha</span>
                                <span className="text-ink-500">{fmtDate(h.validFrom)} – {h.isActive ? 'present' : fmtDate(h.validTo)}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
        </div>
    )
}

function Item({ label, value }: { label: string; value: string | null | undefined }) {
    return (
        <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{label}</dt>
            <dd className="mt-0.5 text-ink-900">{value || '—'}</dd>
        </div>
    )
}
