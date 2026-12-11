import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LogOut, Menu, Search, ChevronDown, UserCircle2 } from 'lucide-react'
import { useLogout } from '@/hooks/use-auth'
import { useUiStore } from '@/store/ui.store'
import { useSessionUser } from '@/hooks/use-session-user'
import { ROUTES } from '@/constants/routes'
import { ROLE_LABELS } from '@/constants/navigation'
import { initials } from '@/lib/format'
import { NotificationsMenu } from './NotificationsMenu'

export function Header() {
    const navigate = useNavigate()
    const logout = useLogout()
    const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen)
    const { user, role, isPia } = useSessionUser()
    const [query, setQuery] = React.useState('')
    const [menuOpen, setMenuOpen] = React.useState(false)
    const menuRef = React.useRef<HTMLDivElement>(null)

    React.useEffect(() => {
        if (!menuOpen) return
        const close = (e: MouseEvent | KeyboardEvent) => {
            if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
        }
        document.addEventListener('mousedown', close)
        document.addEventListener('keydown', close)
        return () => {
            document.removeEventListener('mousedown', close)
            document.removeEventListener('keydown', close)
        }
    }, [menuOpen])

    const handleLogout = () => {
        // Revokes the server session, then clears local state and cache.
        logout.mutate(undefined, { onSettled: () => navigate(ROUTES.login) })
    }

    const onSearch = (e: React.FormEvent) => {
        e.preventDefault()
        const q = query.trim()
        if (q) navigate(`${ROUTES.projects}?q=${encodeURIComponent(q)}`)
    }

    return (
        <header className="sticky top-0 z-30 flex h-16 w-full items-center gap-3 border-b border-ink-200 bg-paper/95 px-3 backdrop-blur sm:px-5">
            <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-700 hover:bg-ink-100 lg:hidden"
                aria-label="Open navigation"
            >
                <Menu className="h-5 w-5" />
            </button>

            <Link to={ROUTES.dashboard} className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-rail text-[11px] font-bold tracking-wider text-brand-300">
                    NL
                </span>
                <span className="hidden min-w-0 sm:block">
                    <span className="block text-sm font-bold leading-tight text-ink-900">NLAMS</span>
                    <span className="block truncate text-[11px] leading-tight text-ink-500">National Land Acquisition &amp; Management System</span>
                </span>
            </Link>

            <form onSubmit={onSearch} className="ml-6 hidden w-full max-w-sm md:block lg:ml-8" role="search">
                <label htmlFor="global-search" className="sr-only">Search projects</label>
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
                    <input
                        id="global-search"
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search projects by code or title…"
                        className="h-9 w-full rounded-md border border-ink-200 bg-ink-50 pl-9 pr-3 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-600 focus:bg-paper focus:outline-none"
                    />
                </div>
            </form>

            <div className="ml-auto flex shrink-0 items-center gap-1.5">
                <NotificationsMenu />

                {user && (
                    <div className="relative" ref={menuRef}>
                        <button
                            type="button"
                            onClick={() => setMenuOpen((o) => !o)}
                            className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 hover:bg-ink-100"
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                        >
                            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-paper">
                                {initials(user.fullName || '?')}
                            </span>
                            <span className="hidden text-left lg:block">
                                <span className="block max-w-[180px] truncate text-xs font-semibold text-ink-900">{user.fullName}</span>
                                <span className="block max-w-[180px] truncate text-[11px] text-ink-500">
                                    {role ? ROLE_LABELS[role] : ''}{isPia && user.organization?.name ? ` · ${user.organization.name}` : ''}
                                </span>
                            </span>
                            <ChevronDown className="hidden h-3.5 w-3.5 text-ink-400 lg:block" aria-hidden />
                        </button>

                        {menuOpen && (
                            <div role="menu" className="absolute right-0 mt-1 w-60 overflow-hidden rounded-lg border border-ink-200 bg-paper shadow-raised">
                                <div className="border-b border-ink-100 px-3 py-2.5 text-xs">
                                    <p className="font-semibold text-ink-900">{user.fullName}</p>
                                    <p className="truncate text-ink-500">{user.email}</p>
                                    <p className="mt-1 text-ink-600">{user.designation}</p>
                                </div>
                                <Link
                                    role="menuitem"
                                    to={ROUTES.settings}
                                    onClick={() => setMenuOpen(false)}
                                    className="flex items-center gap-2 px-3 py-2 text-xs text-ink-700 hover:bg-ink-50"
                                >
                                    <UserCircle2 className="h-4 w-4" /> My account
                                </Link>
                                <button
                                    role="menuitem"
                                    type="button"
                                    onClick={handleLogout}
                                    disabled={logout.isPending}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-rust-700 hover:bg-rust-50"
                                >
                                    <LogOut className="h-4 w-4" /> {logout.isPending ? 'Signing out…' : 'Sign out'}
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </header>
    )
}
