import type { ReactNode } from 'react'
import { CountUp } from '@/pages/landing/components/CountUp'
import '@/pages/landing/landing.css'

/** Forest-green banner in the landing page's style, with slowly breathing contour lines. */
export function GeoHero({ eyebrow, title, subtitle, children, aside }: { eyebrow: ReactNode; title: ReactNode; subtitle?: ReactNode; children?: ReactNode; aside?: ReactNode }) {
    return (
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#052e1f] via-[#0b3d2c] to-[#11543b] px-5 py-6 text-white shadow-lg shadow-emerald-950/20 sm:px-8 sm:py-8">
            <svg className="contour-lines pointer-events-none absolute -right-24 -top-24 h-[420px] w-[620px] opacity-60" viewBox="0 0 620 420" aria-hidden>
                {Array.from({ length: 9 }, (_, i) => (
                    <ellipse key={i} cx="380" cy="190" rx={60 + i * 34} ry={36 + i * 22} fill="none" stroke="#4ade80" strokeOpacity={0.16 - i * 0.012} strokeWidth="1.2" />
                ))}
            </svg>
            <div className="relative grid items-center gap-6 lg:grid-cols-[1fr_auto]">
                <div className="min-w-0">
                    <p className="hero-enter d1 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-300">{eyebrow}</p>
                    <h1 className="hero-enter d2 mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
                    {subtitle && <div className="hero-enter d3 mt-2 max-w-2xl text-sm text-emerald-100/85">{subtitle}</div>}
                    {children && <div className="hero-enter d4 mt-5">{children}</div>}
                </div>
                {aside && <div className="hero-enter d3">{aside}</div>}
            </div>
        </section>
    )
}

/** A row of animated figures for the hero. */
export function HeroStats({ items }: { items: { label: string; value: number }[] }) {
    return (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
            {items.map((it) => (
                <div key={it.label} className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 backdrop-blur-sm">
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-emerald-200/80">{it.label}</dt>
                    <dd className="mt-0.5 text-lg font-bold tabular-nums text-white sm:text-xl"><CountUp value={it.value} /></dd>
                </div>
            ))}
        </dl>
    )
}
