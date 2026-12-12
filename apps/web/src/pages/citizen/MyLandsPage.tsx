import { Link } from 'react-router-dom'
import { AlertTriangle, FileSearch, Landmark, Loader2, Map as MapIcon, Users } from 'lucide-react'
import { ROUTES } from '@/constants/routes'
import { humanize, useMyLands, type MyLandSummary } from '@/services/citizen-lands.service'

const fmtDate = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

/** Land recorded against the citizen in the official register. Read-only. */
export function MyLandsPage() {
    const { data, isLoading, error } = useMyLands()

    if (isLoading) {
        return (
            <div className="flex items-center gap-2 text-sm text-ink-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading your land records…
            </div>
        )
    }
    if (error || !data) {
        return (
            <div role="alert" className="rounded-2xl border border-rust-200 bg-rust-50 p-5 text-sm text-rust-800">
                Your land records could not be loaded. {error instanceof Error ? error.message : ''}
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Official land register</p>
                    <h1 className="text-2xl font-extrabold tracking-tight text-ink-900">My lands</h1>
                    <p className="mt-1 max-w-2xl text-sm text-ink-600">
                        Land appears here only after the revenue office has verified that you are a recorded owner. You cannot edit these
                        records; corrections are made by the revenue office.
                    </p>
                </div>
                <Link
                    to={ROUTES.citizenClaims}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0b3d2c] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#11543b]"
                >
                    <FileSearch className="h-4 w-4" /> Claim land in your name
                </Link>
            </header>

            {data.items.length === 0 ? (
                <section className="rounded-2xl border border-dashed border-ink-200 bg-white p-8 text-center">
                    <Landmark className="mx-auto h-8 w-8 text-ink-300" />
                    <h2 className="mt-3 text-base font-bold text-ink-900">No land is linked to your account yet</h2>
                    <p className="mx-auto mt-1 max-w-md text-sm text-ink-600">
                        If you are a recorded owner of land, file an ownership claim with your record of rights extract. The revenue office
                        of the land’s district will verify it.
                    </p>
                </section>
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {data.items.map((l) => (
                        <LandCard key={l.parcelId} land={l} />
                    ))}
                </div>
            )}

            {data.formerHoldings.length > 0 && (
                <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
                    <h2 className="text-sm font-bold text-ink-900">Former holdings</h2>
                    <p className="text-xs text-ink-500">Land you no longer own. Ownership history is kept permanently.</p>
                    <ul className="mt-3 divide-y divide-ink-100 text-sm">
                        {data.formerHoldings.map((l) => (
                            <li key={`${l.parcelId}-${l.validFrom}`} className="flex flex-wrap justify-between gap-2 py-2.5">
                                <Link to={ROUTES.citizenLandDetail(l.parcelId)} className="font-semibold text-emerald-800 hover:underline">
                                    Survey no. {l.surveyNumber}, {l.village}
                                </Link>
                                <span className="text-xs text-ink-500">
                                    {l.sharePercent}% · {fmtDate(l.validFrom)} – {fmtDate(l.validTo)}
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    )
}

function LandCard({ land: l }: { land: MyLandSummary }) {
    return (
        <Link
            to={ROUTES.citizenLandDetail(l.parcelId)}
            className="group block rounded-2xl border border-ink-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
        >
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Survey no.</p>
                    <p className="text-lg font-extrabold text-ink-900">{l.surveyNumber}</p>
                    <p className="text-sm text-ink-600">
                        {[l.village, l.tehsil].filter(Boolean).join(', ')} · {l.district}, {l.state}
                    </p>
                </div>
                <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                    {l.sharePercent}% share
                </span>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-3 text-xs">
                <div>
                    <dt className="text-ink-400">Your area</dt>
                    <dd className="font-semibold text-ink-900">{l.shareAreaHectares} ha</dd>
                </div>
                <div>
                    <dt className="text-ink-400">Parcel area</dt>
                    <dd className="font-semibold text-ink-900">{l.parcelAreaHectares} ha</dd>
                </div>
                <div>
                    <dt className="text-ink-400">Land type</dt>
                    <dd className="font-semibold text-ink-900">{humanize(l.landType)}</dd>
                </div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold">
                {l.ownerCount > 1 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-ink-50 px-2 py-0.5 text-ink-700">
                        <Users className="h-3 w-3" /> {l.ownerCount} co-owners
                    </span>
                )}
                {l.hasBoundary && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-ink-50 px-2 py-0.5 text-ink-700">
                        <MapIcon className="h-3 w-3" /> Boundary on record
                    </span>
                )}
                {l.activeEncumbrances > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">
                        <AlertTriangle className="h-3 w-3" /> {l.activeEncumbrances} encumbrance{l.activeEncumbrances > 1 ? 's' : ''}
                    </span>
                )}
                {l.underAcquisition && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rust-50 px-2 py-0.5 text-rust-800">
                        Under acquisition · {l.underAcquisition.code}
                    </span>
                )}
            </div>
        </Link>
    )
}
