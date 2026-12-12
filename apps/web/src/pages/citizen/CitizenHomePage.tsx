import { AlertCircle, BadgeCheck, Clock, FileText, Loader2, MapPin, ShieldCheck, UserRound } from 'lucide-react'
import { ID_PROOF_LABEL, citizenService, formatFileSize, openPrivateDocument, useCitizenProfile } from '@/services/citizen.service'
import { toast } from '@/components/ui/toast'

const STATUS_COPY = {
    VERIFIED: { label: 'Identity verified', tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200', icon: BadgeCheck },
    PENDING: { label: 'Awaiting verification', tone: 'bg-amber-50 text-amber-800 ring-amber-200', icon: Clock },
    NEEDS_INFO: { label: 'More information needed', tone: 'bg-amber-50 text-amber-800 ring-amber-200', icon: AlertCircle },
    REJECTED: { label: 'Not verified', tone: 'bg-rust-50 text-rust-800 ring-rust-200', icon: AlertCircle },
    SUSPENDED: { label: 'Suspended', tone: 'bg-rust-50 text-rust-800 ring-rust-200', icon: AlertCircle },
} as const

const fmtDate = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

export function CitizenHomePage() {
    const { data: profile, isLoading, error } = useCitizenProfile()

    if (isLoading) {
        return (
            <div className="flex items-center gap-2 text-sm text-ink-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading your profile…
            </div>
        )
    }
    if (error || !profile) {
        return (
            <div role="alert" className="rounded-2xl border border-rust-200 bg-rust-50 p-5 text-sm text-rust-800">
                Your profile could not be loaded. {error instanceof Error ? error.message : ''}
            </div>
        )
    }

    const status = STATUS_COPY[profile.status]
    return (
        <div className="space-y-6">
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#3b1f05] via-[#5a3510] to-[#11543b] p-6 text-white shadow-xl sm:p-8">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-200">Citizen / Landowner</p>
                <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Namaste, {profile.fullName}</h1>
                <p className="mt-2 max-w-2xl text-sm text-white/75">
                    Your account is linked to your verified identity. Land is added to your account only from official land
                    records, after the revenue office confirms your ownership.
                </p>
                <span className={`mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${status.tone}`}>
                    <status.icon className="h-3.5 w-3.5" /> {status.label}
                    {profile.decidedAt && <span className="font-normal opacity-80">· {fmtDate(profile.decidedAt)}</span>}
                </span>
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
                <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm lg:col-span-2">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                        <UserRound className="h-4 w-4 text-emerald-700" /> Registered details
                    </h2>
                    <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                        <Item label="Full name" value={profile.fullName} />
                        <Item label="Father’s / spouse’s name" value={profile.fatherOrSpouseName} />
                        <Item label="Date of birth" value={profile.dateOfBirth ? fmtDate(profile.dateOfBirth) : null} />
                        <Item
                            label="Identity document"
                            value={`${ID_PROOF_LABEL[profile.idProofType] ?? profile.idProofType} · ${profile.idProofNumberMasked}`}
                        />
                        <Item label="Registered on" value={fmtDate(profile.createdAt)} />
                        <Item label="Verifying office" value={profile.verifyingOffice} />
                    </dl>
                </section>

                <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                        <MapPin className="h-4 w-4 text-emerald-700" /> Residence
                    </h2>
                    <p className="mt-3 text-sm text-ink-700">
                        {[profile.addressLine, profile.village, profile.tehsil].filter(Boolean).join(', ')}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-ink-900">
                        {profile.district}, {profile.state} {profile.pincode && <span className="font-normal text-ink-500">· {profile.pincode}</span>}
                    </p>
                    <p className="mt-3 text-[11px] text-ink-500">Your residence decides which revenue office handles your requests.</p>
                </section>
            </div>

            <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                    <FileText className="h-4 w-4 text-emerald-700" /> Identity documents
                </h2>
                <ul className="mt-3 divide-y divide-ink-100">
                    {profile.documents.map((d) => (
                        <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                            <div>
                                <p className="font-semibold text-ink-900">{d.title}</p>
                                <p className="text-xs text-ink-500">
                                    {d.fileName} · {formatFileSize(d.sizeBytes)} · uploaded {fmtDate(d.uploadedAt)}
                                </p>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className="text-xs font-semibold text-ink-600">{d.verificationStatus.toLowerCase()}</span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        openPrivateDocument(() => citizenService.getOwnDocument(d.id), d.fileName).catch((e) =>
                                            toast.error(e instanceof Error ? e.message : 'Could not open the document'),
                                        )
                                    }
                                    className="rounded-lg border border-ink-200 px-3 py-1.5 text-xs font-semibold text-ink-700 transition hover:bg-ink-50"
                                >
                                    View
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            </section>

            <p className="flex items-center gap-1.5 text-[11px] text-ink-500">
                <ShieldCheck className="h-3.5 w-3.5" /> Every access to your documents is recorded in the national audit trail.
            </p>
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
