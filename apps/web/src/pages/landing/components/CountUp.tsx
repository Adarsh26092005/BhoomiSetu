import { useEffect, useState } from 'react'
import { useInView } from './Reveal'

const prefersReducedMotion = () =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Counts up from 0 to `value` (ease-out) once visible. */
export function CountUp({
    value,
    format = (n) => Math.round(n).toLocaleString('en-IN'),
    duration = 1600,
}: {
    value: number
    format?: (n: number) => string
    duration?: number
}) {
    const [ref, inView] = useInView<HTMLSpanElement>(0.4)
    const [shown, setShown] = useState(0)

    useEffect(() => {
        if (!inView || prefersReducedMotion()) return
        let raf = 0
        const start = performance.now()
        const tick = (t: number) => {
            const p = Math.min(1, (t - start) / duration)
            setShown(value * (1 - Math.pow(1 - p, 3)))
            if (p < 1) raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(raf)
    }, [inView, value, duration])

    return (
        <span ref={ref} className="tabular">
            {format(inView && prefersReducedMotion() ? value : shown)}
        </span>
    )
}
