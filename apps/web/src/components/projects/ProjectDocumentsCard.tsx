import * as React from 'react'
import { CheckCircle2, Download, FileText, Loader2, RefreshCcw, ShieldCheck, Upload, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/data-state'
import { toast } from '@/components/ui/toast'
import { useSessionUser } from '@/hooks/use-session-user'
import { openPrivateDocument } from '@/services/citizen.service'
import {
    DOC_CATEGORY_LABEL,
    PIA_DOC_CATEGORIES,
    projectRecordsService,
    useProjectDocuments,
    useRecordMutation,
    type DocCategory,
    type DocStatus,
    type ProjectDoc,
} from '@/services/project-records.service'

const VERIFIER_ROLES = ['VERIFICATION_OFFICER', 'LAND_ACQUISITION_OFFICER', 'DISTRICT_OFFICER', 'STATE_OFFICER', 'CENTRAL_OFFICER']
const PIA_STAGES = ['DRAFT', 'SUBMITTED', 'UNDER_SCRUTINY', 'DOCUMENT_VERIFICATION']

const STATUS_STYLE: Record<DocStatus, string> = {
    PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
    UNDER_REVIEW: 'bg-sky-50 text-sky-800 border-sky-200',
    VERIFIED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    REJECTED: 'bg-rust-50 text-rust-800 border-rust-200',
    SUPERSEDED: 'bg-ink-100 text-ink-600 border-ink-200',
}
const STATUS_LABEL: Record<DocStatus, string> = {
    PENDING: 'Awaiting verification',
    UNDER_REVIEW: 'Under review',
    VERIFIED: 'Verified',
    REJECTED: 'Rejected',
    SUPERSEDED: 'Superseded',
}

const errText = (e: unknown) => (e instanceof Error ? e.message : 'The request failed')

export function ProjectDocumentsCard({ project }: { project: { id: string; status: string; implementingAgencyOrgId?: string } }) {
    const { user, role, isPia } = useSessionUser()
    const docs = useProjectDocuments(project.id)
    const officer = !isPia && role !== 'SUPER_ADMIN' && role !== 'VIEWER'
    const canUpload = project.status !== 'COMPLETED' && (officer || (isPia && PIA_STAGES.includes(project.status)))
    const isVerifier = !!role && VERIFIER_ROLES.includes(role)
    const categories = (Object.keys(DOC_CATEGORY_LABEL) as DocCategory[]).filter((c) => !isPia || PIA_DOC_CATEGORIES.includes(c))

    const [category, setCategory] = React.useState<DocCategory>(categories[0])
    const [title, setTitle] = React.useState('')
    const [file, setFile] = React.useState<File | null>(null)
    const [internalOnly, setInternalOnly] = React.useState(false)
    const fileRef = React.useRef<HTMLInputElement>(null)

    const upload = useRecordMutation(project.id, (form: FormData) => projectRecordsService.upload(form))
    const decide = useRecordMutation(project.id, (v: { id: string; decision: 'VERIFIED' | 'REJECTED'; remarks?: string }) =>
        projectRecordsService.decide(v.id, v.decision, v.remarks),
    )
    const reupload = useRecordMutation(project.id, (v: { id: string; form: FormData }) => projectRecordsService.addVersion(v.id, v.form))

    const submitUpload = (e: React.FormEvent) => {
        e.preventDefault()
        if (!file) return toast.error('Choose a file', 'PDF, JPEG or PNG, up to 5 MB.')
        const form = new FormData()
        form.set('projectId', project.id)
        form.set('category', category)
        form.set('title', title.trim() || DOC_CATEGORY_LABEL[category])
        if (officer && internalOnly) form.set('internalOnly', 'true')
        form.set('file', file, file.name)
        upload.mutate(form, {
            onSuccess: () => {
                toast.success('Document uploaded', 'It now awaits verification by an officer.')
                setTitle('')
                setFile(null)
                setInternalOnly(false)
                if (fileRef.current) fileRef.current.value = ''
            },
            onError: (err) => toast.error('Upload failed', errText(err)),
        })
    }

    const onDecide = (d: ProjectDoc, decision: 'VERIFIED' | 'REJECTED') => {
        let remarks: string | undefined
        if (decision === 'REJECTED') {
            remarks = window.prompt(`Why is "${d.title}" rejected? The uploader sees this and must correct it.`)?.trim()
            if (!remarks) return
        }
        decide.mutate(
            { id: d.id, decision, remarks },
            {
                onSuccess: () => toast.success(decision === 'VERIFIED' ? 'Document verified' : 'Document rejected'),
                onError: (err) => toast.error('Could not record the decision', errText(err)),
            },
        )
    }

    const onReupload = (d: ProjectDoc, f: File) => {
        const form = new FormData()
        form.set('file', f, f.name)
        form.set('remarks', `Corrected version of ${d.title}`)
        reupload.mutate(
            { id: d.id, form },
            {
                onSuccess: () => toast.success('Corrected version uploaded', 'It awaits verification again.'),
                onError: (err) => toast.error('Upload failed', errText(err)),
            },
        )
    }

    const list = docs.data ?? []
    const counts = {
        verified: list.filter((d) => d.verificationStatus === 'VERIFIED').length,
        waiting: list.filter((d) => d.verificationStatus === 'PENDING' || d.verificationStatus === 'UNDER_REVIEW').length,
        rejected: list.filter((d) => d.verificationStatus === 'REJECTED').length,
    }

    return (
        <section className="rounded-xl border border-ink-200 bg-paper p-5 shadow-xs sm:p-6 space-y-4" aria-labelledby="project-docs">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 pb-3">
                <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                        <ShieldCheck className="h-4 w-4" aria-hidden />
                    </div>
                    <div>
                        <h3 id="project-docs" className="text-sm font-bold text-ink-900">Documents &amp; verification</h3>
                        <p className="text-[11px] text-ink-500">
                            Upload the proposal and statutory records; officers verify them. Until verified records exist, the responsible officer may approve each stage directly.
                        </p>
                    </div>
                </div>
                <div className="flex gap-2 text-[11px] font-semibold">
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-800">{counts.verified} verified</span>
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800">{counts.waiting} awaiting</span>
                    {counts.rejected > 0 && <span className="rounded-full border border-rust-200 bg-rust-50 px-2 py-0.5 text-rust-800">{counts.rejected} rejected</span>}
                </div>
            </div>

            {canUpload && (
                <form onSubmit={submitUpload} className="grid gap-3 rounded-lg border border-dashed border-ink-300 bg-ink-50/50 p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                    <label className="space-y-1 text-xs">
                        <span className="font-semibold text-ink-800">Type</span>
                        <select value={category} onChange={(e) => setCategory(e.target.value as DocCategory)} className="h-9 w-full rounded-md border border-ink-300 bg-paper px-2 text-xs">
                            {categories.map((c) => <option key={c} value={c}>{DOC_CATEGORY_LABEL[c]}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1 text-xs">
                        <span className="font-semibold text-ink-800">Title</span>
                        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={DOC_CATEGORY_LABEL[category]} maxLength={200} className="h-9 w-full rounded-md border border-ink-300 bg-paper px-2 text-xs" />
                    </label>
                    <label className="space-y-1 text-xs">
                        <span className="font-semibold text-ink-800">File (PDF, JPEG, PNG · 5 MB)</span>
                        <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-brand-50 file:px-2 file:py-1.5 file:text-xs file:font-semibold file:text-brand-800" />
                    </label>
                    <div className="flex items-center gap-3">
                        {officer && (
                            <label className="flex items-center gap-1 text-[11px] text-ink-600" title="Hidden from the implementing agency">
                                <input type="checkbox" checked={internalOnly} onChange={(e) => setInternalOnly(e.target.checked)} /> Internal
                            </label>
                        )}
                        <Button type="submit" variant="primary" size="sm" disabled={upload.isPending}>
                            {upload.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Upload
                        </Button>
                    </div>
                </form>
            )}

            {docs.isLoading ? (
                <Skeleton className="h-24" />
            ) : docs.isError ? (
                <ErrorState error={docs.error} onRetry={() => void docs.refetch()} />
            ) : list.length === 0 ? (
                <EmptyState
                    title="No documents yet"
                    description={isPia ? 'Upload the project proposal before submitting the project.' : 'The agency’s proposal and the officers’ records appear here once uploaded.'}
                />
            ) : (
                <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
                    {list.map((d) => {
                        const mine = d.uploadedBy?.id === user?.id
                        const open = d.verificationStatus === 'PENDING' || d.verificationStatus === 'UNDER_REVIEW'
                        const canDecide = isVerifier && open && !mine
                        const canReupload = canUpload && (d.verificationStatus === 'REJECTED' || d.verificationStatus === 'PENDING')
                        return (
                            <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-xs">
                                <FileText className="h-4 w-4 shrink-0 text-ink-400" aria-hidden />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate font-semibold text-ink-900">
                                        {d.title} {d.currentVersion > 1 && <span className="font-normal text-ink-500">· v{d.currentVersion}</span>}
                                        {d.isInternalOnly && <span className="ml-1 rounded bg-ink-100 px-1 text-[10px] font-semibold text-ink-600">INTERNAL</span>}
                                    </p>
                                    <p className="truncate text-[11px] text-ink-500">
                                        {DOC_CATEGORY_LABEL[d.category] ?? d.category} · {d.uploadedBy?.fullName ?? '—'} · {new Date(d.createdAt).toLocaleDateString('en-IN')}
                                        {d.verifiedBy && d.verificationStatus !== 'PENDING' && ` · ${d.verificationStatus === 'VERIFIED' ? 'verified' : 'decided'} by ${d.verifiedBy.fullName}`}
                                    </p>
                                    {d.verificationStatus === 'REJECTED' && d.remarks && <p className="mt-0.5 text-[11px] text-rust-700">Reason: {d.remarks}</p>}
                                </div>
                                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLE[d.verificationStatus]}`}>{STATUS_LABEL[d.verificationStatus]}</span>
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        title="Download"
                                        onClick={() => openPrivateDocument(() => projectRecordsService.content(d.id), d.fileName).catch((e) => toast.error('Could not open the document', errText(e)))}
                                        className="rounded-md border border-ink-200 p-1.5 text-ink-600 hover:bg-ink-50"
                                    >
                                        <Download className="h-3.5 w-3.5" />
                                    </button>
                                    {canDecide && (
                                        <>
                                            <Button type="button" size="sm" variant="primary" disabled={decide.isPending} onClick={() => onDecide(d, 'VERIFIED')}>
                                                <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                                            </Button>
                                            <Button type="button" size="sm" variant="outline" disabled={decide.isPending} onClick={() => onDecide(d, 'REJECTED')}>
                                                <XCircle className="h-3.5 w-3.5" /> Reject
                                            </Button>
                                        </>
                                    )}
                                    {canReupload && (
                                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-ink-300 px-2 py-1 text-[11px] font-semibold text-ink-800 hover:bg-ink-50" title="Upload a corrected version">
                                            <RefreshCcw className="h-3.5 w-3.5" /> New version
                                            <input type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onReupload(d, f); e.target.value = '' }} />
                                        </label>
                                    )}
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}
            {isVerifier && counts.waiting > 0 && (
                <p className="text-[11px] text-ink-500">You cannot verify a document you uploaded yourself; another officer must.</p>
            )}
        </section>
    )
}
