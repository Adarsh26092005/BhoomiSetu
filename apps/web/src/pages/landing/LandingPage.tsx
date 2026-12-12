import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    ArrowRight,
    BadgeCheck,
    Building2,
    CheckCircle2,
    Globe,
    Layers,
    Lock,
    Sprout,
    MapPin,
    Shield,
    ShieldCheck,
    Sparkles,
    Users,
} from 'lucide-react'
import { useAuthStore } from '@/store/auth.store'
import { ROUTES } from '@/constants/routes'
import { Button } from '@/components/ui/button'
import { INDIA_ADMINISTRATIVE_DATA, getStateOrUTByName } from '@/data/indiaAdministrativeData'
import { usePublicOverview, type StageBucket } from '@/services/public-overview.service'
import { cn } from '@/lib/utils'
import { CountUp } from './components/CountUp'
import { Reveal } from './components/Reveal'
import { ContourLines, FooterHills, GrowingNature, HeroWaves } from './components/Scenery'
import { MAP_METRICS, type MapMetric } from './components/map-metrics'
import { formatCrore, formatHectares } from './landing-format'
import './landing.css'

// The map ships its boundary data (~200 KB) in its own chunk so the rest of the page paints first.
const IndiaStateMap = lazy(() => import('./components/IndiaStateMap'))

const PIPELINE: { key: StageBucket; label: string; detail: string }[] = [
    { key: 'proposal', label: 'Proposal & Scrutiny', detail: 'Submission, preliminary scrutiny, document verification' },
    { key: 'approval', label: 'Statutory Approvals', detail: 'District, State and Central approval tiers' },
    { key: 'acquisition', label: 'Notification to Award', detail: 'Gazette notification, award, compensation assessment & DBT' },
    { key: 'possession', label: 'Possession & R&R', detail: 'Handover of land, rehabilitation & resettlement' },
    { key: 'completed', label: 'Completed', detail: 'Acquisition closed with full audit trail' },
]

/** Writes the page's scroll position (0..1) into --scroll-progress for the scenery. */
function useScrollProgress(target: React.RefObject<HTMLElement | null>) {
    useEffect(() => {
        const el = target.current
        if (!el) return
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            el.style.setProperty('--scroll-progress', '1')
            return
        }
        let raf = 0
        const update = () => {
            raf = 0
            const max = document.documentElement.scrollHeight - window.innerHeight
            const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1
            el.style.setProperty('--scroll-progress', p.toFixed(3))
        }
        const onScroll = () => {
            if (!raf) raf = requestAnimationFrame(update)
        }
        update()
        window.addEventListener('scroll', onScroll, { passive: true })
        window.addEventListener('resize', onScroll)
        return () => {
            window.removeEventListener('scroll', onScroll)
            window.removeEventListener('resize', onScroll)
            cancelAnimationFrame(raf)
        }
    }, [target])
}

export function LandingPage() {
    const navigate = useNavigate()
    const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
    const rootRef = useRef<HTMLDivElement>(null)
    const [metric, setMetric] = useState<MapMetric>('projects')
    const { data: overview, isLoading, isError } = usePublicOverview()
    useScrollProgress(rootRef)

    const national = overview?.national
    const totalStatesUts = INDIA_ADMINISTRATIVE_DATA.length
    const totalDistricts = INDIA_ADMINISTRATIVE_DATA.reduce((n, s) => n + s.districts.length, 0)

    return (
        <div ref={rootRef} className="landing-root relative min-h-screen overflow-x-clip bg-gradient-to-b from-[#eef9f2] via-white to-[#f1faf4] text-ink-900">
            <GrowingNature />

            {/* Sovereign bar */}
            <div className="relative z-30 bg-gradient-to-r from-[#052e1f] via-[#0b3d2c] to-[#11543b] text-white">
                <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:px-6 lg:px-8">
                    <div className="flex items-center gap-3 text-xs">
                        <span className="font-semibold text-emerald-300">भारत सरकार</span>
                        <span className="text-white/40">|</span>
                        <span className="font-semibold">Government of India</span>
                        <span className="hidden text-white/70 md:inline">
                            · Ministry of Rural Development &amp; Department of Land Resources
                        </span>
                    </div>
                    <span className="hidden items-center gap-1 text-[11px] text-emerald-200 sm:flex">
                        <ShieldCheck className="h-3.5 w-3.5" /> Secure national portal
                    </span>
                </div>
            </div>

            {/* Portal header */}
            <header className="sticky top-0 z-30 border-b border-emerald-900/10 bg-white/80 backdrop-blur-md">
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#11543b] to-[#052e1f] text-sm font-extrabold text-white shadow-md shadow-emerald-900/20">
                            GOI
                        </div>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <span className="text-lg font-extrabold tracking-tight text-[#0b3d2c]">NLAMS</span>
                                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                    NATIONAL PORTAL
                                </span>
                            </div>
                            <p className="text-[11px] font-medium text-ink-500">National Land Acquisition &amp; Management System</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {isAuthenticated ? (
                            <Button variant="primary" size="sm" onClick={() => navigate(ROUTES.dashboard)} className="flex items-center gap-2 rounded-full bg-[#11543b] hover:bg-[#0b3d2c]">
                                Go to Dashboard <ArrowRight className="h-4 w-4" />
                            </Button>
                        ) : (
                            <>
                                <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.loginAgency)} className="hidden rounded-full border-[#11543b]/30 text-xs text-[#0b3d2c] sm:flex">
                                    Agency Login
                                </Button>
                                <Button variant="primary" size="sm" onClick={() => navigate(ROUTES.loginOfficer)} className="flex items-center gap-1.5 rounded-full bg-[#1f8a5b] text-xs hover:bg-[#166b4a]">
                                    Officer Sign In <ArrowRight className="h-3.5 w-3.5" />
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            </header>

            <main className="relative z-10">
                {/* ============ HERO ============ */}
                <section className="relative overflow-hidden pb-28 pt-10 lg:pb-36 lg:pt-14">
                    <ContourLines />
                    <div className="pointer-events-none absolute -left-32 top-20 h-80 w-80 rounded-full bg-emerald-300/25 blur-3xl" aria-hidden />
                    <div className="pointer-events-none absolute right-10 top-40 h-96 w-96 rounded-full bg-teal-200/30 blur-3xl" aria-hidden />

                    <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
                        {/* Left: landing information */}
                        <div className="space-y-6 lg:col-span-6">
                            <div className="hero-enter d1 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white/80 px-3 py-1 text-xs font-semibold text-emerald-900 shadow-sm backdrop-blur">
                                <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
                                RFCTLARR Act, 2013 &amp; Direct Benefit Transfer compliant
                            </div>
                            <h1 className="hero-enter d2 text-4xl font-extrabold leading-[1.1] tracking-tight text-[#0b3d2c] sm:text-5xl lg:text-[2.75rem] xl:text-[3.1rem]">
                                Unified National Land Acquisition{' '}
                                <span className="bg-gradient-to-r from-[#1f8a5b] to-[#0d9488] bg-clip-text text-transparent">&amp; GIS Cadastral</span>{' '}
                                Management
                            </h1>
                            <p className="hero-enter d3 max-w-xl text-base leading-relaxed text-ink-600 sm:text-lg">
                                One sovereign platform for project proposals, cadastral parcel identification, multi-tier statutory approvals,
                                transparent compensation disbursement and AI-assisted delay prediction, across every state and union territory.
                            </p>
                            <div className="hero-enter d4 flex flex-wrap gap-3">
                                <a
                                    href="#access"
                                    className="inline-flex items-center gap-2 rounded-full bg-[#11543b] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/20 transition hover:-translate-y-0.5 hover:bg-[#0b3d2c]"
                                >
                                    Access NLAMS <ArrowRight className="h-4 w-4" />
                                </a>
                                <a
                                    href="#coverage"
                                    className="inline-flex items-center gap-2 rounded-full border border-[#11543b]/25 bg-white/70 px-5 py-2.5 text-sm font-semibold text-[#0b3d2c] backdrop-blur transition hover:-translate-y-0.5 hover:bg-white"
                                >
                                    <MapPin className="h-4 w-4" /> National coverage
                                </a>
                            </div>

                            {/* Live national figures */}
                            <div className="hero-enter d5">
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                    <Kpi label="Projects tracked" loading={isLoading}>
                                        {national && <CountUp value={national.projects} />}
                                    </Kpi>
                                    <Kpi label="Parcels mapped" loading={isLoading}>
                                        {national && <CountUp value={national.parcels} />}
                                    </Kpi>
                                    <Kpi label="Land under process" loading={isLoading}>
                                        {national && <CountUp value={national.areaHectares} format={formatHectares} />}
                                    </Kpi>
                                    <Kpi label="Compensation via DBT" loading={isLoading}>
                                        {national && <CountUp value={national.compensationDisbursedInr} format={formatCrore} />}
                                    </Kpi>
                                </div>
                                <DataNote demo={overview?.includesDemoData} error={isError} generatedAt={overview?.generatedAt} />
                            </div>
                        </div>

                        {/* Right: interactive India map */}
                        <div className="relative lg:col-span-6">
                            <div className="relative mx-auto h-[460px] max-w-[620px] sm:h-[560px] lg:h-[620px] lg:pr-16">
                                <Suspense fallback={<MapSkeleton />}>
                                    <IndiaStateMap overview={overview} metric={metric} loading={isLoading} />
                                </Suspense>
                            </div>
                            {/* Metric chips: right rail on desktop, row on mobile */}
                            <div
                                className="mt-4 flex flex-wrap justify-center gap-2 lg:absolute lg:right-0 lg:top-10 lg:mt-0 lg:flex-col"
                                role="radiogroup"
                                aria-label="Map shows"
                            >
                                {MAP_METRICS.map(({ key, label, icon: Icon }) => (
                                    <button
                                        key={key}
                                        type="button"
                                        role="radio"
                                        aria-checked={metric === key}
                                        onClick={() => setMetric(key)}
                                        className={cn(
                                            'chip-float flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-md backdrop-blur transition',
                                            metric === key
                                                ? 'border-emerald-400 bg-[#0b3d2c] text-white shadow-emerald-900/30'
                                                : 'border-white/70 bg-white/75 text-[#0b3d2c] hover:border-emerald-300 hover:bg-white',
                                        )}
                                    >
                                        <Icon className={cn('h-4 w-4', metric === key ? 'text-emerald-300' : 'text-emerald-700')} />
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                    <HeroWaves />
                </section>

                {/* ============ ACCESS PORTALS ============ */}
                <section id="access" className="relative scroll-mt-20 py-16">
                    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                        <Reveal from="left">
                            <SectionHeading eyebrow="Access NLAMS" title="Select your access portal">
                                Dedicated entry points for government officials, project implementing agencies, platform administrators, and citizens and landowners.
                            </SectionHeading>
                        </Reveal>
                        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
                            <Reveal from="left" delay={0}>
                                <PortalCard
                                    tone="forest"
                                    icon={Shield}
                                    badge="Government"
                                    title="Government Officer Login"
                                    description="For Central Ministries, State Revenue Authorities and District Land Acquisition Officers (LAO / SLAO)."
                                    points={['Statutory scrutiny & approvals', 'Cadastral survey & title verification', 'Award declaration & DBT disbursement']}
                                    cta="Sign in as Government Officer"
                                    onCta={() => navigate(ROUTES.loginOfficer)}
                                    footer={
                                        <button type="button" onClick={() => navigate(ROUTES.registerOfficer)} className="text-[11px] font-semibold text-emerald-800 hover:underline">
                                            Request officer access →
                                        </button>
                                    }
                                />
                            </Reveal>
                            <Reveal from="bottom" delay={120}>
                                <PortalCard
                                    tone="blue"
                                    icon={Building2}
                                    badge="Implementing Agency"
                                    title="Agency / PIA Login"
                                    description="For NHAI, DFCCIL, Metro Rail Corporations, Port Trusts, concessionaires and infrastructure agencies."
                                    points={['Project proposal submission', 'Cadastral alignment tracking', 'Possession & handover status']}
                                    cta="Sign in as Implementing Agency"
                                    onCta={() => navigate(ROUTES.loginAgency)}
                                    footer={
                                        <button type="button" onClick={() => navigate(ROUTES.registerAgency)} className="text-[11px] font-semibold text-blue-700 hover:underline">
                                            Register implementing agency →
                                        </button>
                                    }
                                />
                            </Reveal>
                            <Reveal from="right" delay={240}>
                                <PortalCard
                                    tone="ink"
                                    icon={Lock}
                                    badge="Administrative"
                                    title="Super Admin Login"
                                    description="For Central, State and District platform administrators and system security controllers."
                                    points={['User & organisation governance', 'PIA application verification queue', 'National audit log trail']}
                                    cta="Sign in as Super Admin"
                                    onCta={() => navigate(ROUTES.loginAdmin)}
                                    footer={<span className="text-[10px] italic text-ink-500">Pre-provisioned credentials only</span>}
                                />
                            </Reveal>
                            <Reveal from="right" delay={360}>
                                <PortalCard
                                    tone="earth"
                                    icon={Sprout}
                                    badge="Citizen"
                                    title="Citizen / Landowner Login"
                                    description="For landowners and citizens: identity verified by your district revenue office, land linked only from official records."
                                    points={['Verified citizen identity', 'Land records from the official register', 'Officer-supervised sale & transfer']}
                                    cta="Sign in as Citizen"
                                    onCta={() => navigate(ROUTES.loginCitizen)}
                                    footer={
                                        <button type="button" onClick={() => navigate(ROUTES.registerCitizen)} className="text-[11px] font-semibold text-amber-800 hover:underline">
                                            Register as a citizen →
                                        </button>
                                    }
                                />
                            </Reveal>
                        </div>
                    </div>
                </section>

                {/* ============ PIPELINE ============ */}
                <section className="relative py-16">
                    <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
                        <Reveal from="left" className="lg:col-span-5">
                            <SectionHeading eyebrow="Acquisition lifecycle" title="Where every project stands, right now">
                                Each project moves through the 17-stage statutory lifecycle under the RFCTLARR Act, 2013. These are the live counts of
                                projects at each phase across the country, straight from the system of record.
                            </SectionHeading>
                            <div className="mt-6 flex flex-wrap gap-2 text-[11px] font-semibold text-emerald-900">
                                {['Section 4 SIA', 'Section 11 notification', 'Section 19 declaration', 'Award & DBT', 'Possession'].map((t) => (
                                    <span key={t} className="rounded-full border border-emerald-200 bg-white/80 px-3 py-1">
                                        {t}
                                    </span>
                                ))}
                            </div>
                        </Reveal>
                        <Reveal from="right" className="lg:col-span-7">
                            <div className="rounded-2xl border border-emerald-900/10 bg-white/85 p-6 shadow-xl shadow-emerald-900/5 backdrop-blur">
                                <ol className="space-y-4">
                                    {PIPELINE.map((s, i) => {
                                        const value = national?.stages[s.key] ?? 0
                                        const maxStage = Math.max(1, ...PIPELINE.map((p) => national?.stages[p.key] ?? 0))
                                        return (
                                            <li key={s.key} className="grid grid-cols-[2rem_1fr_auto] items-center gap-3">
                                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                                                    {i + 1}
                                                </span>
                                                <div className="min-w-0">
                                                    <div className="flex items-baseline justify-between gap-2">
                                                        <p className="truncate text-sm font-bold text-[#0b3d2c]">{s.label}</p>
                                                    </div>
                                                    <p className="truncate text-[11px] text-ink-500">{s.detail}</p>
                                                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-emerald-50">
                                                        <div
                                                            className="bar-grow h-full rounded-full bg-gradient-to-r from-[#34d399] to-[#11543b]"
                                                            style={{ width: `${(value / maxStage) * 100}%`, '--reveal-delay': `${200 + i * 120}ms` } as CSSProperties}
                                                        />
                                                    </div>
                                                </div>
                                                <span className="tabular min-w-10 text-right text-xl font-extrabold text-[#0b3d2c]">
                                                    {national ? <CountUp value={value} /> : '–'}
                                                </span>
                                            </li>
                                        )
                                    })}
                                </ol>
                            </div>
                        </Reveal>
                    </div>
                </section>

                {/* ============ COVERAGE ============ */}
                <section id="coverage" className="relative scroll-mt-20 py-16">
                    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
                        <Reveal from="left" className="lg:col-span-7">
                            <div className="rounded-2xl border border-emerald-900/10 bg-white/85 p-6 shadow-xl shadow-emerald-900/5 backdrop-blur">
                                <div className="mb-4 flex items-center justify-between">
                                    <h3 className="text-sm font-bold uppercase tracking-widest text-emerald-800">Active states &amp; UTs</h3>
                                    <span className="text-[11px] text-ink-500">by land under process</span>
                                </div>
                                {overview && overview.states.length > 0 ? (
                                    <ul className="space-y-3">
                                        {overview.states.map((s, i) => {
                                            const maxArea = Math.max(...overview.states.map((x) => x.areaHectares), 1)
                                            const name = getStateOrUTByName(s.state)?.name ?? s.state
                                            return (
                                                <li key={s.state}>
                                                    <div className="flex items-baseline justify-between gap-3 text-sm">
                                                        <span className="font-semibold text-[#0b3d2c]">{name}</span>
                                                        <span className="tabular text-xs text-ink-600">
                                                            {s.projects} projects · {s.parcels} parcels · <strong className="text-ink-900">{formatHectares(s.areaHectares)}</strong>
                                                        </span>
                                                    </div>
                                                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-emerald-50">
                                                        <div
                                                            className="bar-grow h-full rounded-full bg-gradient-to-r from-[#4ade80] to-[#0b3d2c]"
                                                            style={{ width: `${(s.areaHectares / maxArea) * 100}%`, '--reveal-delay': `${150 + i * 100}ms` } as CSSProperties}
                                                        />
                                                    </div>
                                                </li>
                                            )
                                        })}
                                    </ul>
                                ) : (
                                    <p className="text-sm text-ink-500">{isLoading ? 'Loading live coverage…' : isError ? 'Live coverage is unavailable right now.' : 'No projects have been submitted yet.'}</p>
                                )}
                            </div>
                        </Reveal>
                        <Reveal from="right" className="lg:col-span-5">
                            <SectionHeading eyebrow="National coverage" title="Built for all of India">
                                Every state and union territory, down to the district, is configured from day one, so a project can be onboarded wherever land is
                                needed.
                            </SectionHeading>
                            <div className="mt-6 grid grid-cols-3 gap-3">
                                <BigFigure value={totalStatesUts} label="States & UTs configured" />
                                <BigFigure value={totalDistricts} label="Districts configured" />
                                <BigFigure value={national?.states ?? 0} label="With live projects" />
                            </div>
                        </Reveal>
                    </div>
                </section>

                {/* ============ PILLARS ============ */}
                <section className="relative pb-24 pt-8">
                    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                            {[
                                { icon: Layers, title: '17-Stage Lifecycle', text: 'From proposal scrutiny to gazette notification, award declaration and possession handover.' },
                                { icon: MapPin, title: 'GIS Cadastral Mapping', text: 'Spatial parcel boundaries with survey numbers, status colours and dispute markers.' },
                                { icon: Users, title: 'Role-based Access & Audit', text: 'Strict jurisdictional separation across Central, State, District and Implementing Authorities.' },
                                { icon: Sparkles, title: 'AI Delay Prediction', text: 'Risk scoring with explainable factors and intelligent workflow assistance.' },
                            ].map((p, i) => (
                                <Reveal key={p.title} from={i % 2 === 0 ? 'left' : 'right'} delay={i * 90}>
                                    <div className="group h-full rounded-2xl border border-emerald-900/10 bg-white/85 p-5 shadow-sm backdrop-blur transition hover:-translate-y-1 hover:shadow-xl hover:shadow-emerald-900/10">
                                        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-50 to-emerald-100 text-emerald-700 ring-1 ring-emerald-200 transition group-hover:scale-110">
                                            <p.icon className="h-5 w-5" />
                                        </div>
                                        <h3 className="text-sm font-bold text-[#0b3d2c]">{p.title}</h3>
                                        <p className="mt-1 text-xs leading-relaxed text-ink-500">{p.text}</p>
                                    </div>
                                </Reveal>
                            ))}
                        </div>
                    </div>
                </section>
            </main>

            {/* ============ FOOTER ============ */}
            <footer className="relative z-10">
                <FooterHills />
                <div className="bg-[#0b3d2c] pb-24 pt-6 text-xs text-emerald-100/80">
                    <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 sm:px-6 lg:flex-row lg:items-start lg:justify-between lg:px-8">
                        <div className="space-y-1">
                            <p className="font-semibold text-white">© 2026 National Land Acquisition &amp; Management System (NLAMS)</p>
                            <p>
                                State boundaries:{' '}
                                <a className="underline hover:text-white" href="https://github.com/datameet/maps" target="_blank" rel="noreferrer">
                                    DataMeet India community
                                </a>{' '}
                                (
                                <a className="underline hover:text-white" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
                                    CC BY 4.0
                                </a>
                                ), simplified for display. Indicative only, not survey-grade.
                            </p>
                        </div>
                        <p className="flex items-center gap-1.5">
                            <Globe className="h-3.5 w-3.5" /> Designed for national infrastructure &amp; sovereign development
                        </p>
                    </div>
                </div>
            </footer>
        </div>
    )
}

function Kpi({ label, loading, children }: { label: string; loading?: boolean; children?: ReactNode }) {
    return (
        <div className="rounded-xl border border-white/80 bg-white/75 px-3 py-2.5 shadow-sm backdrop-blur">
            <div className="text-lg font-extrabold text-[#0b3d2c] sm:text-xl">
                {loading ? <span className="inline-block h-6 w-14 animate-pulse rounded bg-emerald-100" /> : (children ?? '–')}
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-500">{label}</div>
        </div>
    )
}

function DataNote({ demo, error, generatedAt }: { demo?: boolean; error?: boolean; generatedAt?: string }) {
    if (error) return <p className="mt-2 text-[11px] text-ink-500">Live figures are unavailable right now.</p>
    if (!generatedAt) return null
    return (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-500">
            <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Live from the NLAMS system of record
            </span>
            {demo && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-200">
                    Includes demonstration data
                </span>
            )}
        </p>
    )
}

function SectionHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
    return (
        <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-700">{eyebrow}</p>
            <h2 className="text-2xl font-extrabold tracking-tight text-[#0b3d2c] sm:text-3xl">{title}</h2>
            <p className="max-w-2xl text-sm leading-relaxed text-ink-600">{children}</p>
        </div>
    )
}

function BigFigure({ value, label }: { value: number; label: string }) {
    return (
        <div className="rounded-2xl border border-emerald-900/10 bg-white/85 p-4 text-center shadow-sm backdrop-blur">
            <div className="text-2xl font-extrabold text-[#0b3d2c] sm:text-3xl">
                <CountUp value={value} />
            </div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-ink-500">{label}</div>
        </div>
    )
}

const TONES = {
    forest: { ring: 'border-emerald-200', glow: 'from-emerald-50/80', icon: 'bg-[#11543b]', badge: 'bg-emerald-50 text-emerald-800 ring-emerald-200', btn: 'bg-[#11543b] hover:bg-[#0b3d2c]', dot: 'text-emerald-600' },
    blue: { ring: 'border-blue-200', glow: 'from-blue-50/80', icon: 'bg-blue-700', badge: 'bg-blue-50 text-blue-800 ring-blue-200', btn: 'bg-blue-700 hover:bg-blue-800', dot: 'text-blue-600' },
    ink: { ring: 'border-ink-300', glow: 'from-ink-100/80', icon: 'bg-ink-900', badge: 'bg-ink-100 text-ink-800 ring-ink-300', btn: 'bg-ink-900 hover:bg-black', dot: 'text-ink-700' },
    earth: { ring: 'border-amber-200', glow: 'from-amber-50/80', icon: 'bg-[#5a3510]', badge: 'bg-amber-50 text-amber-900 ring-amber-200', btn: 'bg-[#5a3510] hover:bg-[#3b1f05]', dot: 'text-amber-700' },
} as const

function PortalCard({
    tone,
    icon: Icon,
    badge,
    title,
    description,
    points,
    cta,
    onCta,
    footer,
}: {
    tone: keyof typeof TONES
    icon: typeof Shield
    badge: string
    title: string
    description: string
    points: string[]
    cta: string
    onCta: () => void
    footer: ReactNode
}) {
    const t = TONES[tone]
    return (
        <div className={cn('group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border bg-white/90 p-6 shadow-lg shadow-emerald-900/5 backdrop-blur transition duration-300 hover:-translate-y-1.5 hover:shadow-2xl', t.ring)}>
            <div className={cn('pointer-events-none absolute inset-0 bg-gradient-to-br to-transparent opacity-70', t.glow)} aria-hidden />
            <div className="relative space-y-4">
                <div className="flex items-center justify-between">
                    <div className={cn('flex h-12 w-12 items-center justify-center rounded-xl text-white shadow-md transition group-hover:rotate-[-6deg] group-hover:scale-110', t.icon)}>
                        <Icon className="h-6 w-6" />
                    </div>
                    <span className={cn('rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ring-1', t.badge)}>{badge}</span>
                </div>
                <div>
                    <h3 className="text-lg font-bold text-ink-900">{title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-ink-600">{description}</p>
                </div>
                <ul className="space-y-1.5 text-xs text-ink-700">
                    {points.map((p) => (
                        <li key={p} className="flex items-center gap-2">
                            <CheckCircle2 className={cn('h-4 w-4', t.dot)} /> {p}
                        </li>
                    ))}
                </ul>
            </div>
            <div className="relative mt-6 space-y-2">
                <Button variant="primary" size="md" onClick={onCta} className={cn('flex w-full items-center justify-center gap-2 rounded-xl text-xs font-semibold text-white', t.btn)}>
                    {cta} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </Button>
                <div className="text-center">{footer}</div>
            </div>
        </div>
    )
}

function MapSkeleton() {
    return (
        <div className="flex h-full w-full items-center justify-center">
            <div className="h-3/4 w-3/4 animate-pulse rounded-[40%] bg-emerald-100/60" />
        </div>
    )
}
