import { create } from 'zustand'
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type ToastKind = 'success' | 'error' | 'info'
interface Toast {
    id: number
    kind: ToastKind
    title: string
    description?: string
}

interface ToastStore {
    toasts: Toast[]
    push: (t: Omit<Toast, 'id'>) => void
    dismiss: (id: number) => void
}

let seq = 0
export const useToastStore = create<ToastStore>((set, get) => ({
    toasts: [],
    push: (t) => {
        const id = ++seq
        set({ toasts: [...get().toasts, { ...t, id }].slice(-4) })
        setTimeout(() => get().dismiss(id), t.kind === 'error' ? 8000 : 4500)
    },
    dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
}))

export const toast = {
    success: (title: string, description?: string) => useToastStore.getState().push({ kind: 'success', title, description }),
    error: (title: string, description?: string) => useToastStore.getState().push({ kind: 'error', title, description }),
    info: (title: string, description?: string) => useToastStore.getState().push({ kind: 'info', title, description }),
}

const STYLE: Record<ToastKind, { cls: string; Icon: typeof Info }> = {
    success: { cls: 'border-signal-200 text-signal-800', Icon: CheckCircle2 },
    error: { cls: 'border-rust-200 text-rust-800', Icon: AlertTriangle },
    info: { cls: 'border-brand-200 text-brand-800', Icon: Info },
}

export function Toaster() {
    const toasts = useToastStore((s) => s.toasts)
    const dismiss = useToastStore((s) => s.dismiss)
    return (
        <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[min(92vw,360px)] flex-col gap-2" aria-live="polite">
            {toasts.map((t) => {
                const { cls, Icon } = STYLE[t.kind]
                return (
                    <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} className={cn('pointer-events-auto flex items-start gap-2 rounded-lg border bg-paper p-3 shadow-raised', cls)}>
                        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        <div className="min-w-0 flex-1 text-xs">
                            <p className="font-semibold">{t.title}</p>
                            {t.description && <p className="mt-0.5 text-ink-600">{t.description}</p>}
                        </div>
                        <button type="button" onClick={() => dismiss(t.id)} className="text-ink-400 hover:text-ink-700" aria-label="Dismiss notification">
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                )
            })}
        </div>
    )
}
