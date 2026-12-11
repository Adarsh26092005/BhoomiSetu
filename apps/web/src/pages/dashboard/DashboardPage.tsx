import * as React from 'react'
import { Link } from 'react-router-dom'
import {
    AlertTriangle,
    ArrowRight,
    BarChart3,
    CheckCircle2,
    ClipboardCheck,
    Clock,
    FileStack,
    GitBranch,
    Home,
    Landmark,
    MapPinned,
    Ruler,
    ShieldCheck,
    UserCheck2,
    Wallet,
    RefreshCw,
} from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { StatCard } from '@/components/ui/stat-card'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, Skeleton, TableSkeleton } from '@/components/ui/data-state'
import { DemoDataNotice } from '@/components/ui/demo-notice'
import { StatusBadge } from '@/components/common/StatusBadge'
import { useSessionUser } from '@/hooks/use-session-user'
import { ROLE_LABELS } from '@/constants/navigation'
import { ROUTES } from '@/constants/routes'
import { formatArea, formatDate, formatDateTime, formatINR } from '@/lib/format'
import { useDashboardData, type DashboardData } from './dashboard-data'
import { ROLE_DASHBOARDS, sourcesFor, type TileKey } from './role-config'
import type { UserRole, WorkflowTask } from '@/types'
import { useQueryClient } from '@tanstack/react-query'

const OPEN_TASK = new Set(['PENDING', 'IN_REVIEW', 'ON_HOLD'])
const isOverdue = (t: WorkflowTask) => OPEN_TASK.has(t.status) && new Date(t.dueAt).getTime() < Date.now()

type TileSpec = { label: string; icon: React.ReactNode; tone: 'neutral' | 'brand' | 'success' | 'warning' | 'danger'; to?: string; value: (d: DashboardData) => React.ReactNode; hint?: (d: DashboardData) => React.ReactNode; loading: (d: DashboardData) => boolean; failed: (d: DashboardData) => boolean }

const n = (v: number | undefined) => (v === undefined ? '—' : new Intl.NumberFormat('en-IN').format(v))

const TILES: Record<TileKey, TileSpec> = {
    pendingApprovals: {
        label: 'Access requests pending',
        icon: <UserCheck2 className="h-4 w-4" />,
        tone: 'warning',
        to: ROUTES.piaApprovals,
        value: (d) => n(d.approvals.data?.total),
        hint: () => 'Officer and agency registrations',
        loading: (d) => d.approvals.isLoading,
        failed: (d) => d.approvals.isError,
    },
    projectsTotal: {
        label: 'Projects in scope',
        icon: <Landmark className="h-4 w-4" />,
        tone: 'brand',
        to: ROUTES.projects,
        value: (d) => n(d.projectSummary.data?.totalProjects),
        loading: (d) => d.projectSummary.isLoading,
        failed: (d) => d.projectSummary.isError,
    },
    projectsInProcess: {
        label: 'In statutory process',
        icon: <GitBranch className="h-4 w-4" />,
        tone: 'warning',
        to: ROUTES.projects,
        value: (d) => n(d.projectSummary.data?.inStatutoryProcess),
        hint: () => 'Not completed or rejected',
        loading: (d) => d.projectSummary.isLoading,
        failed: (d) => d.projectSummary.isError,
    },
    projectsHandedOver: {
        label: 'Possession completed',
        icon: <CheckCircle2 className="h-4 w-4" />,
        tone: 'success',
        value: (d) => n(d.projectSummary.data?.completedHandover),
        loading: (d) => d.projectSummary.isLoading,
        failed: (d) => d.projectSummary.isError,
    },
    myOpenTasks: {
        label: 'My open review steps',
        icon: <ClipboardCheck className="h-4 w-4" />,
        tone: 'brand',
        to: ROUTES.workflow,
        value: (d) => n(d.myTasks.data?.items.filter((t) => OPEN_TASK.has(t.status)).length),
        loading: (d) => d.myTasks.isLoading,
        failed: (d) => d.myTasks.isError,
    },
    myOverdueTasks: {
        label: 'Past due date',
        icon: <Clock className="h-4 w-4" />,
        tone: 'danger',
        to: ROUTES.workflow,
        value: (d) => n(d.myTasks.data?.items.filter(isOverdue).length),
        hint: () => 'Open steps assigned to you',
        loading: (d) => d.myTasks.isLoading,
        failed: (d) => d.myTasks.isError,
    },
    scopeOpenTasks: {
        label: 'Open review steps',
        icon: <ClipboardCheck className="h-4 w-4" />,
        tone: 'brand',
        to: ROUTES.workflow,
        value: (d) => n(d.scopeTasks.data?.items.filter((t) => OPEN_TASK.has(t.status)).length),
        hint: (d) => {
            const overdue = d.scopeTasks.data?.items.filter(isOverdue).length ?? 0
            return overdue ? `${overdue} past due` : 'None past due'
        },
        loading: (d) => d.scopeTasks.isLoading,
        failed: (d) => d.scopeTasks.isError,
    },
    parcelsTotal: {
        label: 'Land parcels',
        icon: <MapPinned className="h-4 w-4" />,
        tone: 'neutral',
        to: ROUTES.parcels,
        value: (d) => n(d.parcelSummary.data?.totalParcels),
        loading: (d) => d.parcelSummary.isLoading,
        failed: (d) => d.parcelSummary.isError,
    },
    parcelsVerified: {
        label: 'Parcels verified',
        icon: <CheckCircle2 className="h-4 w-4" />,
        tone: 'success',
        to: ROUTES.parcels,
        value: (d) => n(d.parcelSummary.data?.verifiedParcels),
        loading: (d) => d.parcelSummary.isLoading,
        failed: (d) => d.parcelSummary.isError,
    },
    parcelsDisputed: {
        label: 'Parcels disputed',
        icon: <AlertTriangle className="h-4 w-4" />,
        tone: 'danger',
        to: ROUTES.parcels,
        value: (d) => n(d.parcelSummary.data?.disputedParcels),
        loading: (d) => d.parcelSummary.isLoading,
        failed: (d) => d.parcelSummary.isError,
    },
    areaHectares: {
        label: 'Land under acquisition',
        icon: <Ruler className="h-4 w-4" />,
        tone: 'neutral',
        value: (d) => (d.parcelSummary.data ? formatArea(d.parcelSummary.data.totalAreaHectares) : '—'),
        hint: () => 'Sum of parcel areas in scope',
        loading: (d) => d.parcelSummary.isLoading,
        failed: (d) => d.parcelSummary.isError,
    },
    docsAwaitingReview: {
        label: 'Documents awaiting review',
        icon: <FileStack className="h-4 w-4" />,
        tone: 'warning',
        to: ROUTES.documents,
        value: (d) => {
            const c = d.documents.data?.statusCounts
            return c ? n((c.PENDING ?? 0) + (c.UNDER_REVIEW ?? 0)) : '—'
        },
        hint: (d) => (d.documents.data ? `of ${n(d.documents.data.total)} documents` : undefined),
        loading: (d) => d.documents.isLoading,
        failed: (d) => d.documents.isError,
    },
    docsVerified: {
        label: 'Documents verified',
        icon: <CheckCircle2 className="h-4 w-4" />,
        tone: 'success',
        to: ROUTES.documents,
        value: (d) => n(d.documents.data?.statusCounts?.VERIFIED ?? (d.documents.data ? 0 : undefined)),
        loading: (d) => d.documents.isLoading,
        failed: (d) => d.documents.isError,
    },
    docsRejected: {
        label: 'Documents rejected',
        icon: <AlertTriangle className="h-4 w-4" />,
        tone: 'danger',
        to: ROUTES.documents,
        value: (d) => n(d.documents.data?.statusCounts?.REJECTED ?? (d.documents.data ? 0 : undefined)),
        loading: (d) => d.documents.isLoading,
        failed: (d) => d.documents.isError,
    },
    compPayable: {
        label: 'Compensation payable',
        icon: <Wallet className="h-4 w-4" />,
        tone: 'neutral',
        to: ROUTES.compensation,
        value: (d) => (d.compensation.data?.totals ? formatINR(d.compensation.data.totals.totalPayableAmountInr ?? 0, { compact: true }) : '—'),
        hint: (d) => (d.compensation.data ? `${n(d.compensation.data.total)} assessments` : undefined),
        loading: (d) => d.compensation.isLoading,
        failed: (d) => d.compensation.isError,
    },
    compDisbursed: {
        label: 'Compensation disbursed',
        icon: <Wallet className="h-4 w-4" />,
        tone: 'success',
        to: ROUTES.compensation,
        value: (d) => (d.compensation.data?.totals ? formatINR(d.compensation.data.totals.amountDisbursedInr ?? 0, { compact: true }) : '—'),
        hint: (d) => {
            const t = d.compensation.data?.totals
            if (!t || !t.totalPayableAmountInr) return 'As recorded in assessments'
            return `${Math.round(((t.amountDisbursedInr ?? 0) / t.totalPayableAmountInr) * 100)}% of payable`
        },
        loading: (d) => d.compensation.isLoading,
        failed: (d) => d.compensation.isError,
    },
    compPending: {
        label: 'Compensation pending',
        icon: <Clock className="h-4 w-4" />,
        tone: 'warning',
        to: ROUTES.compensation,
        value: (d) => (d.compensation.data?.totals ? formatINR(d.compensation.data.totals.amountPendingInr ?? 0, { compact: true }) : '—'),
        loading: (d) => d.compensation.isLoading,
        failed: (d) => d.compensation.isError,
    },
    possessionTaken: {
        label: 'Possession taken',
        icon: <CheckCircle2 className="h-4 w-4" />,
        tone: 'success',
        to: ROUTES.possession,
        value: (d) => {
            const c = d.possession.data?.statusCounts
            return c ? n((c.POSSESSION_TAKEN ?? 0) + (c.CERTIFICATE_PENDING ?? 0) + (c.CERTIFICATE_ISSUED ?? 0)) : '—'
        },
        hint: (d) => (d.possession.data ? `of ${n(d.possession.data.total)} possession records` : undefined),
        loading: (d) => d.possession.isLoading,
        failed: (d) => d.possession.isError,
    },
    possessionOpen: {
        label: 'Possession in progress',
        icon: <ClipboardCheck className="h-4 w-4" />,
        tone: 'warning',
        to: ROUTES.possession,
        value: (d) => {
            const c = d.possession.data?.statusCounts
            if (!c) return '—'
            const done = (c.POSSESSION_TAKEN ?? 0) + (c.CERTIFICATE_PENDING ?? 0) + (c.CERTIFICATE_ISSUED ?? 0)
            return n((d.possession.data?.total ?? 0) - done)
        },
        loading: (d) => d.possession.isLoading,
        failed: (d) => d.possession.isError,
    },
    randrCases: {
        label: 'R&R cases',
        icon: <Home className="h-4 w-4" />,
        tone: 'brand',
        to: ROUTES.rehabilitation,
        value: (d) => n(d.rehabilitation.data?.total),
        loading: (d) => d.rehabilitation.isLoading,
        failed: (d) => d.rehabilitation.isError,
    },
}

function greeting() {
    const h = new Date().getHours()
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function WorkQueue({ d, mine, isPia }: { d: DashboardData; mine: boolean; isPia: boolean }) {
    const q = mine ? d.myTasks : d.scopeTasks
    const tasks = (q.data?.items ?? [])
        .filter((t) => OPEN_TASK.has(t.status))
        .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
        .slice(0, 6)
    return (
        <Card>
            <CardHeader
                title={isPia ? 'Review steps on your projects' : mine ? 'My work queue' : 'Open review steps in scope'}
                description="Sorted by due date"
                icon={<ClipboardCheck className="h-4 w-4" />}
                actions={
                    <Link to={ROUTES.workflow} className="text-xs font-semibold text-brand-700 hover:underline">
                        View all
                    </Link>
                }
            />
            {q.isLoading ? (
                <TableSkeleton rows={4} cols={3} />
            ) : q.isError ? (
                <ErrorState error={q.error} onRetry={() => q.refetch()} />
            ) : tasks.length === 0 ? (
                <EmptyState title="Nothing waiting" description={mine ? 'No open review steps are assigned to you.' : 'No open review steps in your scope.'} />
            ) : (
                <ul className="divide-y divide-ink-100">
                    {tasks.map((t) => (
                        <li key={t.id}>
                            <Link to={`/dashboard/workflow/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-ink-50 sm:px-5">
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium text-ink-900">{t.title}</p>
                                    <p className="truncate text-xs text-ink-500">
                                        {t.projectCode} · {t.assignedOfficer}
                                    </p>
                                </div>
                                <div className="flex shrink-0 flex-col items-end gap-1">
                                    <StatusBadge status={t.status} type="workflow" />
                                    <span className={isOverdue(t) ? 'text-[11px] font-semibold text-rust-700' : 'text-[11px] text-ink-500'}>
                                        {isOverdue(t) ? 'Overdue · ' : 'Due '}
                                        {formatDate(t.dueAt)}
                                    </span>
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    )
}

function ApprovalsPanel({ d }: { d: DashboardData }) {
    const q = d.approvals
    return (
        <Card>
            <CardHeader
                title="Access requests awaiting decision"
                icon={<UserCheck2 className="h-4 w-4" />}
                actions={<Link to={ROUTES.piaApprovals} className="text-xs font-semibold text-brand-700 hover:underline">Open queue</Link>}
            />
            {q.isLoading ? (
                <TableSkeleton rows={3} cols={3} />
            ) : q.isError ? (
                <ErrorState error={q.error} onRetry={() => q.refetch()} />
            ) : !q.data?.items.length ? (
                <EmptyState title="No pending requests" />
            ) : (
                <ul className="divide-y divide-ink-100">
                    {q.data.items.map((r) => (
                        <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
                            <div className="min-w-0">
                                <p className="truncate font-medium text-ink-900">{r.requesterUser?.fullName ?? r.organization?.name ?? 'Applicant'}</p>
                                <p className="truncate text-xs text-ink-500">
                                    {r.requestType.replace(/_/g, ' ').toLowerCase()} · {r.organization?.name ?? '—'}
                                </p>
                            </div>
                            <span className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800">Pending</span>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    )
}

function ActivityPanel({ d }: { d: DashboardData }) {
    const q = d.audit
    return (
        <Card>
            <CardHeader
                title="Recent activity"
                description={q.data?.scope === 'NATIONAL' ? 'Across the platform' : 'You and your organisation'}
                icon={<ShieldCheck className="h-4 w-4" />}
                actions={<Link to={ROUTES.audit} className="text-xs font-semibold text-brand-700 hover:underline">Audit trail</Link>}
            />
            {q.isLoading ? (
                <TableSkeleton rows={4} cols={2} />
            ) : q.isError ? (
                <ErrorState error={q.error} onRetry={() => q.refetch()} />
            ) : !q.data?.items.length ? (
                <EmptyState title="No recorded activity yet" />
            ) : (
                <ol className="space-y-3 px-4 py-4 sm:px-5">
                    {q.data.items.map((e) => (
                        <li key={e.id} className="flex gap-2.5 text-xs">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600" aria-hidden />
                            <div className="min-w-0">
                                <p className="text-ink-800">
                                    <span className="font-mono text-[11px] font-semibold">{e.action}</span> · {e.entityType}
                                </p>
                                <p className="text-ink-500">
                                    {e.actor?.fullName ?? 'System'} · {formatDateTime(e.createdAt)}
                                </p>
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </Card>
    )
}

function ProjectRegister({ d, isPia }: { d: DashboardData; isPia: boolean }) {
    const q = d.projects
    const rows = [...(q.data ?? [])]
        .sort((a, b) => new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime())
        .slice(0, 6)
    return (
        <Card>
            <CardHeader
                title={isPia ? 'My projects' : 'Recently updated projects'}
                icon={<Landmark className="h-4 w-4" />}
                actions={<Link to={ROUTES.projects} className="text-xs font-semibold text-brand-700 hover:underline">All projects</Link>}
            />
            {q.isLoading ? (
                <TableSkeleton rows={5} cols={4} />
            ) : q.isError ? (
                <ErrorState error={q.error} onRetry={() => q.refetch()} />
            ) : rows.length === 0 ? (
                <EmptyState title="No projects in your scope" />
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-sm">
                        <thead className="bg-ink-50 text-[11px] uppercase tracking-wide text-ink-500">
                            <tr>
                                <th scope="col" className="px-4 py-2 font-semibold sm:px-5">Project</th>
                                <th scope="col" className="px-3 py-2 font-semibold">Location</th>
                                <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                                <th scope="col" className="px-3 py-2 text-right font-semibold">Area</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-ink-100">
                            {rows.map((p) => (
                                <tr key={p.id} className="hover:bg-ink-50/60">
                                    <td className="px-4 py-2.5 sm:px-5">
                                        <Link to={`/dashboard/projects/${p.id}`} className="font-medium text-ink-900 hover:text-brand-700 hover:underline">
                                            {p.title}
                                        </Link>
                                        <span className="block font-mono text-[11px] text-ink-500">{p.code}</span>
                                    </td>
                                    <td className="px-3 py-2.5 text-xs text-ink-600">
                                        {p.districts.join(', ') || '—'}
                                        <span className="block text-ink-400">{p.state}</span>
                                    </td>
                                    <td className="px-3 py-2.5"><StatusBadge status={p.status} type="project" /></td>
                                    <td className="tabular px-3 py-2.5 text-right text-xs text-ink-700">{formatArea(p.totalAreaHectares)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </Card>
    )
}

/** Role-specific overview. Every figure comes from a jurisdiction-scoped API; nothing is estimated or invented. */
const ProjectStatusChart = React.lazy(() =>
    import('@/components/dashboard/ProjectStatusChart').then((m) => ({ default: m.ProjectStatusChart })),
)

export function DashboardPage() {
    const { user, role, isPia, scope } = useSessionUser()
    const cfg = ROLE_DASHBOARDS[(role ?? 'VIEWER') as UserRole] ?? ROLE_DASHBOARDS.VIEWER
    const sources = React.useMemo(() => sourcesFor(cfg), [cfg])
    const d = useDashboardData(sources, user?.id)
    const queryClient = useQueryClient()
    const [refreshing, setRefreshing] = React.useState(false)

    const refresh = async () => {
        setRefreshing(true)
        await queryClient.invalidateQueries()
        setRefreshing(false)
    }

    const scopeText = scope?.isCentral || scope?.isNational ? 'National scope' : isPia ? (user?.organization?.name ?? 'Your agency') : [scope?.state, scope?.districts?.join(', ')].filter(Boolean).join(' · ')
    const has = (p: (typeof cfg.panels)[number]) => cfg.panels.includes(p)

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                        {role ? ROLE_LABELS[role as UserRole] : ''}{scopeText ? ` · ${scopeText}` : ''}
                    </p>
                }
                title={`${greeting()}, ${user?.fullName?.split(' ')[0] ?? ''}`}
                description={cfg.headline}
                actions={
                    <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
                        <RefreshCw className={refreshing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /> Refresh
                    </Button>
                }
            />

            <DemoDataNotice />

            <section aria-label="Key figures" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
                {cfg.tiles.map((k) => {
                    const t = TILES[k]
                    const failed = t.failed(d)
                    return (
                        <StatCard
                            key={k}
                            label={t.label}
                            icon={t.icon}
                            tone={t.tone}
                            to={t.to}
                            loading={t.loading(d)}
                            value={failed ? <span className="text-sm font-semibold text-rust-700">Unavailable</span> : t.value(d)}
                            hint={failed ? 'Could not load from the server' : t.hint?.(d)}
                        />
                    )
                })}
            </section>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <div className="space-y-6 xl:col-span-8">
                    {has('approvals') && <ApprovalsPanel d={d} />}
                    {has('workQueue') && <WorkQueue d={d} mine={cfg.queue === 'mine'} isPia={isPia} />}
                    {has('projectRegister') && <ProjectRegister d={d} isPia={isPia} />}
                </div>
                <div className="space-y-6 xl:col-span-4">
                    {has('projectStatus') && (
                        <Card>
                            <CardHeader title="Projects by status" icon={<BarChart3 className="h-4 w-4" />} />
                            <CardBody>
                                {d.projects.isLoading ? (
                                    <TableSkeleton rows={5} cols={2} />
                                ) : d.projects.isError ? (
                                    <ErrorState error={d.projects.error} onRetry={() => d.projects.refetch()} />
                                ) : !d.projects.data?.length ? (
                                    <EmptyState title="No projects in your scope" />
                                ) : (
                                    <React.Suspense fallback={<Skeleton className="h-56" />}>
                                        <ProjectStatusChart projects={d.projects.data} />
                                    </React.Suspense>
                                )}
                            </CardBody>
                        </Card>
                    )}
                    {has('activity') && <ActivityPanel d={d} />}
                    <Card>
                        <CardHeader title="Shortcuts" />
                        <ul className="divide-y divide-ink-100">
                            {cfg.shortcuts.map((s) => (
                                <li key={s.to}>
                                    <Link to={s.to} className="flex items-center justify-between px-4 py-2.5 text-sm text-ink-800 hover:bg-ink-50 hover:text-brand-700 sm:px-5">
                                        {s.label} <ArrowRight className="h-4 w-4 text-ink-400" aria-hidden />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </Card>
                </div>
            </div>
        </div>
    )
}
