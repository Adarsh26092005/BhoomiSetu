import * as React from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { Button } from './button'

interface ConfirmDialogProps {
    open: boolean
    title: string
    description: React.ReactNode
    confirmLabel: string
    tone?: 'primary' | 'danger' | 'success'
    pending?: boolean
    error?: string | null
    onConfirm: () => void
    onCancel: () => void
    children?: React.ReactNode
}

/** Confirmation step before any consequential action. Escape cancels; focus starts on Cancel. */
export function ConfirmDialog({ open, title, description, confirmLabel, tone = 'primary', pending, error, onConfirm, onCancel, children }: ConfirmDialogProps) {
    const cancelRef = React.useRef<HTMLButtonElement>(null)
    React.useEffect(() => {
        if (!open) return
        cancelRef.current?.focus()
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !pending) onCancel()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [open, pending, onCancel])

    if (!open) return null
    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink-950/50 p-4" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
            <div className="w-full max-w-md rounded-xl border border-ink-200 bg-paper shadow-2xl">
                <div className="space-y-2 p-5">
                    <div className="flex items-center gap-2">
                        {tone === 'danger' && <AlertTriangle className="h-4 w-4 text-rust-600" aria-hidden />}
                        <h2 id="confirm-title" className="text-sm font-bold text-ink-900">{title}</h2>
                    </div>
                    <div className="text-xs text-ink-600">{description}</div>
                    {children}
                    {error && (
                        <p role="alert" className="rounded-md border border-rust-200 bg-rust-50 p-2 text-xs text-rust-800">{error}</p>
                    )}
                </div>
                <div className="flex justify-end gap-2 border-t border-ink-100 px-5 py-3">
                    <Button ref={cancelRef} variant="outline" size="sm" onClick={onCancel} disabled={pending}>Cancel</Button>
                    <Button variant={tone} size="sm" onClick={onConfirm} disabled={pending}>
                        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {confirmLabel}
                    </Button>
                </div>
            </div>
        </div>
    )
}
