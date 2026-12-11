import * as React from 'react'

/** Closes a popover on outside click or Escape (Escape returns focus to the trigger). */
export function useDismiss(
    open: boolean,
    close: () => void,
    containerRef: React.RefObject<HTMLElement | null>,
    triggerRef?: React.RefObject<HTMLElement | null>,
) {
    React.useEffect(() => {
        if (!open) return
        const onPointer = (e: MouseEvent) => {
            if (!containerRef.current?.contains(e.target as Node)) close()
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                close()
                triggerRef?.current?.focus()
            }
        }
        document.addEventListener('mousedown', onPointer)
        document.addEventListener('keydown', onKey)
        return () => {
            document.removeEventListener('mousedown', onPointer)
            document.removeEventListener('keydown', onKey)
        }
    }, [open, close, containerRef, triggerRef])
}
