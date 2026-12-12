import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Bell, FileSearch, Landmark, LayoutGrid, LogOut, ShieldCheck } from 'lucide-react'
import { ROUTES } from '@/constants/routes'
import { useLogout } from '@/hooks/use-auth'
import { useUnreadNotificationCount } from '@/hooks/use-notifications'
import { useAuthStore } from '@/store/auth.store'
import { cn } from '@/lib/utils'

/**
 * Layout of the citizen / landowner area. Only sections that are backed by working features appear
 * in the navigation; later modules (marketplace, transactions) are added as they ship.
 */
const NAV = [
    { label: 'Overview', to: ROUTES.citizen, icon: LayoutGrid, end: true },
    { label: 'My lands', to: ROUTES.citizenLands, icon: Landmark },
    { label: 'Ownership claims', to: ROUTES.citizenClaims, icon: FileSearch },
    { label: 'Notifications', to: ROUTES.citizenNotifications, icon: Bell, counter: true },
]

export function CitizenShell() {
    const user = useAuthStore((s) => s.session?.user)
    const logout = useLogout()
    const navigate = useNavigate()
    const { data: unread } = useUnreadNotificationCount()

    return (
        <div className="min-h-screen bg-gradient-to-b from-[#f3faf5] via-white to-[#f6fbf8] text-ink-900">
            <div className="bg-gradient-to-r from-[#052e1f] via-[#0b3d2c] to-[#11543b] text-white">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-1.5 text-[11px] sm:px-6">
                    <span>
                        <span className="font-semibold text-emerald-300">भारत सरकार</span> <span className="text-white/40">|</span>{' '}
                        <span className="font-semibold">Government of India</span>
                    </span>
                    <span className="flex items-center gap-1 text-emerald-200">
                        <ShieldCheck className="h-3.5 w-3.5" /> Citizen access
                    </span>
                </div>
            </div>

            <header className="sticky top-0 z-30 border-b border-emerald-900/10 bg-white/80 backdrop-blur-md">
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-600 to-[#5a3510] text-xs font-extrabold text-white shadow-md">
                            GOI
                        </div>
                        <div>
                            <p className="text-base font-extrabold tracking-tight text-[#0b3d2c]">NLAMS · Citizen</p>
                            <p className="text-[11px] text-ink-500">Land records &amp; supervised transactions</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="hidden text-right sm:block">
                            <p className="text-sm font-semibold text-ink-900">{user?.fullName}</p>
                            <p className="text-[11px] text-ink-500">Citizen / Landowner</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => logout.mutate(undefined, { onSettled: () => navigate(ROUTES.loginCitizen) })}
                            disabled={logout.isPending}
                            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#0b3d2c] transition hover:bg-emerald-50 disabled:opacity-60"
                        >
                            <LogOut className="h-3.5 w-3.5" /> {logout.isPending ? 'Signing out…' : 'Sign out'}
                        </button>
                    </div>
                </div>
                <nav aria-label="Citizen sections" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6">
                    {NAV.map((item) => (
                        <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.end}
                            className={({ isActive }) =>
                                cn(
                                    'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition',
                                    isActive ? 'border-emerald-700 text-[#0b3d2c]' : 'border-transparent text-ink-500 hover:text-ink-800',
                                )
                            }
                        >
                            <item.icon className="h-4 w-4" />
                            {item.label}
                            {item.counter && !!unread?.unreadCount && (
                                <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">{unread.unreadCount}</span>
                            )}
                        </NavLink>
                    ))}
                </nav>
            </header>

            <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
                <Outlet />
            </main>
        </div>
    )
}
