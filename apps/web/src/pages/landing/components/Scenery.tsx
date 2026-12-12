/**
 * Decorative scenery for the landing page: flowing waves, a grass fringe and trees that
 * grow with scroll (driven by the --scroll-progress CSS variable), and footer hills.
 * Everything here is aria-hidden and ignores pointer events.
 */

/** A seamless wave band: two copies of one period side by side, drifted by CSS. */
function wavePath(width: number, height: number, amp: number, waves: number, phase: number) {
    const pts: string[] = []
    const steps = 96
    for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * width
        const y = height / 2 + Math.sin((i / steps) * Math.PI * 2 * waves + phase) * amp
        pts.push(`${x.toFixed(1)} ${y.toFixed(1)}`)
    }
    return `M0 ${height} L${pts.join(' L')} L${width} ${height} Z`
}

const WAVES = [
    { amp: 26, waves: 2, phase: 0, fill: 'rgb(16 185 129 / 0.16)', speed: '26s', reverse: false, offset: 0 },
    { amp: 20, waves: 3, phase: 1.3, fill: 'rgb(5 150 105 / 0.18)', speed: '19s', reverse: true, offset: 18 },
    { amp: 14, waves: 2, phase: 2.4, fill: 'rgb(255 255 255 / 0.85)', speed: '15s', reverse: false, offset: 40 },
]

const DARK_FILLS = ['rgb(74 222 128 / 0.10)', 'rgb(52 211 153 / 0.12)', 'rgb(255 255 255 / 0.06)']

export function HeroWaves({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
    const W = 1440
    const H = 160
    return (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 overflow-hidden" aria-hidden>
            {WAVES.map((wave, i) => {
                const w = tone === 'dark' ? { ...wave, fill: DARK_FILLS[i] } : wave
                const d = wavePath(W, H, w.amp, w.waves, w.phase)
                return (
                    <div key={i} className="absolute inset-x-0 bottom-0" style={{ height: H - w.offset }}>
                        <svg
                            className={`wave-track ${w.reverse ? 'reverse' : ''}`}
                            style={{ ['--wave-speed' as string]: w.speed }}
                            viewBox={`0 0 ${W * 2} ${H}`}
                            preserveAspectRatio="none"
                        >
                            <path d={d} fill={w.fill} />
                            <path d={d} fill={w.fill} transform={`translate(${W} 0)`} />
                        </svg>
                    </div>
                )
            })}
        </div>
    )
}

/** Faint topographic contour lines behind the hero. */
export function ContourLines() {
    return (
        <svg
            className="contour-lines pointer-events-none absolute -right-40 -top-24 h-[760px] w-[1100px] text-emerald-600/15"
            viewBox="0 0 1100 760"
            fill="none"
            aria-hidden
        >
            {Array.from({ length: 11 }, (_, i) => (
                <ellipse
                    key={i}
                    cx={640}
                    cy={360}
                    rx={90 + i * 46}
                    ry={60 + i * 31}
                    stroke="currentColor"
                    strokeWidth={1.2}
                    transform={`rotate(${-12 + i * 2.5} 640 360)`}
                />
            ))}
        </svg>
    )
}

// Deterministic pseudo-random so the grass looks natural but never changes between renders.
const rand = (i: number) => {
    const x = Math.sin(i * 12.9898) * 43758.5453
    return x - Math.floor(x)
}

const BLADES = Array.from({ length: 170 }, (_, i) => {
    const x = i * (1600 / 170) + rand(i) * 6
    const h = 26 + rand(i + 7) * 46
    const lean = (rand(i + 3) - 0.5) * 16
    const w = 5 + rand(i + 11) * 4
    const shade = ['#166b4a', '#1f8a5b', '#22a06b', '#2fb57a', '#11543b'][Math.floor(rand(i + 5) * 5)]
    return { d: `M${x} 90 Q${x + lean * 0.4} ${90 - h * 0.6} ${x + lean} ${90 - h} Q${x + w * 0.7} ${90 - h * 0.5} ${x + w} 90 Z`, shade, alt: i % 2 === 1 }
})

function RoundTree({ x, scale, tone }: { x: number; scale: number; tone: 0 | 1 }) {
    const crown = tone ? ['#1f8a5b', '#2fb57a', '#4ade80'] : ['#11543b', '#1f8a5b', '#34d399']
    return (
        <g transform={`translate(${x} 0) scale(${scale})`}>
            <rect x="-6" y="-70" width="12" height="70" rx="3" fill="#5b3a22" />
            <g className="tree-crown">
                <circle cx="0" cy="-104" r="46" fill={crown[0]} />
                <circle cx="-26" cy="-86" r="30" fill={crown[1]} />
                <circle cx="26" cy="-90" r="32" fill={crown[1]} />
                <circle cx="-8" cy="-122" r="22" fill={crown[2]} opacity="0.55" />
            </g>
        </g>
    )
}

function PineTree({ x, scale }: { x: number; scale: number }) {
    return (
        <g transform={`translate(${x} 0) scale(${scale})`}>
            <rect x="-5" y="-40" width="10" height="40" rx="2" fill="#4a2f1b" />
            <g className="tree-crown">
                <path d="M0 -170 L38 -96 L-38 -96 Z" fill="#11543b" />
                <path d="M0 -140 L46 -60 L-46 -60 Z" fill="#166b4a" />
                <path d="M0 -108 L54 -32 L-54 -32 Z" fill="#1f8a5b" />
            </g>
        </g>
    )
}

/** Fixed to the bottom of the viewport: grass grows and trees rise as the page scrolls. */
export function GrowingNature() {
    return (
        <div className="nature-layer fixed inset-x-0 bottom-0 z-0 h-[220px]" aria-hidden>
            {/* Left grove */}
            <svg className="tree-rise absolute bottom-0 left-0 hidden h-[220px] w-[260px] lg:block" viewBox="0 -200 260 200">
                <PineTree x={40} scale={0.95} />
                <RoundTree x={120} scale={1.05} tone={0} />
                <RoundTree x={215} scale={0.7} tone={1} />
            </svg>
            <svg className="tree-rise late absolute bottom-0 left-[230px] hidden h-[150px] w-[120px] xl:block" viewBox="0 -200 120 200">
                <PineTree x={60} scale={0.85} />
            </svg>
            {/* Right grove */}
            <svg className="tree-rise absolute bottom-0 right-0 hidden h-[220px] w-[280px] lg:block" viewBox="0 -200 280 200">
                <RoundTree x={60} scale={0.75} tone={1} />
                <PineTree x={150} scale={1} />
                <RoundTree x={235} scale={1.1} tone={0} />
            </svg>
            <svg className="tree-rise late absolute bottom-0 right-[250px] hidden h-[140px] w-[110px] xl:block" viewBox="0 -200 110 200">
                <RoundTree x={55} scale={0.8} tone={1} />
            </svg>
            {/* Grass fringe */}
            <svg className="grass-blades absolute inset-x-0 bottom-0 h-[64px] w-full" viewBox="0 0 1600 90" preserveAspectRatio="none">
                {BLADES.map((b, i) => (
                    <path key={i} d={b.d} fill={b.shade} className={`grass-sway ${b.alt ? 'alt' : ''}`} />
                ))}
            </svg>
        </div>
    )
}

/** Layered hills that close the page above the footer. */
export function FooterHills() {
    return (
        <div className="relative" aria-hidden>
            <svg className="block h-[120px] w-full" viewBox="0 0 1440 120" preserveAspectRatio="none">
                <path d="M0 70 C180 20 320 30 480 60 S820 110 1000 60 1300 20 1440 50 V120 H0 Z" fill="#bfe8cf" />
                <path d="M0 90 C220 50 380 70 560 90 S900 120 1120 85 1340 70 1440 80 V120 H0 Z" fill="#7fcf9f" />
                <path d="M0 105 C260 85 520 100 760 108 S1200 95 1440 104 V120 H0 Z" fill="#0b3d2c" />
            </svg>
            {/* Groves on the hills: the fixed scroll scenery slides behind the footer, and these take over. */}
            <svg className="absolute bottom-[10px] left-0 h-[150px] w-[300px] sm:h-[190px] sm:w-[380px]" viewBox="0 -200 380 200">
                <PineTree x={46} scale={0.9} />
                <RoundTree x={130} scale={1} tone={0} />
                <RoundTree x={226} scale={0.7} tone={1} />
                <PineTree x={300} scale={0.65} />
            </svg>
            <svg className="absolute bottom-[10px] right-0 hidden h-[190px] w-[380px] sm:block" viewBox="0 -200 380 200">
                <RoundTree x={80} scale={0.7} tone={1} />
                <PineTree x={170} scale={0.95} />
                <RoundTree x={290} scale={1.1} tone={0} />
            </svg>
        </div>
    )
}
