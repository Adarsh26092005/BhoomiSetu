import * as React from 'react'
import { NavLink } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, X, MapPin, Globe } from 'lucide-react'
import { visibleNav, type NavItem } from '@/constants/navigation'
import { ROUTES } from '@/constants/routes'
import { useUiStore } from '@/store/ui.store'
import { useSessionUser } from '@/hooks/use-session-user'
import { useUnreadNotificationCount } from '@/hooks/use-notifications'
import { approvalService } from '@/services/approval.service'
import { apiClient } from '@/services/api-client'
import { cn } from '@/lib/utils'

/** Live counters only: every number shown here comes from the API. */
function useNavCounters(isSuperAdmin: boolean, canActOnWorkflow: boolean, userId?: string) {
    const unread = useUnreadNotificationCount()
    const pending = useQuery({
        queryKey: ['approval-requests', 'pending-count'],
        queryFn: () => approvalService.listApprovalRequests({ status: 'PENDING', limit: 1 }),
        enabled: isSuperAdmin,
        staleTime: 60_000,
    })
    const myTasks = useQuery({
        queryKey: ['workflow', 'my-open-count', userId],
        queryFn: () =>
            apiClient.get<{ total: number }>(`/workflow/tasks?assignedOfficerId=${userId}&status=PENDING&limit=1`),
        enabled: canActOnWorkflow && Boolean(userId),
        staleTime: 60_000,
    })
    return {
        unreadNotifications: unread.data?.unreadCount,
        pendingApprovals: pending.data?.total,
        myOpenTasks: myTasks.data?.total,
    } as Record<NonNullable<NavItem['counter']>, number | undefined>
}

export function Sidebar() {
    const isSidebarCollapsed = useUiStore((s) => s.isSidebarCollapsed)
    const toggleSidebar = useUiStore((s) => s.toggleSidebar)
    const isMobileNavOpen = useUiStore((s) => s.isMobileNavOpen)
    const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen)
    const { user, role, scope, isPia, isSuperAdmin, canActOnWorkflow } = useSessionUser()
    const counters = useNavCounters(isSuperAdmin, canActOnWorkflow, user?.id)
    const groups = visibleNav(role, isPia)

    // Close the mobile drawer with Escape.
    React.useEffect(() => {
        if (!isMobileNavOpen) return
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileNavOpen(false)
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [isMobileNavOpen, setMobileNavOpen])

    const scopeLabel = !scope
        ? null
        : scope.isCentral || scope.isNational
          ? 'National jurisdiction'
          : [scope.administrativeAreaName || scope.state, scope.districts?.length ? scope.districts.join(', ') : null]
                .filter(Boolean)
                .join(' · ') || (isPia ? 'Own projects only' : 'Assigned jurisdiction')

    const renderNav = (collapsed: boolean) => (
        <div className="flex h-full min-h-0 flex-col">
            {/* min-h-0 lets the list scroll inside the rail instead of pushing the footer out of view;
                the scrollbar sits in its own gutter (pr is reduced by the gutter width). */}
            <nav className="scroll-rail min-h-0 flex-1 space-y-5 pb-6 pl-3 pr-1.5 pt-4" aria-label="Main navigation">
                {groups.map((group) => (
                    <div key={group.label}>
                        {!collapsed && (
                            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-400">
                                {group.label}
                            </p>
                        )}
                        <ul className="space-y-0.5">
                            {group.items.map((item) => {
                                const Icon = item.icon
                                const count = item.counter ? counters[item.counter] : undefined
                                return (
                                    <li key={item.path}>
                                        <NavLink
                                            to={item.path}
                                            end={item.path === ROUTES.dashboard}
                                            onClick={() => setMobileNavOpen(false)}
                                            title={collapsed ? item.label : undefined}
                                            className={({ isActive }) =>
                                                cn(
                                                    'group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors',
                                                    isActive
                                                        ? 'bg-rail-active text-paper before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r before:bg-brand-400'
                                                        : 'text-ink-300 hover:bg-rail-hover hover:text-paper',
                                                    collapsed && 'justify-center px-2',
                                                )
                                            }
                                        >
                                            <Icon className="h-4 w-4 shrink-0" aria-hidden />
                                            {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                                            {count !== undefined && count > 0 && (
                                                <span
                                                    className={cn(
                                                        'tabular rounded-full bg-brand-500 px-1.5 text-[10px] font-bold leading-4 text-ink-950',
                                                        collapsed && 'absolute right-1 top-1',
                                                    )}
                                                    aria-label={`${count} ${item.counter === 'unreadNotifications' ? 'unread' : 'pending'}`}
                                                >
                                                    {count > 99 ? '99+' : count}
                                                </span>
                                            )}
                                        </NavLink>
                                    </li>
                                )
                            })}
                        </ul>
                    </div>
                ))}
            </nav>

            {scopeLabel && !collapsed && (
                <div className="mx-3 mb-3 mt-1 shrink-0 rounded-md border border-white/10 bg-white/5 p-2.5 text-[11px]">
                    <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wide text-ink-400">
                        {scope?.isCentral || scope?.isNational ? <Globe className="h-3 w-3" /> : <MapPin className="h-3 w-3" />}
                        Data scope
                    </div>
                    <p className="mt-0.5 truncate font-medium text-paper" title={scopeLabel}>{scopeLabel}</p>
                </div>
            )}

            <div className="hidden shrink-0 border-t border-white/10 p-3 lg:block">
                <button
                    type="button"
                    onClick={toggleSidebar}
                    aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
                    className={cn(
                        'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-ink-400 hover:bg-rail-hover hover:text-paper',
                        collapsed && 'justify-center px-2',
                    )}
                >
                    {collapsed ? <ChevronRight className="h-4 w-4" /> : <><ChevronLeft className="h-4 w-4" /> Collapse</>}
                </button>
            </div>
        </div>
    )

    return (
        <>
            <aside
                className={cn(
                    'sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 flex-col bg-rail transition-[width] duration-200 lg:flex',
                    isSidebarCollapsed ? 'w-16' : 'w-64',
                )}
            >
                {renderNav(isSidebarCollapsed)}
            </aside>

            {isMobileNavOpen && (
                <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
                    <div className="fixed inset-0 bg-ink-950/50" onClick={() => setMobileNavOpen(false)} aria-hidden />
                    <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-rail shadow-xl">
                        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
                            <span className="text-sm font-bold text-paper">NLAMS</span>
                            <button
                                type="button"
                                onClick={() => setMobileNavOpen(false)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-300 hover:bg-rail-hover hover:text-paper"
                                aria-label="Close navigation"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        {renderNav(false)}
                    </div>
                </div>
            )}
        </>
    )
}
