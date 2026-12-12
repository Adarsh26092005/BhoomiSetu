import * as React from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileText, Route as RouteIcon, ShieldCheck, UserRound } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { RequestErrorState, TableSkeleton } from '@/components/ui/data-state'
import { toast } from '@/components/ui/toast'
import { ROUTES } from '@/constants/routes'
import {
    ID_PROOF_LABEL,
    citizenService,
    formatFileSize,
    openPrivateDocument,
    useAssignRegistration,
    useCitizenRegistration,
    useDecideRegistration,
    useEligibleOfficers,
} from '@/services/citizen.service'
import { CitizenStatusBadge } from './citizen-status'

const fmt = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

export function CitizenRegistrationDetailPage() {
    const { id } = useParams<{ id: string }>()
    const query = useCitizenRegistration(id)
    const decide = useDecideRegistration(id ?? '')
    const assign = useAssignRegistration(id ?? '')
    const [decision, setDecision] = React.useState<'VERIFY' | 'REJECT' | null>(null)
    const [remarks, setRemarks] = React.useState('')
    const [officerId, setOfficerId] = React.useState('')
    const r = query.data
    const officers = useEligibleOfficers(id, !!r?.canAssign)

    const back = (
        <Link to={ROUTES.citizenRegistrations} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-800 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to registrations
        </Link>
    )

    if (query.isLoading) return <TableSkeleton rows={6} cols={2} />
    if (query.isError || !r) return <RequestErrorState error={query.error} notFoundTitle="Registration not found" onRetry={() => query.refetch()} back={back} />

    const submitDecision = () => {
        if (!decision) return
        decide.mutate(
            { decision, remarks: remarks.trim() },
            {
                onSuccess: () => {
                    toast.success(decision === 'VERIFY' ? 'Citizen verified' : 'Registration rejected')
                    setDecision(null)
                    setRemarks('')
                },
            },
        )
    }

    return (
        <div className="space-y-5">
            {back}
            <PageHeader
                eyebrow="Citizen registration"
                title={r.fullName}
                description={`${r.district}, ${r.state} · registered ${fmt(r.createdAt)}`}
                actions={<CitizenStatusBadge status={r.status} className="text-xs" />}
            />

            <div className="grid gap-5 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                    <CardHeader title="Applicant" icon={<UserRound className="h-4 w-4" />} />
                    <CardBody>
                        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                            <Item label="Full name" value={r.fullName} />
                            <Item label="Father’s / spouse’s name" value={r.fatherOrSpouseName} />
                            <Item label="Date of birth" value={r.dateOfBirth ? fmt(r.dateOfBirth) : null} />
                            <Item label="Identity document" value={`${ID_PROOF_LABEL[r.idProofType] ?? r.idProofType} · ${r.idProofNumberMasked}`} />
                            <Item label="Aadhaar (last 4)" value={r.aadhaarLast4 ? `XXXX XXXX ${r.aadhaarLast4}` : null} />
                            <Item label="Email" value={r.email} />
                            <Item label="Mobile" value={r.phone} />
                            <Item label="Address" value={[r.addressLine, r.village, r.tehsil].filter(Boolean).join(', ')} />
                            <Item label="District / State" value={`${r.district}, ${r.state}`} />
                            <Item label="PIN code" value={r.pincode} />
                        </dl>
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader title="Verification" icon={<ShieldCheck className="h-4 w-4" />} />
                    <CardBody className="space-y-3 text-sm">
                        <Item label="Verifying officer" value={r.assignedOfficer?.fullName ?? 'Unassigned'} />
                        <Item label="Office" value={r.assignedOrg?.name} />
                        {r.decidedAt && <Item label="Decided on" value={fmt(r.decidedAt)} />}
                        {r.decisionRemarks && <Item label="Remarks" value={r.decisionRemarks} />}

                        {r.canDecide && (
                            <div className="flex gap-2 pt-2">
                                <Button variant="success" size="sm" onClick={() => setDecision('VERIFY')}>Verify identity</Button>
                                <Button variant="danger" size="sm" onClick={() => setDecision('REJECT')}>Reject</Button>
                            </div>
                        )}
                        {!r.canDecide && (r.status === 'PENDING' || r.status === 'NEEDS_INFO') && (
                            <p className="rounded-lg bg-ink-50 p-3 text-xs text-ink-600">
                                Only the assigned Revenue Officer can verify or reject this registration.
                            </p>
                        )}
                    </CardBody>
                </Card>
            </div>

            <Card>
                <CardHeader title="Identity documents" description="Stored privately; each view is recorded in the audit trail." icon={<FileText className="h-4 w-4" />} />
                <CardBody>
                    <ul className="divide-y divide-ink-100">
                        {r.documents.map((d) => (
                            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                                <div>
                                    <p className="font-semibold text-ink-900">{d.title}</p>
                                    <p className="text-xs text-ink-500">{d.fileName} · {formatFileSize(d.sizeBytes)} · {d.verificationStatus.toLowerCase()}</p>
                                </div>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        openPrivateDocument(() => citizenService.getRegistrationDocument(r.id, d.id), d.fileName).catch((e) =>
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

            {r.canAssign && (
                <Card>
                    <CardHeader
                        title={r.assignedOfficer ? 'Re-route to another Revenue Officer' : 'Route to a Revenue Officer'}
                        description="Only Revenue Officers whose office covers the citizen’s residence are listed. Routing does not decide the registration."
                        icon={<RouteIcon className="h-4 w-4" />}
                    />
                    <CardBody className="flex flex-wrap items-end gap-3">
                        {officers.data && officers.data.length === 0 ? (
                            <p className="text-sm text-amber-800">
                                No active Revenue Officer covers {r.district}, {r.state}. A Revenue Officer must be onboarded for this district or state before this registration can be verified.
                            </p>
                        ) : (
                            <>
                                <label className="min-w-64 flex-1 space-y-1 text-xs font-semibold text-ink-700">
                                    Revenue Officer
                                    <select
                                        value={officerId}
                                        onChange={(e) => setOfficerId(e.target.value)}
                                        className="h-10 w-full rounded-lg border border-ink-300 bg-paper px-3 text-sm font-normal"
                                    >
                                        <option value="">Select an officer…</option>
                                        {officers.data?.map((o) => (
                                            <option key={o.id} value={o.id} disabled={o.id === r.assignedOfficer?.id}>
                                                {o.fullName} — {o.office} ({o.level === 'DISTRICT' ? 'district office' : 'state office'})
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <Button
                                    size="md"
                                    disabled={!officerId || assign.isPending}
                                    onClick={() =>
                                        assign.mutate(officerId, {
                                            onSuccess: () => {
                                                toast.success('Registration routed')
                                                setOfficerId('')
                                            },
                                            onError: (e) => toast.error('Could not route', e instanceof Error ? e.message : undefined),
                                        })
                                    }
                                >
                                    {assign.isPending ? 'Routing…' : 'Route registration'}
                                </Button>
                            </>
                        )}
                    </CardBody>
                </Card>
            )}

            <ConfirmDialog
                open={decision !== null}
                title={decision === 'VERIFY' ? 'Verify this citizen’s identity?' : 'Reject this registration?'}
                description={
                    decision === 'VERIFY'
                        ? 'Confirm that you checked the identity document against the applicant. The citizen will be able to sign in.'
                        : 'The citizen will be told the registration was not verified, with your remarks.'
                }
                confirmLabel={decision === 'VERIFY' ? 'Verify' : 'Reject'}
                tone={decision === 'VERIFY' ? 'success' : 'danger'}
                pending={decide.isPending}
                error={decide.error instanceof Error ? decide.error.message : null}
                onConfirm={submitDecision}
                onCancel={() => {
                    setDecision(null)
                    decide.reset()
                }}
            >
                <label className="block space-y-1 text-xs font-semibold text-ink-700">
                    Remarks (recorded with the decision)
                    <textarea
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        rows={3}
                        minLength={10}
                        className="w-full rounded-lg border border-ink-300 p-2 text-sm font-normal"
                        placeholder="e.g. Identity proof checked against the original at the tahsil office."
                    />
                    {remarks.trim().length > 0 && remarks.trim().length < 10 && (
                        <span className="font-normal text-rust-700">At least 10 characters.</span>
                    )}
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
