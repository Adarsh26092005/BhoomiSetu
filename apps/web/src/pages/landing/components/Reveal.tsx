import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Direction = 'left' | 'right' | 'bottom' | 'zoom'

/** Hook: true once the element has scrolled into view (stays true). */
export function useInView<T extends Element>(threshold = 0.18) {
    const ref = useRef<T>(null)
    const [inView, setInView] = useState(false)

    useEffect(() => {
        const el = ref.current
        if (!el || inView) return
        if (typeof IntersectionObserver === 'undefined') {
            setInView(true)
            return
        }
        const io = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setInView(true)
                    io.disconnect()
                }
            },
            { threshold, rootMargin: '0px 0px -8% 0px' },
        )
        io.observe(el)
        return () => io.disconnect()
    }, [inView, threshold])

    return [ref, inView] as const
}

/** Slides its children in from one side the first time they scroll into view. */
export function Reveal({
    children,
    from = 'bottom',
    delay = 0,
    className,
    as: Tag = 'div',
}: {
    children: ReactNode
    from?: Direction
    delay?: number
    className?: string
    as?: 'div' | 'section' | 'li' | 'article'
}) {
    const [ref, inView] = useInView<HTMLDivElement>()
    return (
        <Tag
            ref={ref as never}
            className={cn('reveal', from === 'zoom' ? 'zoom' : `from-${from}`, inView && 'is-visible', className)}
            style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}
        >
            {children}
        </Tag>
    )
}
