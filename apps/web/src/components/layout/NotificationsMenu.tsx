import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bell, CheckCheck } from 'lucide-react'
import { notificationsService, type AppNotification } from '@/services/notifications.service'
import { notificationKeys, useMarkAllNotificationsRead, useMarkNotificationRead, useUnreadNotificationCount } from '@/hooks/use-notifications'
import { useDismiss } from '@/hooks/use-dismiss'
import { ROUTES } from '@/constants/routes'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const LATEST = 6

/** Bell with the real unread count; opens the user's latest notifications (own only, server-enforced). */
export function NotificationsMenu() {
    const navigate = useNavigate()
    const [open, setOpen] = React.useState(false)
    const containerRef = React.useRef<HTMLDivElement>(null)
    const triggerRef = React.useRef<HTMLButtonElement>(null)
    const close = React.useCallback(() => setOpen(false), [])
    useDismiss(open, close, containerRef, triggerRef)

    const unread = useUnreadNotificationCount().data?.unreadCount ?? 0
    const latest = useQuery({
        queryKey: [...notificationKeys.all, 'latest'],
        queryFn: () => notificationsService.list({ page: 1, limit: LATEST }),
        enabled: open,
        staleTime: 15_000,
    })
    const markRead = useMarkNotificationRead()
    const markAll = useMarkAllNotificationsRead()

    const openItem = (n: AppNotification) => {
        if (!n.isRead) markRead.mutate(n.id)
        setOpen(false)
        // Only follow in-app links.
        if (n.linkUrl && n.linkUrl.startsWith('/')) navigate(n.linkUrl)
    }

    return (
        <div className="relative" ref={containerRef}>
            <button
                ref={triggerRef}
                type="button"
                onClick={() => setOpen((o) => !o)}
                className={cn(
                    'relative inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-600 hover:bg-ink-100',
                    open && 'bg-ink-100',
                )}
                aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
                aria-haspopup="dialog"
                aria-expanded={open}
            >
                <Bell className="h-[18px] w-[18px]" />
                {unread > 0 && (
                    <span className="tabular absolute right-0.5 top-0.5 min-w-4 rounded-full bg-rust-600 px-1 text-center text-[10px] font-bold leading-4 text-paper">
                        {unread > 9 ? '9+' : unread}
                    </span>
                )}
            </button>

            {open && (
                <div
                    role="dialog"
                    aria-label="Notifications"
                    className="absolute right-0 top-full z-40 mt-1 w-[22rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-lg border border-ink-200 bg-paper shadow-raised"
                >
                    <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
                        <p className="text-sm font-semibold text-ink-900">
                            Notifications{unread > 0 && <span className="ml-1.5 font-normal text-ink-500">· {unread} unread</span>}
                        </p>
                        {unread > 0 && (
                            <button
                                type="button"
                                onClick={() => markAll.mutate()}
                                disabled={markAll.isPending}
                                className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800 disabled:opacity-60"
                            >
                                <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Mark all read
                            </button>
                        )}
                    </div>

                    <div className="scroll-panel max-h-[min(24rem,60vh)]">
                        {latest.isLoading ? (
                            <ul className="space-y-3 p-4" aria-busy="true">
                                {[0, 1, 2].map((i) => (
                                    <li key={i} className="space-y-1.5">
                                        <div className="h-3 w-2/3 animate-pulse rounded bg-ink-100" />
                                        <div className="h-3 w-full animate-pulse rounded bg-ink-100" />
                                    </li>
                                ))}
                            </ul>
                        ) : latest.isError ? (
                            <div className="p-5 text-center text-sm text-ink-600">
                                Notifications could not be loaded.{' '}
                                <button type="button" onClick={() => void latest.refetch()} className="font-medium text-brand-700 hover:underline">
                                    Try again
                                </button>
                            </div>
                        ) : !latest.data?.items.length ? (
                            <div className="px-5 py-8 text-center">
                                <Bell className="mx-auto h-6 w-6 text-ink-300" aria-hidden />
                                <p className="mt-2 text-sm font-medium text-ink-800">You're all caught up</p>
                                <p className="mt-0.5 text-xs text-ink-500">Decisions on your work items will appear here.</p>
                            </div>
                        ) : (
                            <ul className="divide-y divide-ink-100">
                                {latest.data.items.map((n) => (
                                    <li key={n.id}>
                                        <button
                                            type="button"
                                            onClick={() => openItem(n)}
                                            className={cn('flex w-full gap-3 px-4 py-3 text-left hover:bg-ink-50', !n.isRead && 'bg-brand-50/40')}
                                        >
                                            <span
                                                className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.isRead ? 'bg-transparent' : 'bg-brand-600')}
                                                aria-label={n.isRead ? undefined : 'Unread'}
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span className={cn('block truncate text-sm', n.isRead ? 'text-ink-700' : 'font-semibold text-ink-900')}>{n.title}</span>
                                                <span className="mt-0.5 line-clamp-2 block text-xs text-ink-600">{n.message}</span>
                                                <time className="mt-1 block text-[11px] text-ink-400" dateTime={n.createdAt}>
                                                    {formatDateTime(n.createdAt)}
                                                </time>
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <Link
                        to={ROUTES.notifications}
                        onClick={() => setOpen(false)}
                        className="block border-t border-ink-100 px-4 py-2.5 text-center text-sm font-medium text-brand-700 hover:bg-ink-50"
                    >
                        View all notifications
                    </Link>
                </div>
            )}
        </div>
    )
}
