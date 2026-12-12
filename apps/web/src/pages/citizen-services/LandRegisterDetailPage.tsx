import * as React from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, History, Landmark, Link2, Map as MapIcon, PencilLine, ScrollText, Users } from 'lucide-react'
import { ParcelBoundaryMap } from '@/components/gis/ParcelBoundaryMap'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { RequestErrorState, TableSkeleton } from '@/components/ui/data-state'
import { toast } from '@/components/ui/toast'
import { ROUTES } from '@/constants/routes'
import {
    ENCUMBRANCE_LABEL,
    ENCUMBRANCE_TYPES,
    LAND_TYPES,
    RECORD_SOURCE_LABEL,
    citizenLandsService,
    humanize,
    useRegisterParcel,
    useRegisterParcelMutation,
    type RegisterOwner,
} from '@/services/citizen-lands.service'

const fmt = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const input = 'h-10 w-full rounded-lg border border-ink-300 bg-paper px-3 text-sm font-normal'

export function LandRegisterDetailPage() {
    const { id = '' } = useParams<{ id: string }>()
    const query = useRegisterParcel(id)
    const [encOpen, setEncOpen] = React.useState(false)
    const [enc, setEnc] = React.useState({ type: 'MORTGAGE', holder: '', referenceNumber: '', description: '' })
    const [releaseId, setReleaseId] = React.useState<string | null>(null)
    const [releaseRemarks, setReleaseRemarks] = React.useState('')
    const [correctOpen, setCorrectOpen] = React.useState(false)
    const [corr, setCorr] = React.useState({ areaHectares: '', landType: '', recordRefNumber: '', remarks: '' })

    const record = useRegisterParcelMutation(id, (body: typeof enc) =>
        citizenLandsService.recordEncumbrance(id, {
            type: body.type,
            referenceNumber: body.referenceNumber.trim(),
            holder: body.holder.trim() || undefined,
            description: body.description.trim() || undefined,
        }),
    )
    const release = useRegisterParcelMutation(id, (a: { encumbranceId: string; remarks: string }) => citizenLandsService.releaseEncumbrance(a.encumbranceId, a.remarks))
    const correct = useRegisterParcelMutation(id, (body: Record<string, unknown>) => citizenLandsService.correctRegisterParcel(id, body))

    const back = (
        <Link to={ROUTES.landRegister} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-800 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to the land register
        </Link>
    )
    if (query.isLoading) return <TableSkeleton rows={6} cols={2} />
    if (query.isError || !query.data) return <RequestErrorState error={query.error} notFoundTitle="Parcel not found" onRetry={() => query.refetch()} back={back} />
    const p = query.data

    return (
        <div className="space-y-5">
            {back}
            <PageHeader
                eyebrow={p.isRegisterParcel ? 'Land register' : `Acquisition parcel · ${p.project?.code ?? ''}`}
                title={`Survey no. ${p.surveyNumber}, ${p.village}`}
                description={`${[p.tehsil, p.district, p.state].filter(Boolean).join(', ')}${p.ulpin ? ` · ULPIN ${p.ulpin}` : ''}`}
                actions={
                    p.canCorrect ? (
                        <Button size="sm" variant="outline" onClick={() => { setCorr({ areaHectares: String(p.areaHectares), landType: p.landType, recordRefNumber: p.recordRefNumber ?? '', remarks: '' }); setCorrectOpen(true) }}>
                            <PencilLine className="h-4 w-4" /> Correct record
                        </Button>
                    ) : undefined
                }
            />

            <div className="grid gap-5 lg:grid-cols-5">
                <Card className="lg:col-span-3">
                    <CardHeader title="Recorded boundary" icon={<MapIcon className="h-4 w-4" />} />
                    <CardBody><ParcelBoundaryMap geometry={p.spatialGeometry} className="h-72" /></CardBody>
                </Card>
                <Card className="lg:col-span-2">
                    <CardHeader title="Record" icon={<Landmark className="h-4 w-4" />} />
                    <CardBody>
                        <dl className="grid gap-3 text-sm">
                            <Item label="Area" value={`${p.areaHectares} ha · ${humanize(p.landType)}`} />
                            <Item label="Khasra no." value={p.khasraNumber} />
                            <Item label="Source record" value={p.recordSource ? `${RECORD_SOURCE_LABEL[p.recordSource] ?? p.recordSource} · ${p.recordRefNumber ?? ''}` : null} />
                            <Item label="Recorded by" value={p.recordedBy ? `${p.recordedBy} · ${fmt(p.recordedAt)}` : null} />
                            <Item label="Open ownership claims" value={String(p.openClaims)} />
                            {p.project && <Item label="Acquisition project" value={`${p.project.code} · ${p.project.title} (${humanize(p.project.status)})`} />}
                        </dl>
                    </CardBody>
                </Card>
            </div>

            <Card>
                <CardHeader title="Current owners" icon={<Users className="h-4 w-4" />} />
                <CardBody><OwnerTable rows={p.owners} /></CardBody>
            </Card>

            {p.ownershipHistory.length > 0 && (
                <Card>
                    <CardHeader title="Ownership history" description="Former owners. History rows are never edited or deleted." icon={<History className="h-4 w-4" />} />
                    <CardBody><OwnerTable rows={p.ownershipHistory} history /></CardBody>
                </Card>
            )}

            <Card>
                <CardHeader
                    title="Encumbrances"
                    icon={<AlertTriangle className="h-4 w-4" />}
                    actions={p.canManageEncumbrances ? <Button size="sm" variant="outline" onClick={() => setEncOpen(true)}>Record encumbrance</Button> : undefined}
                />
                <CardBody>
                    {p.encumbrances.length === 0 ? (
                        <p className="text-sm text-ink-600">No encumbrance has been recorded.</p>
                    ) : (
                        <ul className="divide-y divide-ink-100 text-sm">
                            {p.encumbrances.map((e) => (
                                <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-2.5">
                                    <div>
                                        <p className="font-semibold text-ink-900">
                                            {ENCUMBRANCE_LABEL[e.type] ?? e.type} {e.holder && <span className="font-normal text-ink-600">· {e.holder}</span>}
                                            {!e.isActive && <span className="ml-2 rounded bg-ink-100 px-1.5 text-[10px] font-bold text-ink-600">Released</span>}
                                        </p>
                                        <p className="text-xs text-ink-500">Ref. {e.referenceNumber} · recorded by {e.recordedBy}, {fmt(e.recordedAt)}</p>
                                        {e.description && <p className="text-xs text-ink-600">{e.description}</p>}
                                        {!e.isActive && <p className="text-xs text-ink-500">Released by {e.releasedBy}, {fmt(e.releasedAt)} — {e.releaseRemarks}</p>}
                                    </div>
                                    {e.isActive && p.canManageEncumbrances && (
                                        <Button size="sm" variant="ghost" onClick={() => setReleaseId(e.id)}>Release</Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </CardBody>
            </Card>

            <Card>
                <CardHeader title="Ownership ledger" description="Tamper-evident entries for this parcel (SHA-256 chained)." icon={<ScrollText className="h-4 w-4" />} />
                <CardBody>
                    <ol className="space-y-1.5 text-xs">
                        {p.ledger.map((l) => (
                            <li key={l.sequence} className="flex flex-wrap items-center gap-2">
                                <span className="rounded bg-ink-50 px-1.5 font-mono text-ink-600">#{l.sequence}</span>
                                <span className="font-semibold text-ink-900">{humanize(l.eventType)}</span>
                                <span className="text-ink-500">{new Date(l.createdAt).toLocaleString('en-IN')}</span>
                                <span className="inline-flex items-center gap-1 font-mono text-ink-400"><Link2 className="h-3 w-3" />{l.hash.slice(0, 16)}…</span>
                            </li>
                        ))}
                    </ol>
                </CardBody>
            </Card>

            <ConfirmDialog
                open={encOpen}
                title="Record an encumbrance"
                description="It is shown to the owners of the land and stays on the record until released."
                confirmLabel="Record"
                pending={record.isPending}
                error={record.error instanceof Error ? record.error.message : null}
                onConfirm={() => {
                    if (enc.referenceNumber.trim().length < 2) return toast.error('Enter the reference number')
                    record.mutate(enc, {
                        onSuccess: () => {
                            toast.success('Encumbrance recorded')
                            setEncOpen(false)
                            setEnc({ type: 'MORTGAGE', holder: '', referenceNumber: '', description: '' })
                        },
                    })
                }}
                onCancel={() => { setEncOpen(false); record.reset() }}
            >
                <div className="grid gap-3 text-xs font-semibold text-ink-700">
                    <label className="space-y-1">Type
                        <select value={enc.type} onChange={(e) => setEnc((s) => ({ ...s, type: e.target.value }))} className={input}>
                            {ENCUMBRANCE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">Holder (bank, court, authority)<input value={enc.holder} onChange={(e) => setEnc((s) => ({ ...s, holder: e.target.value }))} className={input} /></label>
                    <label className="space-y-1">Reference number<input value={enc.referenceNumber} onChange={(e) => setEnc((s) => ({ ...s, referenceNumber: e.target.value }))} className={input} /></label>
                    <label className="space-y-1">Description<input value={enc.description} onChange={(e) => setEnc((s) => ({ ...s, description: e.target.value }))} className={input} /></label>
                </div>
            </ConfirmDialog>

            <ConfirmDialog
                open={releaseId !== null}
                title="Release this encumbrance?"
                description="The encumbrance stays in the record as released."
                confirmLabel="Release"
                tone="success"
                pending={release.isPending}
                error={release.error instanceof Error ? release.error.message : null}
                onConfirm={() =>
                    release.mutate({ encumbranceId: releaseId!, remarks: releaseRemarks.trim() }, {
                        onSuccess: () => {
                            toast.success('Encumbrance released')
                            setReleaseId(null)
                            setReleaseRemarks('')
                        },
                    })
                }
                onCancel={() => { setReleaseId(null); release.reset() }}
            >
                <label className="block space-y-1 text-xs font-semibold text-ink-700">
                    Remarks (at least 10 characters)
                    <textarea value={releaseRemarks} onChange={(e) => setReleaseRemarks(e.target.value)} rows={2} className="w-full rounded-lg border border-ink-300 p-2 text-sm font-normal" placeholder="e.g. Loan closed; no-dues certificate seen." />
                </label>
            </ConfirmDialog>

            <ConfirmDialog
                open={correctOpen}
                title="Correct the register record"
                description="Owner areas are recomputed from their shares. The correction and your remarks are written to the ledger and the audit trail."
                confirmLabel="Save correction"
                pending={correct.isPending}
                error={correct.error instanceof Error ? correct.error.message : null}
                onConfirm={() => {
                    const body: Record<string, unknown> = { remarks: corr.remarks.trim() }
                    if (Number(corr.areaHectares) !== p.areaHectares) body.areaHectares = Number(corr.areaHectares)
                    if (corr.landType !== p.landType) body.landType = corr.landType
                    if (corr.recordRefNumber.trim() && corr.recordRefNumber.trim() !== p.recordRefNumber) body.recordRefNumber = corr.recordRefNumber.trim()
                    correct.mutate(body, { onSuccess: () => { toast.success('Record corrected'); setCorrectOpen(false) } })
                }}
                onCancel={() => { setCorrectOpen(false); correct.reset() }}
            >
                <div className="grid gap-3 text-xs font-semibold text-ink-700">
                    <label className="space-y-1">Area (hectares)<input type="number" step="0.0001" value={corr.areaHectares} onChange={(e) => setCorr((s) => ({ ...s, areaHectares: e.target.value }))} className={input} /></label>
                    <label className="space-y-1">Land type
                        <select value={corr.landType} onChange={(e) => setCorr((s) => ({ ...s, landType: e.target.value }))} className={input}>
                            {LAND_TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">Record reference<input value={corr.recordRefNumber} onChange={(e) => setCorr((s) => ({ ...s, recordRefNumber: e.target.value }))} className={input} /></label>
                    <label className="space-y-1">Reason and authority (at least 10 characters)
                        <textarea value={corr.remarks} onChange={(e) => setCorr((s) => ({ ...s, remarks: e.target.value }))} rows={2} className="w-full rounded-lg border border-ink-300 p-2 text-sm font-normal" placeholder="e.g. Re-survey order RS-12 dated 02-12-2026" />
                    </label>
                </div>
            </ConfirmDialog>
        </div>
    )
}

function OwnerTable({ rows, history }: { rows: RegisterOwner[]; history?: boolean }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm">
                <thead className="border-b border-ink-100 text-left text-[11px] uppercase tracking-wide text-ink-500">
                    <tr>
                        <th className="py-2 pr-4 font-semibold">Owner</th>
                        <th className="py-2 pr-4 font-semibold">Share</th>
                        <th className="py-2 pr-4 font-semibold">Area</th>
                        <th className="py-2 pr-4 font-semibold">{history ? 'Period' : 'Since'}</th>
                        <th className="py-2 font-semibold">Citizen account</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                    {rows.map((o) => (
                        <tr key={o.id}>
                            <td className="py-2 pr-4">
                                <span className="font-semibold text-ink-900">{o.fullName}</span>
                                {o.fatherOrSpouseName && <span className="block text-xs text-ink-500">s/o, d/o, w/o {o.fatherOrSpouseName}</span>}
                            </td>
                            <td className="py-2 pr-4">{o.sharePercent}%</td>
                            <td className="py-2 pr-4">{o.areaHectares} ha</td>
                            <td className="py-2 pr-4 text-ink-600">{history ? `${fmt(o.validFrom)} – ${fmt(o.validTo)}` : fmt(o.validFrom)}</td>
                            <td className="py-2 text-xs">{o.linkedToCitizen ? <span className="font-semibold text-emerald-700">Linked</span> : <span className="text-ink-400">Not linked</span>}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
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
