import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Activity, Building2, Landmark, MapPinned, Ruler, IndianRupee, type Layers } from 'lucide-react'
import { INDIA_MAP_VIEWBOX, INDIA_STATE_SHAPES } from '@/data/indiaStatesGeo'
import { INDIA_ADMINISTRATIVE_DATA, getStateOrUTByName } from '@/data/indiaAdministrativeData'
import type { PublicOverview, PublicStateStats, StageBucket } from '@/services/public-overview.service'
import { cn } from '@/lib/utils'
import { formatCrore, formatHectares } from '../landing-format'
import { MAP_METRICS, type MapMetric } from './map-metrics'

const STAGE_LABELS: { key: StageBucket; label: string; color: string }[] = [
    { key: 'proposal', label: 'Proposal & scrutiny', color: '#93c5fd' },
    { key: 'approval', label: 'Approvals', color: '#c4b5fd' },
    { key: 'acquisition', label: 'Notification → award', color: '#fcd34d' },
    { key: 'possession', label: 'Possession & R&R', color: '#6ee7b7' },
    { key: 'completed', label: 'Completed', color: '#10b981' },
    { key: 'onHold', label: 'On hold', color: '#fca5a5' },
]

/** Union territories too small to hover reliably at this scale get a round hit target. */
const SMALL_UT = new Set(['IN-CH', 'IN-DL', 'IN-PY', 'IN-LD', 'IN-DH', 'IN-GA', 'IN-SK', 'IN-TR'])

const EMPTY_FILL = '#e3f4e9'
const EMPTY_STROKE = '#9bcfb1'

/** Interpolates the data colour ramp: light leaf → deep forest. */
function rampColor(t: number) {
    const a = [134, 239, 172] // #86efac
    const b = [11, 61, 44] // #0b3d2c
    const c = a.map((v, i) => Math.round(v + (b[i] - v) * Math.min(1, Math.max(0, t))))
    return `rgb(${c[0]} ${c[1]} ${c[2]})`
}

function formatMetric(metric: MapMetric, v: number) {
    if (metric === 'areaHectares') return formatHectares(v)
    if (metric === 'compensationDisbursedInr') return formatCrore(v)
    return v.toLocaleString('en-IN')
}

interface Props {
    overview?: PublicOverview
    metric: MapMetric
    loading?: boolean
}

export default function IndiaStateMap({ overview, metric, loading }: Props) {
    const stageRef = useRef<HTMLDivElement>(null)
    const [hovered, setHovered] = useState<string | null>(null)
    const [pinned, setPinned] = useState<string | null>(null)
    const [cursor, setCursor] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
    const [tilt, setTilt] = useState({ x: 14, y: -6 })

    const admin = useMemo(() => new Map(INDIA_ADMINISTRATIVE_DATA.map((s) => [s.code, s])), [])

    const statsByCode = useMemo(() => {
        const m = new Map<string, PublicStateStats>()
        for (const s of overview?.states ?? []) {
            const match = getStateOrUTByName(s.state.replace(/\s*&\s*/g, ' and '))
            if (match) m.set(match.code, s)
        }
        return m
    }, [overview])

    const max = useMemo(() => {
        let mx = 0
        statsByCode.forEach((s) => (mx = Math.max(mx, s[metric])))
        return mx
    }, [statsByCode, metric])

    const active = hovered ?? pinned
    const activeAdmin = active ? admin.get(active) : undefined
    const activeStats = active ? statsByCode.get(active) : undefined

    const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
        const rect = stageRef.current?.getBoundingClientRect()
        if (!rect) return
        const px = (e.clientX - rect.left) / rect.width
        const py = (e.clientY - rect.top) / rect.height
        setCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height })
        setTilt({ x: 14 - (py - 0.5) * 8, y: -6 + (px - 0.5) * 10 })
    }

    const fillFor = (code: string) => {
        const s = statsByCode.get(code)
        if (!s || s[metric] <= 0) return EMPTY_FILL
        return rampColor(max > 0 ? 0.25 + 0.75 * (s[metric] / max) : 0.6)
    }

    const shapeHandlers = (code: string) => ({
        onPointerEnter: () => setHovered(code),
        onPointerLeave: () => setHovered((h) => (h === code ? null : h)),
        onFocus: () => setHovered(code),
        onBlur: () => setHovered((h) => (h === code ? null : h)),
        onClick: () => setPinned((p) => (p === code ? null : code)),
        onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setPinned((p) => (p === code ? null : code))
            }
        },
    })

    // The card follows the cursor while hovering; for keyboard focus or a tap it docks at the bottom.
    const cardStyle: CSSProperties =
        hovered && cursor
            ? {
                  left: Math.min(Math.max(cursor.x + 18, 8), cursor.w - 300),
                  top: Math.min(Math.max(cursor.y - 40, 8), cursor.h - 260),
              }
            : { left: 8, bottom: 8 }

    return (
        <div
            ref={stageRef}
            className="map-stage relative h-full w-full select-none"
            onPointerMove={onPointerMove}
            onPointerLeave={() => {
                setCursor(null)
                setTilt({ x: 14, y: -6 })
            }}
        >
            <div className="map-float h-full w-full">
                <div
                    className="map-model relative h-full w-full"
                    style={{ '--tilt-x': `${tilt.x}deg`, '--tilt-y': `${tilt.y}deg` } as CSSProperties}
                >
                    <svg
                        viewBox={`0 0 ${INDIA_MAP_VIEWBOX.width} ${INDIA_MAP_VIEWBOX.height + 30}`}
                        className="h-full w-full overflow-visible"
                        role="group"
                        aria-label="Interactive map of India's states and union territories"
                    >
                        <defs>
                            {INDIA_STATE_SHAPES.map((s) => (
                                <path key={s.code} id={`shape-${s.code}`} d={s.d} />
                            ))}
                            <linearGradient id="sweep" x1="0" x2="0" y1="0" y2="1">
                                <stop offset="0" stopColor="#4ade80" stopOpacity="0" />
                                <stop offset="0.5" stopColor="#4ade80" stopOpacity="0.35" />
                                <stop offset="1" stopColor="#4ade80" stopOpacity="0" />
                            </linearGradient>
                            <radialGradient id="ground-glow" cx="0.5" cy="0.5" r="0.5">
                                <stop offset="0" stopColor="#34d399" stopOpacity="0.35" />
                                <stop offset="1" stopColor="#34d399" stopOpacity="0" />
                            </radialGradient>
                            <clipPath id="india-clip">
                                {INDIA_STATE_SHAPES.map((s) => (
                                    <use key={s.code} href={`#shape-${s.code}`} />
                                ))}
                            </clipPath>
                        </defs>

                        {/* Ground shadow */}
                        <ellipse cx="500" cy={INDIA_MAP_VIEWBOX.height + 4} rx="440" ry="60" fill="url(#ground-glow)" />

                        {/* Extruded thickness: stacked copies below the surface */}
                        {[22, 16, 10, 5].map((dy, i) => (
                            <g key={dy} transform={`translate(0 ${dy})`} fill={['#052e1f', '#0b3d2c', '#11543b', '#166b4a'][i]} aria-hidden>
                                {INDIA_STATE_SHAPES.map((s) => (
                                    <use key={s.code} href={`#shape-${s.code}`} />
                                ))}
                            </g>
                        ))}

                        {/* States */}
                        <g>
                            {INDIA_STATE_SHAPES.map((s, i) => {
                                const a = admin.get(s.code)
                                const st = statsByCode.get(s.code)
                                const isActive = active === s.code
                                return (
                                    <g key={s.code} className="state-rise" style={{ animationDelay: `${120 + i * 28}ms` }}>
                                        <path
                                            d={s.d}
                                            className={cn('state-shape', isActive && 'is-active')}
                                            fill={isActive ? (st ? '#22c55e' : '#bbf7d0') : fillFor(s.code)}
                                            stroke={isActive ? '#052e1f' : st ? '#f0fdf4' : EMPTY_STROKE}
                                            strokeWidth={isActive ? 1.8 : 0.9}
                                            strokeLinejoin="round"
                                            tabIndex={0}
                                            role="button"
                                            aria-pressed={pinned === s.code}
                                            aria-label={`${a?.name ?? s.code}${st ? `: ${st.projects} projects on NLAMS` : ': no projects on NLAMS yet'}`}
                                            {...shapeHandlers(s.code)}
                                        />
                                        {SMALL_UT.has(s.code) && (
                                            <circle
                                                cx={s.label[0]}
                                                cy={s.label[1]}
                                                r={11}
                                                fill="transparent"
                                                className="cursor-pointer"
                                                aria-hidden
                                                onPointerEnter={() => setHovered(s.code)}
                                                onPointerLeave={() => setHovered((h) => (h === s.code ? null : h))}
                                                onClick={() => setPinned((p) => (p === s.code ? null : s.code))}
                                            />
                                        )}
                                    </g>
                                )
                            })}
                        </g>

                        {/* Scanning sweep, clipped to India */}
                        <g clipPath="url(#india-clip)" aria-hidden className="pointer-events-none">
                            <rect className="map-sweep" x="0" y="0" width={INDIA_MAP_VIEWBOX.width} height="140" fill="url(#sweep)" />
                        </g>

                        {/* Beacons on states with live projects */}
                        <g className="pointer-events-none" aria-hidden>
                            {INDIA_STATE_SHAPES.filter((s) => statsByCode.has(s.code)).map((s) => (
                                <g key={s.code}>
                                    <circle className="beacon" cx={s.label[0]} cy={s.label[1]} r="9" fill="#fde047" />
                                    <circle cx={s.label[0]} cy={s.label[1]} r="6" fill="#facc15" stroke="#052e1f" strokeWidth="2" />
                                </g>
                            ))}
                        </g>
                    </svg>
                </div>
            </div>

            {/* Info card */}
            {activeAdmin ? (
                <div
                    key={active}
                    className="tooltip-pop pointer-events-none absolute z-20 w-[290px] rounded-xl border border-emerald-200/70 bg-white/95 p-4 shadow-[0_20px_40px_-12px_rgb(5_46_31/0.35)] backdrop-blur"
                    style={cardStyle}
                    role="status"
                >
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">
                                {activeAdmin.type === 'STATE' ? 'State' : 'Union Territory'}
                            </p>
                            <h4 className="text-base font-extrabold leading-tight text-[#0b3d2c]">{activeAdmin.name}</h4>
                        </div>
                        <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                            {activeAdmin.code}
                        </span>
                    </div>

                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-600">
                        <Landmark className="h-3.5 w-3.5 text-emerald-700" />
                        <span>
                            <strong className="text-ink-900">{activeAdmin.districts.length}</strong> districts
                        </span>
                    </div>

                    {activeStats ? (
                        <>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                                <Stat icon={Building2} label="Projects" value={activeStats.projects.toLocaleString('en-IN')} />
                                <Stat icon={MapPinned} label="Parcels" value={activeStats.parcels.toLocaleString('en-IN')} />
                                <Stat icon={Ruler} label="Land area" value={formatHectares(activeStats.areaHectares)} />
                                <Stat icon={IndianRupee} label="Disbursed" value={formatCrore(activeStats.compensationDisbursedInr)} />
                            </div>
                            <StageBar stats={activeStats} />
                            <p className="mt-2 text-[10px] text-ink-500">
                                Projects span {activeStats.districts} district{activeStats.districts === 1 ? '' : 's'}
                                {overview?.includesDemoData ? ' · includes demonstration data' : ''}
                            </p>
                        </>
                    ) : (
                        <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-emerald-50/70 px-2.5 py-2 text-[11px] text-emerald-900">
                            <Activity className="h-3.5 w-3.5" />
                            No acquisition projects on NLAMS here yet.
                        </p>
                    )}
                </div>
            ) : (
                !loading && (
                    <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-white/80 px-3 py-1.5 text-[11px] font-medium text-[#0b3d2c] shadow-sm backdrop-blur">
                        Hover or tap a state to explore · showing {MAP_METRICS.find((m) => m.key === metric)?.label.toLowerCase()}
                        {max > 0 && <> · max {formatMetric(metric, max)}</>}
                    </div>
                )
            )}
        </div>
    )
}

function Stat({ icon: Icon, label, value }: { icon: typeof Layers; label: string; value: string }) {
    return (
        <div className="rounded-lg bg-[#f2faf5] px-2.5 py-2">
            <div className="flex items-center gap-1 text-[10px] font-medium text-ink-500">
                <Icon className="h-3 w-3 text-emerald-700" />
                {label}
            </div>
            <div className="tabular text-sm font-bold text-[#0b3d2c]">{value}</div>
        </div>
    )
}

function StageBar({ stats }: { stats: PublicStateStats }) {
    const total = STAGE_LABELS.reduce((n, s) => n + stats.stages[s.key], 0)
    if (!total) return null
    return (
        <div className="mt-3">
            <div className="flex h-2 overflow-hidden rounded-full bg-ink-100">
                {STAGE_LABELS.filter((s) => stats.stages[s.key] > 0).map((s) => (
                    <div key={s.key} style={{ width: `${(stats.stages[s.key] / total) * 100}%`, background: s.color }} />
                ))}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5">
                {STAGE_LABELS.filter((s) => stats.stages[s.key] > 0).map((s) => (
                    <span key={s.key} className="flex items-center gap-1 text-[10px] text-ink-600">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
                        {s.label} <strong className="text-ink-900">{stats.stages[s.key]}</strong>
                    </span>
                ))}
            </div>
        </div>
    )
}
