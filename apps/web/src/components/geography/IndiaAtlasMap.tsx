import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { INDIA_MAP_VIEWBOX, INDIA_STATE_SHAPES } from '@/data/indiaStatesGeo'
import { ROUTES } from '@/constants/routes'
import type { StateSummaryRow } from '@/services/geography.service'
import { cn } from '@/lib/utils'
import '@/pages/landing/landing.css'
import { ATLAS_METRICS, ISO_BY_LGD, LGD_BY_ISO, atlasColor, type AtlasMetric } from './atlas'

/** India by State/UT, coloured by an LGD count; click a State/UT to open it. */
const SMALL_UT = new Set(['IN-CH', 'IN-DL', 'IN-PY', 'IN-LD', 'IN-DH', 'IN-GA', 'IN-SK', 'IN-TR'])

export function IndiaAtlasMap({ rows, metric }: { rows: StateSummaryRow[]; metric: AtlasMetric }) {
    const navigate = useNavigate()
    const stage = React.useRef<HTMLDivElement>(null)
    const [hover, setHover] = React.useState<string | null>(null)
    const [cursor, setCursor] = React.useState<{ x: number; y: number; w: number } | null>(null)
    const [tilt, setTilt] = React.useState({ x: 10, y: -4 })

    const byIso = React.useMemo(() => {
        const m = new Map<string, StateSummaryRow>()
        for (const r of rows) {
            const iso = ISO_BY_LGD.get(r.lgdCode)
            if (iso) m.set(iso, r)
        }
        return m
    }, [rows])
    const max = React.useMemo(() => Math.max(1, ...rows.map((r) => r[metric])), [rows, metric])
    const active = hover ? byIso.get(hover) : undefined
    const label = ATLAS_METRICS.find((m) => m.key === metric)!.label

    const open = (iso: string) => {
        const lgd = LGD_BY_ISO.get(iso)
        if (lgd) navigate(ROUTES.geographyState(lgd))
    }

    return (
        <div
            ref={stage}
            className="map-stage relative select-none"
            onPointerMove={(e) => {
                const r = stage.current?.getBoundingClientRect()
                if (!r) return
                const px = (e.clientX - r.left) / r.width
                const py = (e.clientY - r.top) / r.height
                setCursor({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width })
                setTilt({ x: 10 - (py - 0.5) * 6, y: -4 + (px - 0.5) * 8 })
            }}
            onPointerLeave={() => { setHover(null); setCursor(null); setTilt({ x: 10, y: -4 }) }}
        >
            <div className="map-model" style={{ '--tilt-x': `${tilt.x}deg`, '--tilt-y': `${tilt.y}deg` } as React.CSSProperties}>
                <svg viewBox={`0 0 ${INDIA_MAP_VIEWBOX.width} ${INDIA_MAP_VIEWBOX.height}`} className="h-auto w-full" role="img" aria-label={`Map of India: ${label} per State/UT`}>
                    <defs>
                        <filter id="atlas-shadow" x="-10%" y="-10%" width="120%" height="120%">
                            <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#052e1f" floodOpacity="0.25" />
                        </filter>
                    </defs>
                    <g filter="url(#atlas-shadow)">
                        {INDIA_STATE_SHAPES.map((s, i) => {
                            const row = byIso.get(s.code)
                            const v = row?.[metric] ?? 0
                            return (
                                <path
                                    key={s.code}
                                    d={s.d}
                                    fill={row ? atlasColor(v / max) : '#e5efe9'}
                                    stroke="#f8fffb"
                                    strokeWidth={1.2}
                                    className={cn('state-shape state-rise', hover === s.code && 'is-active')}
                                    style={{ animationDelay: `${i * 22}ms` }}
                                    tabIndex={0}
                                    role="link"
                                    aria-label={`${row?.name ?? s.code}: ${v.toLocaleString('en-IN')} ${label.toLowerCase()}`}
                                    onPointerEnter={() => setHover(s.code)}
                                    onFocus={() => setHover(s.code)}
                                    onBlur={() => setHover(null)}
                                    onClick={() => open(s.code)}
                                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(s.code) } }}
                                />
                            )
                        })}
                    </g>
                    {INDIA_STATE_SHAPES.filter((s) => SMALL_UT.has(s.code)).map((s) => (
                        <circle key={`hit-${s.code}`} cx={s.label[0]} cy={s.label[1]} r={12} fill="transparent" className="cursor-pointer"
                            onPointerEnter={() => setHover(s.code)} onClick={() => open(s.code)} />
                    ))}
                </svg>
            </div>

            {active && cursor && (
                <div
                    className="tooltip-pop pointer-events-none absolute z-10 w-60 rounded-xl border border-emerald-900/10 bg-white/95 p-3 text-xs shadow-xl backdrop-blur"
                    style={{ left: Math.min(cursor.x + 16, cursor.w - 250), top: Math.max(cursor.y - 20, 0) }}
                >
                    <p className="text-sm font-semibold text-emerald-950">{active.name}</p>
                    <p className="text-[11px] uppercase tracking-wide text-emerald-700">{active.type === 'UT' ? 'Union Territory' : 'State'} · LGD {active.lgdCode}</p>
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-ink-700">
                        {ATLAS_METRICS.map((m) => (
                            <React.Fragment key={m.key}>
                                <dt className={cn(m.key === metric && 'font-semibold text-emerald-900')}>{m.label}</dt>
                                <dd className={cn('text-right tabular-nums', m.key === metric && 'font-semibold text-emerald-900')}>{active[m.key].toLocaleString('en-IN')}</dd>
                            </React.Fragment>
                        ))}
                    </dl>
                    <p className="mt-2 text-[11px] text-emerald-700">Click to open</p>
                </div>
            )}
        </div>
    )
}

export function AtlasLegend({ max, label }: { max: number; label: string }) {
    return (
        <div className="flex items-center gap-2 text-[11px] text-ink-600">
            <span>0</span>
            <span className="h-2 w-40 rounded-full" style={{ background: `linear-gradient(90deg, ${[0, 0.1, 0.3, 0.6, 1].map((t) => atlasColor(t)).join(',')})` }} />
            <span>{max.toLocaleString('en-IN')} {label.toLowerCase()}</span>
        </div>
    )
}
