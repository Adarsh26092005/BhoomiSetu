import * as React from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, FileSearch, FileText, Loader2, Upload } from 'lucide-react'
import { StateDistrictSelector } from '@/components/common/StateDistrictSelector'
import { LgdPlaceDatalists } from '@/components/common/LgdPlaceDatalists'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/components/ui/toast'
import { ROUTES } from '@/constants/routes'
import { cn } from '@/lib/utils'
import { formatFileSize, openPrivateDocument } from '@/services/citizen.service'
import { CLAIM_STATUS, citizenLandsService, useFileClaim, useMyClaims, useWithdrawClaim } from '@/services/citizen-lands.service'

const MAX_FILE_BYTES = 5 * 1024 * 1024
const ACCEPTED = ['application/pdf', 'image/jpeg', 'image/png']
const fmtDate = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')


const inputCls = 'h-10 w-full rounded-lg border border-ink-300 bg-white px-3 text-sm font-normal'

/** Ownership claims: the citizen asks the revenue office to link a recorded land to their account. */
export function CitizenClaimsPage() {
    const claims = useMyClaims()
    const fileClaim = useFileClaim()
    const withdraw = useWithdrawClaim()
    const [mode, setMode] = React.useState<'survey' | 'ulpin'>('survey')
    const [form, setForm] = React.useState({ ulpin: '', state: '', district: '', tehsil: '', village: '', surveyNumber: '', claimantNote: '' })
    const [file, setFile] = React.useState<File | null>(null)
    const [formError, setFormError] = React.useState<string | null>(null)
    const [done, setDone] = React.useState<string | null>(null)
    const [withdrawId, setWithdrawId] = React.useState<string | null>(null)
    const [fileKey, setFileKey] = React.useState(0)
    const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

    const submit = (e: React.FormEvent) => {
        e.preventDefault()
        setFormError(null)
        if (mode === 'ulpin' && !/^[A-Za-z0-9]{14}$/.test(form.ulpin.trim())) return setFormError('A ULPIN has 14 letters or digits.')
        if (mode === 'survey' && (!form.state || !form.district || !form.village.trim() || !form.surveyNumber.trim()))
            return setFormError('Enter the state, district, village and survey number.')
        if (!file) return setFormError('Attach your record of rights extract (PDF, JPEG or PNG).')
        if (!ACCEPTED.includes(file.type)) return setFormError('Only PDF, JPEG or PNG files are accepted.')
        if (file.size > MAX_FILE_BYTES) return setFormError('The file is larger than 5 MB.')

        const fd = new FormData()
        if (mode === 'ulpin') fd.set('ulpin', form.ulpin.trim())
        else for (const k of ['state', 'district', 'tehsil', 'village', 'surveyNumber'] as const) if (form[k].trim()) fd.set(k, form[k].trim())
        if (form.claimantNote.trim()) fd.set('claimantNote', form.claimantNote.trim())
        fd.set('evidence', file)
        fileClaim.mutate(fd, {
            onSuccess: (res) => {
                setDone(res.message)
                setForm({ ulpin: '', state: '', district: '', tehsil: '', village: '', surveyNumber: '', claimantNote: '' })
                setFile(null)
                setFileKey((k) => k + 1)
            },
            onError: (err) => setFormError(err instanceof Error ? err.message : 'The claim could not be filed.'),
        })
    }

    return (
        <div className="space-y-6">
            <header>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Ownership claims</p>
                <h1 className="text-2xl font-extrabold tracking-tight text-ink-900">Claim land recorded in your name</h1>
                <p className="mt-1 max-w-2xl text-sm text-ink-600">
                    Your claim goes to the Revenue Officer of the land’s district, who checks it against the land register and your
                    identity. You can only claim land that is already in the official register; you cannot add or change owners yourself.
                </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-5">
                <form onSubmit={submit} noValidate className="space-y-4 rounded-2xl border border-ink-100 bg-white p-5 shadow-sm lg:col-span-3">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                        <FileSearch className="h-4 w-4 text-emerald-700" /> New claim
                    </h2>
                    {done && (
                        <p role="status" className="flex items-start gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {done}
                        </p>
                    )}
                    <div className="inline-flex rounded-full bg-ink-50 p-1 text-xs font-semibold" role="tablist">
                        {(['survey', 'ulpin'] as const).map((m) => (
                            <button
                                key={m}
                                type="button"
                                role="tab"
                                aria-selected={mode === m}
                                onClick={() => setMode(m)}
                                className={cn('rounded-full px-3 py-1.5 transition', mode === m ? 'bg-white text-[#0b3d2c] shadow-sm' : 'text-ink-500')}
                            >
                                {m === 'survey' ? 'By survey number' : 'By ULPIN'}
                            </button>
                        ))}
                    </div>

                    {mode === 'ulpin' ? (
                        <label className="block space-y-1 text-xs font-semibold text-ink-700">
                            ULPIN (Bhu-Aadhaar)
                            <input value={form.ulpin} onChange={set('ulpin')} maxLength={14} className={cn(inputCls, 'font-mono uppercase')} placeholder="14 characters" />
                        </label>
                    ) : (
                        <>
                            <StateDistrictSelector
                                stateValue={form.state}
                                onStateChange={(v) => setForm((f) => ({ ...f, state: v, district: '' }))}
                                districtValue={form.district}
                                onDistrictChange={(v) => setForm((f) => ({ ...f, district: v }))}
                                stateId="claim-state"
                                districtId="claim-district"
                            />
                            <div className="grid gap-4 sm:grid-cols-3">
                                <label className="space-y-1 text-xs font-semibold text-ink-700">
                                    Tehsil / taluk (optional)
                                    <input value={form.tehsil} onChange={set('tehsil')} className={inputCls} list="claim-place-tehsils" autoComplete="off" />
                                </label>
                                <label className="space-y-1 text-xs font-semibold text-ink-700">
                                    Village
                                    <input value={form.village} onChange={set('village')} className={inputCls} list="claim-place-villages" autoComplete="off" />
                                </label>
                                <LgdPlaceDatalists idPrefix="claim-place" state={form.state} district={form.district} tehsil={form.tehsil} village={form.village} />
                                <label className="space-y-1 text-xs font-semibold text-ink-700">
                                    Survey number
                                    <input value={form.surveyNumber} onChange={set('surveyNumber')} className={inputCls} placeholder="e.g. 45/2" />
                                </label>
                            </div>
                        </>
                    )}

                    <label className="block space-y-1 text-xs font-semibold text-ink-700">
                        How do you hold this land? (optional)
                        <textarea value={form.claimantNote} onChange={set('claimantNote')} rows={2} maxLength={1000} className="w-full rounded-lg border border-ink-300 p-2 text-sm font-normal" placeholder="e.g. Inherited from my father; mutation entry no. 1234" />
                    </label>

                    <label className="block space-y-1 text-xs font-semibold text-ink-700">
                        Record of rights extract (7/12, RTC, Khatauni, Jamabandi…)
                        <span className="flex items-center gap-3 rounded-lg border border-dashed border-ink-300 p-3 font-normal">
                            <Upload className="h-4 w-4 text-ink-400" />
                            <input key={fileKey} type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
                            {file && <span className="text-xs text-ink-500">{formatFileSize(file.size)}</span>}
                        </span>
                    </label>

                    {formError && <p role="alert" className="rounded-lg bg-rust-50 p-3 text-sm text-rust-800">{formError}</p>}
                    <button
                        type="submit"
                        disabled={fileClaim.isPending}
                        className="inline-flex items-center gap-2 rounded-full bg-[#0b3d2c] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#11543b] disabled:opacity-60"
                    >
                        {fileClaim.isPending && <Loader2 className="h-4 w-4 animate-spin" />} File claim
                    </button>
                </form>

                <aside className="space-y-3 rounded-2xl border border-ink-100 bg-[#f6fbf8] p-5 text-sm text-ink-700 lg:col-span-2">
                    <h2 className="font-bold text-ink-900">What happens next</h2>
                    <ol className="list-decimal space-y-2 pl-5">
                        <li>The Revenue Officer matches you to an owner recorded on that land.</li>
                        <li>If the record and your identity agree, the land appears in <Link to={ROUTES.citizenLands} className="font-semibold text-emerald-800 underline">My lands</Link>.</li>
                        <li>If the land is not in the register yet, the revenue office must record it first from the government record.</li>
                    </ol>
                </aside>
            </div>

            <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
                <h2 className="text-sm font-bold text-ink-900">Your claims</h2>
                {claims.isLoading ? (
                    <p className="mt-3 flex items-center gap-2 text-sm text-ink-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
                ) : claims.error ? (
                    <p role="alert" className="mt-3 text-sm text-rust-800">Your claims could not be loaded.</p>
                ) : claims.data!.length === 0 ? (
                    <p className="mt-3 text-sm text-ink-600">You have not filed any claim.</p>
                ) : (
                    <ul className="mt-3 divide-y divide-ink-100">
                        {claims.data!.map((c) => (
                            <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                                <div className="space-y-0.5">
                                    <p className="font-semibold text-ink-900">
                                        Survey no. {c.parcel.surveyNumber}, {c.parcel.village}
                                        <span className="ml-2 font-mono text-xs font-normal text-ink-500">{c.claimNumber}</span>
                                    </p>
                                    <p className="text-xs text-ink-500">
                                        {c.parcel.district}, {c.parcel.state} · filed {fmtDate(c.createdAt)}
                                        {c.office && ` · ${c.office}`}
                                    </p>
                                    {c.decisionRemarks && <p className="text-xs text-ink-700">Remarks: {c.decisionRemarks}</p>}
                                    {c.documents.map((d) => (
                                        <button
                                            key={d.id}
                                            type="button"
                                            onClick={() => openPrivateDocument(() => citizenLandsService.ownDocument(d.id), d.fileName).catch(() => toast.error('Could not open the document'))}
                                            className="mr-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                                        >
                                            <FileText className="h-3 w-3" /> {d.title}
                                        </button>
                                    ))}
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', CLAIM_STATUS[c.status].tone)}>{CLAIM_STATUS[c.status].label}</span>
                                    {c.status === 'VERIFIED' && (
                                        <Link to={ROUTES.citizenLandDetail(c.parcel.id)} className="text-xs font-semibold text-emerald-800 hover:underline">View land</Link>
                                    )}
                                    {(c.status === 'PENDING' || c.status === 'NEEDS_INFO') && (
                                        <button type="button" onClick={() => setWithdrawId(c.id)} className="text-xs font-semibold text-rust-700 hover:underline">
                                            Withdraw
                                        </button>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <ConfirmDialog
                open={withdrawId !== null}
                title="Withdraw this claim?"
                description="The revenue office will stop processing it. You can file a new claim later."
                confirmLabel="Withdraw"
                tone="danger"
                pending={withdraw.isPending}
                error={withdraw.error instanceof Error ? withdraw.error.message : null}
                onConfirm={() =>
                    withdraw.mutate(withdrawId!, {
                        onSuccess: () => {
                            toast.success('Claim withdrawn')
                            setWithdrawId(null)
                        },
                    })
                }
                onCancel={() => {
                    setWithdrawId(null)
                    withdraw.reset()
                }}
            />
        </div>
    )
}
