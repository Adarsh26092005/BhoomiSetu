import { lazy, Suspense, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Eye, EyeOff, ShieldCheck, type LucideIcon } from 'lucide-react'
import { ROUTES } from '@/constants/routes'
import { usePublicOverview } from '@/services/public-overview.service'
import { cn } from '@/lib/utils'
import { ContourLines, GrowingNature, HeroWaves } from '@/pages/landing/components/Scenery'
import { formatHectares } from '@/pages/landing/landing-format'
import '@/pages/landing/landing.css'

// Carries the state boundary data, so it loads after the form is already usable.
const IndiaSilhouette = lazy(() => import('./IndiaSilhouette'))

export type PortalKind = 'OFFICER' | 'AGENCY' | 'ADMIN' | 'CITIZEN'

/** What the showcase panel says for each portal. */
export const PORTAL_SHOWCASE: Record<
    PortalKind,
    { badge: string; title: string; description: string; points: string[]; panel: string; accent: string }
> = {
    OFFICER: {
        badge: 'Government Officer Portal',
        title: 'Statutory acquisition, end to end',
        description: 'For Central Ministries, State Revenue Authorities and District Land Acquisition Officers.',
        points: ['Scrutiny, approvals & gazette notification', 'Cadastral survey & title verification', 'Award declaration & DBT disbursement'],
        panel: 'from-[#052e1f] via-[#0b3d2c] to-[#11543b]',
        accent: 'text-emerald-300',
    },
    AGENCY: {
        badge: 'Implementing Agency Portal',
        title: 'Track your land, parcel by parcel',
        description: 'For NHAI, DFCCIL, Metro Rail Corporations, Port Trusts, concessionaires and infrastructure agencies.',
        points: ['Submit project proposals & documents', 'Follow alignment and parcel status', 'Possession & handover progress'],
        panel: 'from-[#0b2545] via-[#0f3b57] to-[#11543b]',
        accent: 'text-sky-300',
    },
    ADMIN: {
        badge: 'Platform Administration',
        title: 'Governance of the national platform',
        description: 'For Central, State and District platform administrators and system security controllers.',
        points: ['User & organisation governance', 'PIA application verification queue', 'National audit log trail'],
        panel: 'from-[#020617] via-[#0f172a] to-[#0b3d2c]',
        accent: 'text-amber-300',
    },
    CITIZEN: {
        badge: 'Citizen & Landowner Portal',
        title: 'Your land records, supervised by the revenue office',
        description:
            'For landowners and citizens. Identity and ownership are verified by the revenue office of your district; every transfer is approved by government officers.',
        points: [
            'Registration verified by your district revenue office',
            'Ownership linked only to official land records',
            'Sales registered and approved by officers, never by agreement alone',
        ],
        panel: 'from-[#3b1f05] via-[#5a3510] to-[#11543b]',
        accent: 'text-amber-200',
    },
}

export function AuthShell({
    portal,
    bandContext,
    bandAccess,
    children,
}: {
    portal: PortalKind
    bandContext: string
    bandAccess: string
    children: ReactNode
}) {
    const show = PORTAL_SHOWCASE[portal]
    const { data: overview } = usePublicOverview()

    return (
        <div className="landing-root auth-grow relative flex min-h-screen flex-col overflow-x-clip bg-gradient-to-b from-[#eef9f2] via-white to-[#f1faf4] text-ink-900">
            <GrowingNature />

            {/* Sovereign bar */}
            <div className="relative z-30 bg-gradient-to-r from-[#052e1f] via-[#0b3d2c] to-[#11543b] text-white">
                <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 text-xs sm:px-6 lg:px-8">
                    <div className="flex items-center gap-3">
                        <span className="font-semibold text-emerald-300">भारत सरकार</span>
                        <span className="text-white/40">|</span>
                        <span className="font-semibold">Government of India</span>
                        <span className="hidden text-white/70 md:inline">· {bandContext}</span>
                    </div>
                    <span className="flex items-center gap-1 text-[11px] text-emerald-200">
                        <ShieldCheck className="h-3.5 w-3.5" /> {bandAccess}
                    </span>
                </div>
            </div>

            {/* Header */}
            <header className="relative z-20 border-b border-emerald-900/10 bg-white/70 backdrop-blur-md">
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
                    <Link to={ROUTES.home} className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#11543b] to-[#052e1f] text-sm font-extrabold text-white shadow-md shadow-emerald-900/20">
                            GOI
                        </div>
                        <div>
                            <span className="text-lg font-extrabold tracking-tight text-[#0b3d2c]">NLAMS</span>
                            <p className="text-[11px] font-medium text-ink-500">National Land Acquisition &amp; Management System</p>
                        </div>
                    </Link>
                    <Link
                        to={ROUTES.home}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#11543b]/20 bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-[#0b3d2c] transition hover:-translate-x-0.5 hover:bg-white"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" /> Access portals
                    </Link>
                </div>
            </header>

            <main className="relative z-10 flex flex-1 items-center overflow-hidden py-6 lg:py-8">
                <ContourLines />
                <div className="pointer-events-none absolute -left-32 top-10 h-80 w-80 rounded-full bg-emerald-300/25 blur-3xl" aria-hidden />

                <div className="relative mx-auto grid w-full max-w-6xl grid-cols-1 items-stretch gap-6 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
                    {/* Showcase panel */}
                    <section
                        key={portal}
                        className={cn(
                            'auth-swap relative hidden overflow-hidden rounded-3xl bg-gradient-to-br p-8 pb-10 text-white shadow-2xl shadow-emerald-950/30 lg:col-span-6 lg:flex lg:flex-col lg:justify-between',
                            show.panel,
                        )}
                    >
                        <div className="relative z-10 space-y-3">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold backdrop-blur">
                                <span className={cn('h-1.5 w-1.5 rounded-full bg-current', show.accent)} />
                                {show.badge}
                            </span>
                            <h2 className="text-3xl font-extrabold leading-tight tracking-tight">{show.title}</h2>
                            <p className="max-w-md text-sm leading-relaxed text-white/70">{show.description}</p>
                        </div>

                        <div className="relative z-10 my-3 h-[240px] min-h-0 shrink-0 xl:h-[280px]">
                            <Suspense fallback={null}>
                                <IndiaSilhouette overview={overview} />
                            </Suspense>
                        </div>

                        <ul className="relative z-10 space-y-2">
                            {show.points.map((p) => (
                                <li key={p} className="flex items-center gap-2 text-sm text-white/85">
                                    <CheckCircle2 className={cn('h-4 w-4 shrink-0', show.accent)} /> {p}
                                </li>
                            ))}
                        </ul>

                        {overview && overview.national.projects > 0 && (
                            <div className="relative z-10 mt-5 flex flex-wrap items-center gap-2 text-[11px]">
                                <LiveChip>{overview.national.projects.toLocaleString('en-IN')} projects</LiveChip>
                                <LiveChip>{overview.national.parcels.toLocaleString('en-IN')} parcels</LiveChip>
                                <LiveChip>{formatHectares(overview.national.areaHectares)}</LiveChip>
                                {overview.includesDemoData && <span className="text-white/50">· includes demonstration data</span>}
                            </div>
                        )}
                        <HeroWaves tone="dark" />
                    </section>

                    {/* Form */}
                    <section className="hero-enter d2 relative lg:col-span-6">{children}</section>
                </div>
            </main>

            <footer className="relative z-10 pb-16 pt-2 text-center text-[11px] text-ink-500">
                © 2026 National Land Acquisition &amp; Management System (NLAMS)
            </footer>
        </div>
    )
}

function LiveChip({ children }: { children: ReactNode }) {
    return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 font-semibold text-white/90 ring-1 ring-white/15">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            {children}
        </span>
    )
}

/** The white sign-in card on the right of the shell. */
export function AuthCard({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <div
            className={cn(
                'flex h-full flex-col justify-center space-y-5 rounded-3xl border border-white/80 bg-white/90 p-6 shadow-2xl shadow-emerald-900/10 backdrop-blur-xl sm:p-10',
                className,
            )}
        >
            {children}
        </div>
    )
}

export function AuthLogo({ icon: Icon, children, className }: { icon?: LucideIcon; children?: ReactNode; className?: string }) {
    return (
        <div
            className={cn(
                'inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#11543b] to-[#052e1f] text-base font-black text-white shadow-lg shadow-emerald-900/25',
                className,
            )}
        >
            {Icon ? <Icon className="h-7 w-7" /> : children}
        </div>
    )
}

/** Labelled input with a leading icon; password fields get a show/hide toggle. */
export function AuthField({
    id,
    label,
    hint,
    icon: Icon,
    type = 'text',
    ...input
}: {
    id: string
    label: string
    hint?: string
    icon: LucideIcon
} & InputHTMLAttributes<HTMLInputElement>) {
    const [reveal, setReveal] = useState(false)
    const isPassword = type === 'password'
    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between">
                <label htmlFor={id} className="text-xs font-semibold text-ink-700">
                    {label}
                </label>
                {hint && <span className="text-[10px] text-ink-400">{hint}</span>}
            </div>
            <div className="relative">
                <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700/70" />
                <input
                    id={id}
                    type={isPassword && reveal ? 'text' : type}
                    className={cn(
                        'auth-input h-12 w-full rounded-xl border border-ink-200 bg-[#f6fbf8] pl-10 text-sm text-ink-900 placeholder:text-ink-400',
                        isPassword ? 'pr-11' : 'pr-3',
                    )}
                    {...input}
                />
                {isPassword && (
                    <button
                        type="button"
                        onClick={() => setReveal((r) => !r)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-400 transition hover:bg-emerald-50 hover:text-emerald-800"
                        aria-label={reveal ? 'Hide password' : 'Show password'}
                        aria-pressed={reveal}
                    >
                        {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                )}
            </div>
        </div>
    )
}
