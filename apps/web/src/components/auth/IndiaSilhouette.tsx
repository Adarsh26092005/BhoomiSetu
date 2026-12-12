import { useMemo } from 'react'
import { INDIA_MAP_VIEWBOX, INDIA_STATE_SHAPES } from '@/data/indiaStatesGeo'
import { getStateOrUTByName } from '@/data/indiaAdministrativeData'
import type { PublicOverview } from '@/services/public-overview.service'

/**
 * Decorative India outline for the sign-in screens: state boundaries in light strokes on the
 * dark showcase panel, a scanning sweep, and a beacon on each state with live projects.
 * Lazily loaded (it carries the boundary data). Not interactive.
 */
export default function IndiaSilhouette({ overview }: { overview?: PublicOverview }) {
    const live = useMemo(() => {
        const codes = new Set<string>()
        for (const s of overview?.states ?? []) {
            const match = getStateOrUTByName(s.state.replace(/\s*&\s*/g, ' and '))
            if (match) codes.add(match.code)
        }
        return codes
    }, [overview])

    const { width, height } = INDIA_MAP_VIEWBOX
    return (
        <div className="map-float h-full w-full" aria-hidden>
            <svg viewBox={`0 0 ${width} ${height + 20}`} className="h-full w-full overflow-visible">
                <defs>
                    {INDIA_STATE_SHAPES.map((s) => (
                        <path key={s.code} id={`sil-${s.code}`} d={s.d} />
                    ))}
                    <linearGradient id="sil-sweep" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0" stopColor="#86efac" stopOpacity="0" />
                        <stop offset="0.5" stopColor="#86efac" stopOpacity="0.3" />
                        <stop offset="1" stopColor="#86efac" stopOpacity="0" />
                    </linearGradient>
                    <clipPath id="sil-clip">
                        {INDIA_STATE_SHAPES.map((s) => (
                            <use key={s.code} href={`#sil-${s.code}`} />
                        ))}
                    </clipPath>
                </defs>

                {/* Thickness */}
                <g transform="translate(0 14)" fill="rgb(0 0 0 / 0.28)">
                    {INDIA_STATE_SHAPES.map((s) => (
                        <use key={s.code} href={`#sil-${s.code}`} />
                    ))}
                </g>

                {INDIA_STATE_SHAPES.map((s, i) => (
                    <g key={s.code} className="state-rise" style={{ animationDelay: `${150 + i * 25}ms` }}>
                        <use
                            href={`#sil-${s.code}`}
                            fill={live.has(s.code) ? 'rgb(74 222 128 / 0.55)' : 'rgb(255 255 255 / 0.09)'}
                            stroke="rgb(209 250 229 / 0.55)"
                            strokeWidth={1}
                            strokeLinejoin="round"
                        />
                    </g>
                ))}

                <g clipPath="url(#sil-clip)">
                    <rect className="map-sweep" x="0" y="0" width={width} height="150" fill="url(#sil-sweep)" />
                </g>

                {INDIA_STATE_SHAPES.filter((s) => live.has(s.code)).map((s) => (
                    <g key={s.code}>
                        <circle className="beacon" cx={s.label[0]} cy={s.label[1]} r="10" fill="#fde047" />
                        <circle cx={s.label[0]} cy={s.label[1]} r="6.5" fill="#facc15" stroke="#052e1f" strokeWidth="2" />
                    </g>
                ))}
            </svg>
        </div>
    )
}
