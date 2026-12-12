import * as React from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileText, Landmark, Route as RouteIcon, ShieldCheck, UserRound } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { RequestErrorState, TableSkeleton } from '@/components/ui/data-state'
import { toast } from '@/components/ui/toast'
import { ROUTES } from '@/constants/routes'
import { cn } from '@/lib/utils'
import { ID_PROOF_LABEL, formatFileSize, openPrivateDocument } from '@/services/citizen.service'
import { RECORD_SOURCE_LABEL, citizenLandsService, useAssignClaim, useClaim, useClaimOfficers, useDecideClaim } from '@/services/citizen-lands.service'
import { ClaimStatusBadge } from './OwnershipClaimsPage'

const fmt = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

export function OwnershipClaimDetailPage() {
    const { id } = useParams<{ id: string }>()
    const query = useClaim(id)
    const decide = useDecideClaim(id ?? '')
    const assign = useAssignClaim(id ?? '')
    const [decision, setDecision] = React.useState<'VERIFY' | 'REJECT' | null>(null)
    const [landownerId, setLandownerId] = React.useState('')
    const [remarks, setRemarks] = React.useState('')
    const [officerId, setOfficerId] = React.useState('')
    const c = query.data
    const officers = useClaimOfficers(id, !!c?.canAssign)

    const back = (
        <Link to={ROUTES.ownershipClaims} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-800 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to ownership claims
        </Link>
    )
    if (query.isLoading) return <TableSkeleton rows={6} cols={2} />
    if (query.isError || !c) return <RequestErrorState error={query.error} notFoundTitle="Claim not found" onRetry={() => query.refetch()} back={back} />

    const matched = c.recordedOwners.find((o) => o.landownerId === c.matchedLandownerId)

    return (
        <div className="space-y-5">
            {back}
            <PageHeader
                eyebrow={`Ownership claim · ${c.claimNumber}`}
                title={`${c.claimant.fullName} → survey no. ${c.parcel.surveyNumber}, ${c.parcel.village}`}
                description={`${c.parcel.district}, ${c.parcel.state} · filed ${fmt(c.createdAt)}`}
                actions={<ClaimStatusBadge status={c.status} />}
            />

            <div className="grid gap-5 lg:grid-cols-2">
                <Card>
                    <CardHeader title="Claimant (verified identity)" icon={<UserRound className="h-4 w-4" />} />
                    <CardBody>
                        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                            <Item label="Full name" value={c.claimant.fullName} />
                            <Item label="Father’s / spouse’s name" value={c.claimant.fatherOrSpouseName} />
                            <Item label="Date of birth" value={c.claimant.dateOfBirth ? fmt(c.claimant.dateOfBirth) : null} />
                            <Item label="Identity document" value={`${ID_PROOF_LABEL[c.claimant.idProofType] ?? c.claimant.idProofType} · ${c.claimant.idProofNumberMasked}`} />
                            <Item label="Aadhaar (last 4)" value={c.claimant.aadhaarLast4 ? `XXXX XXXX ${c.claimant.aadhaarLast4}` : null} />
                            <Item label="Residence" value={c.claimant.residence} />
                            <Item label="Land already linked" value={String(c.claimant.linkedLandRecords)} />
                        </dl>
                        {c.claimantNote && <p className="mt-4 rounded-lg bg-ink-50 p-3 text-sm text-ink-700">“{c.claimantNote}”</p>}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader title="Land record" icon={<Landmark className="h-4 w-4" />} />
                    <CardBody>
                        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                            <Item label="Survey no." value={c.parcel.surveyNumber} />
                            <Item label="ULPIN" value={c.parcel.ulpin} />
                            <Item label="Village / tehsil" value={[c.parcel.village, c.parcel.tehsil].filter(Boolean).join(', ')} />
                            <Item label="Area" value={`${c.parcel.areaHectares} ha`} />
                            <Item label="Source record" value={c.parcel.recordSource ? `${RECORD_SOURCE_LABEL[c.parcel.recordSource] ?? c.parcel.recordSource} · ${c.parcel.recordRefNumber ?? ''}` : 'Acquisition record'} />
                            <Item label="Under acquisition" value={c.parcel.underAcquisition ? 'Yes' : 'No'} />
                        </dl>
                        {c.parcel.recordSource && (
                            <Link to={ROUTES.landRegisterDetail(c.parcel.id)} className="mt-3 inline-block text-xs font-semibold text-brand-800 hover:underline">
                                Open in the land register
                            </Link>
                        )}
                    </CardBody>
                </Card>
            </div>

            <Card>
                <CardHeader
                    title="Recorded owners"
                    description={c.canDecide ? 'Choose the recorded owner the claimant is, then verify. An owner already linked to another citizen cannot be chosen.' : 'Owners currently on the record of this land.'}
                    icon={<ShieldCheck className="h-4 w-4" />}
                />
                <CardBody>
                    <ul className="divide-y divide-ink-100 text-sm">
                        {c.recordedOwners.map((o) => {
                            const selectable = c.canDecide && !o.linkedToAnotherCitizen
                            return (
                                <li key={o.landownerId}>
                                    <label className={cn('flex items-center justify-between gap-3 py-2.5', selectable && 'cursor-pointer')}>
                                        <span className="flex items-center gap-3">
                                            {c.canDecide && (
                                                <input type="radio" name="owner" disabled={!selectable} checked={landownerId === o.landownerId} onChange={() => setLandownerId(o.landownerId)} />
                                            )}
                                            <span>
                                                <span className="font-semibold text-ink-900">{o.fullName}</span>
                                                {o.fatherOrSpouseName && <span className="text-ink-500"> · s/o, d/o, w/o {o.fatherOrSpouseName}</span>}
                                                {o.aadhaarLast4 && <span className="block text-xs text-ink-500">Aadhaar XXXX XXXX {o.aadhaarLast4}</span>}
                                            </span>
                                        </span>
                                        <span className="text-right text-xs text-ink-600">
                                            {o.sharePercent}%
                                            {o.linkedToAnotherCitizen && <span className="block font-semibold text-amber-700">Linked to another citizen</span>}
                                            {matched?.landownerId === o.landownerId && <span className="block font-semibold text-emerald-700">Matched</span>}
                                        </span>
                                    </label>
                                </li>
                            )
                        })}
                    </ul>
                    {c.canDecide && (
                        <div className="mt-4 flex gap-2">
                            <Button variant="success" size="sm" disabled={!landownerId} onClick={() => setDecision('VERIFY')}>Verify claim</Button>
                            <Button variant="danger" size="sm" onClick={() => setDecision('REJECT')}>Reject</Button>
                        </div>
                    )}
                    {!c.canDecide && (c.status === 'PENDING' || c.status === 'NEEDS_INFO') && (
                        <p className="mt-4 rounded-lg bg-ink-50 p-3 text-xs text-ink-600">Only the assigned Revenue Officer can verify or reject this claim.</p>
                    )}
                    {c.decisionRemarks && (
                        <p className="mt-4 text-sm text-ink-700"><span className="font-semibold">Decision remarks ({fmt(c.decidedAt)}):</span> {c.decisionRemarks}</p>
                    )}
                </CardBody>
            </Card>

            <Card>
                <CardHeader title="Documents" description="Claim evidence and the claimant’s identity proof. Each view is recorded in the audit trail." icon={<FileText className="h-4 w-4" />} />
                <CardBody>
                    <ul className="divide-y divide-ink-100">
                        {c.documents.map((d) => (
                            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                                <div>
                                    <p className="font-semibold text-ink-900">{d.title}</p>
                                    <p className="text-xs text-ink-500">{d.fileName} · {formatFileSize(d.sizeBytes)} · {d.verificationStatus.toLowerCase()}</p>
                                </div>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        openPrivateDocument(() => citizenLandsService.claimDocument(c.id, d.id), d.fileName).catch((e) =>
                                            toast.error('Could not open the document', e instanceof Error ? e.message : undefined),
                                        )
                                    }
                                >
                                    View document
                                </Button>
                            </li>
                        ))}
                    </ul>
                </CardBody>
            </Card>

            {c.canAssign && (
                <Card>
                    <CardHeader
                        title={c.assignedOfficer ? `Assigned to ${c.assignedOfficer.fullName} — re-route` : 'Route to a Revenue Officer'}
                        description="Only Revenue Officers whose office covers the land are listed. Routing does not decide the claim."
                        icon={<RouteIcon className="h-4 w-4" />}
                    />
                    <CardBody className="flex flex-wrap items-end gap-3">
                        {officers.data && officers.data.length === 0 ? (
                            <p className="text-sm text-amber-800">No active Revenue Officer covers {c.parcel.district}, {c.parcel.state}.</p>
                        ) : (
                            <>
                                <label className="min-w-64 flex-1 space-y-1 text-xs font-semibold text-ink-700">
                                    Revenue Officer
                                    <select value={officerId} onChange={(e) => setOfficerId(e.target.value)} className="h-10 w-full rounded-lg border border-ink-300 bg-paper px-3 text-sm font-normal">
                                        <option value="">Select an officer…</option>
                                        {officers.data?.map((o) => (
                                            <option key={o.id} value={o.id} disabled={o.id === c.assignedOfficer?.id}>
                                                {o.fullName} — {o.office} ({o.level === 'DISTRICT' ? 'district office' : 'state office'})
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <Button
                                    disabled={!officerId || assign.isPending}
                                    onClick={() =>
                                        assign.mutate(officerId, {
                                            onSuccess: () => {
                                                toast.success('Claim routed')
                                                setOfficerId('')
                                            },
                                            onError: (e) => toast.error('Could not route', e instanceof Error ? e.message : undefined),
                                        })
                                    }
                                >
                                    {assign.isPending ? 'Routing…' : 'Route claim'}
                                </Button>
                            </>
                        )}
                    </CardBody>
                </Card>
            )}

            <ConfirmDialog
                open={decision !== null}
                title={decision === 'VERIFY' ? 'Verify this ownership claim?' : 'Reject this ownership claim?'}
                description={
                    decision === 'VERIFY'
                        ? `The citizen will be linked to the recorded owner “${c.recordedOwners.find((o) => o.landownerId === landownerId)?.fullName ?? ''}”, and the land will appear in their account. The ownership record itself does not change.`
                        : 'The citizen will be told the claim was not verified, with your remarks.'
                }
                confirmLabel={decision === 'VERIFY' ? 'Verify' : 'Reject'}
                tone={decision === 'VERIFY' ? 'success' : 'danger'}
                pending={decide.isPending}
                error={decide.error instanceof Error ? decide.error.message : null}
                onConfirm={() =>
                    decide.mutate(
                        { decision: decision!, landownerId: decision === 'VERIFY' ? landownerId : undefined, remarks: remarks.trim() },
                        {
                            onSuccess: () => {
                                toast.success(decision === 'VERIFY' ? 'Claim verified' : 'Claim rejected')
                                setDecision(null)
                                setRemarks('')
                            },
                        },
                    )
                }
                onCancel={() => {
                    setDecision(null)
                    decide.reset()
                }}
            >
                <label className="block space-y-1 text-xs font-semibold text-ink-700">
                    Remarks (recorded with the decision)
                    <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={3} className="w-full rounded-lg border border-ink-300 p-2 text-sm font-normal" placeholder="e.g. Name and father’s name match the RTC extract and ID proof." />
                    {remarks.trim().length > 0 && remarks.trim().length < 10 && <span className="font-normal text-rust-700">At least 10 characters.</span>}
                </label>
            </ConfirmDialog>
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
