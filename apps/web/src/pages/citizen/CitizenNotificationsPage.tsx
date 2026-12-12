import * as React from 'react'
import { Bell, CheckCheck, Loader2 } from 'lucide-react'
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from '@/hooks/use-notifications'
import { cn } from '@/lib/utils'

/** The citizen's own notifications (the API only ever returns the caller's own). */
export function CitizenNotificationsPage() {
    const [page, setPage] = React.useState(1)
    const [unreadOnly, setUnreadOnly] = React.useState(false)
    const { data, isLoading } = useNotifications(page, unreadOnly)
    const markRead = useMarkNotificationRead()
    const markAll = useMarkAllNotificationsRead()

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-[#0b3d2c]">Notifications</h1>
                    <p className="text-sm text-ink-500">Decisions and updates from the revenue office.</p>
                </div>
                <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-ink-600">
                        <input
                            type="checkbox"
                            checked={unreadOnly}
                            onChange={(e) => {
                                setUnreadOnly(e.target.checked)
                                setPage(1)
                            }}
                            className="h-4 w-4 accent-emerald-700"
                        />
                        Unread only
                    </label>
                    <button
                        type="button"
                        onClick={() => markAll.mutate()}
                        disabled={markAll.isPending || !data?.unreadCount}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 transition hover:bg-ink-50 disabled:opacity-50"
                    >
                        <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                    </button>
                </div>
            </div>

            <div className="rounded-2xl border border-ink-100 bg-white shadow-sm">
                {isLoading ? (
                    <p className="flex items-center gap-2 p-5 text-sm text-ink-500">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
                    </p>
                ) : !data?.items.length ? (
                    <p className="flex items-center gap-2 p-5 text-sm text-ink-500">
                        <Bell className="h-4 w-4" /> No notifications.
                    </p>
                ) : (
                    <ul className="divide-y divide-ink-100">
                        {data.items.map((n) => (
                            <li key={n.id} className={cn('flex items-start justify-between gap-4 p-4', !n.isRead && 'bg-emerald-50/50')}>
                                <div>
                                    <p className="text-sm font-semibold text-ink-900">{n.title}</p>
                                    <p className="mt-0.5 text-sm text-ink-600">{n.message}</p>
                                    <p className="mt-1 text-[11px] text-ink-400">{new Date(n.createdAt).toLocaleString('en-IN')}</p>
                                </div>
                                {!n.isRead && (
                                    <button
                                        type="button"
                                        onClick={() => markRead.mutate(n.id)}
                                        className="shrink-0 text-xs font-semibold text-emerald-800 hover:underline"
                                    >
                                        Mark read
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {data && data.totalPages > 1 && (
                <div className="flex items-center justify-end gap-2 text-xs">
                    <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">
                        Previous
                    </button>
                    <span>
                        Page {page} of {data.totalPages}
                    </span>
                    <button type="button" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">
                        Next
                    </button>
                </div>
            )}
        </div>
    )
}
