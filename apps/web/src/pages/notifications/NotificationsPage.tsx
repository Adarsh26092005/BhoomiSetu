import * as React from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck, Circle } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Pager } from '@/components/ui/pager'
import { EmptyState, QueryState } from '@/components/ui/data-state'
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from '@/hooks/use-notifications'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const TYPE_LABEL: Record<string, string> = {
    WORKFLOW_ASSIGNED: 'Assignment',
    STATUS_CHANGE: 'Status change',
    SLA_WARNING: 'SLA warning',
    SLA_BREACH: 'SLA breach',
    DISBURSEMENT_RECORDED: 'Disbursement',
    POSSESSION_HANDOVER: 'Possession',
    DOCUMENT_VERIFICATION: 'Document',
    SYSTEM: 'System',
}

export function NotificationsPage() {
    const [page, setPage] = React.useState(1)
    const [unreadOnly, setUnreadOnly] = React.useState(false)
    const query = useNotifications(page, unreadOnly)
    const markRead = useMarkNotificationRead()
    const markAll = useMarkAllNotificationsRead()
    const unread = query.data?.unreadCount ?? 0

    return (
        <div className="space-y-5">
            <PageHeader
                title="Notifications"
                description="Updates about tasks and projects that involve you. Only you can see these."
                breadcrumbs={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'Notifications' }]}
                actions={
                    <Button variant="outline" size="sm" disabled={unread === 0 || markAll.isPending} onClick={() => markAll.mutate()}>
                        <CheckCheck className="h-4 w-4" /> Mark all as read
                    </Button>
                }
            />

            <div className="flex items-center gap-1 rounded-md border border-ink-200 bg-paper p-1 text-xs font-medium w-fit" role="tablist">
                {[
                    { v: false, label: 'All' },
                    { v: true, label: `Unread${unread ? ` (${unread})` : ''}` },
                ].map((t) => (
                    <button
                        key={t.label}
                        role="tab"
                        aria-selected={unreadOnly === t.v}
                        onClick={() => {
                            setUnreadOnly(t.v)
                            setPage(1)
                        }}
                        className={cn('rounded px-3 py-1.5', unreadOnly === t.v ? 'bg-ink-900 text-paper' : 'text-ink-600 hover:bg-ink-50')}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            <Card>
                <QueryState
                    query={query}
                    isEmpty={(d) => d.items.length === 0}
                    empty={
                        <EmptyState
                            title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
                            description="You are notified when a workflow step assigned to you, or a project of your agency, changes status."
                        />
                    }
                >
                    {(data) => (
                        <>
                            <ul className="divide-y divide-ink-100">
                                {data.items.map((n) => (
                                    <li key={n.id} className={cn('flex gap-3 px-4 py-3 sm:px-5', !n.isRead && 'bg-brand-50/40')}>
                                        <span className="mt-1" aria-hidden>
                                            {n.isRead ? <Bell className="h-4 w-4 text-ink-300" /> : <Circle className="h-3 w-3 fill-brand-600 text-brand-600" />}
                                        </span>
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="rounded bg-ink-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-600">
                                                    {TYPE_LABEL[n.type] ?? n.type}
                                                </span>
                                                <span className="text-[11px] text-ink-500">{formatDateTime(n.createdAt)}</span>
                                                {!n.isRead && <span className="sr-only">Unread</span>}
                                            </div>
                                            <p className={cn('text-sm text-ink-900', !n.isRead && 'font-semibold')}>{n.title}</p>
                                            <p className="text-xs text-ink-600">{n.message}</p>
                                            <div className="flex flex-wrap gap-3 pt-1 text-xs">
                                                {n.linkUrl && (
                                                    <Link
                                                        to={n.linkUrl}
                                                        onClick={() => !n.isRead && markRead.mutate(n.id)}
                                                        className="font-semibold text-brand-700 hover:underline"
                                                    >
                                                        Open
                                                    </Link>
                                                )}
                                                {!n.isRead && (
                                                    <button type="button" onClick={() => markRead.mutate(n.id)} disabled={markRead.isPending} className="text-ink-600 hover:text-ink-900 hover:underline">
                                                        Mark as read
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            <Pager page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
                        </>
                    )}
                </QueryState>
            </Card>
        </div>
    )
}
