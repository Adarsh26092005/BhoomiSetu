import * as React from 'react'
import { atlasColor } from './atlas'
import { cn } from '@/lib/utils'

export interface TreemapItem {
    key: string | number
    label: string
    value: number
    sub?: string
}

interface Rect { x: number; y: number; w: number; h: number }
type Placed = TreemapItem & Rect

/** Squarified treemap layout (Bruls, Huizing, van Wijk) in a unit rectangle. */
function squarify(items: TreemapItem[], box: Rect): Placed[] {
    const total = items.reduce((s, i) => s + i.value, 0)
    if (!total) return []
    const scale = (box.w * box.h) / total
    const queue = [...items].filter((i) => i.value > 0).sort((a, b) => b.value - a.value).map((i) => ({ ...i, area: i.value * scale }))
    const out: Placed[] = []
    let { x, y, w, h } = box
    const worst = (row: { area: number }[], side: number) => {
        const s = row.reduce((a, r) => a + r.area, 0)
        const max = Math.max(...row.map((r) => r.area))
        const min = Math.min(...row.map((r) => r.area))
        return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min))
    }
    while (queue.length) {
        const side = Math.min(w, h)
        const row = [queue.shift()!]
        while (queue.length && worst([...row, queue[0]], side) <= worst(row, side)) row.push(queue.shift()!)
        const s = row.reduce((a, r) => a + r.area, 0)
        if (w >= h) {
            const cw = s / h
            let cy = y
            for (const r of row) { const rh = r.area / cw; out.push({ ...r, x, y: cy, w: cw, h: rh }); cy += rh }
            x += cw; w -= cw
        } else {
            const ch = s / w
            let cx = x
            for (const r of row) { const rw = r.area / ch; out.push({ ...r, x: cx, y, w: rw, h: ch }); cx += rw }
            y += ch; h -= ch
        }
    }
    return out
}

/** Districts as tiles sized and shaded by their number of villages. */
export function DistrictTreemap({ items, selected, onSelect, unit = 'villages' }: { items: TreemapItem[]; selected?: string | number | null; onSelect?: (key: string | number) => void; unit?: string }) {
    const placed = React.useMemo(() => squarify(items, { x: 0, y: 0, w: 100, h: 100 }), [items])
    const max = Math.max(1, ...items.map((i) => i.value))
    if (!placed.length) return <p className="text-sm text-ink-600">No units with {unit} to show.</p>
    return (
        <div className="relative h-[380px] w-full overflow-hidden rounded-xl ring-1 ring-emerald-900/10" role="list">
            {placed.map((p, i) => {
                const t = p.value / max
                const dark = Math.sqrt(t) > 0.45
                return (
                    <button
                        key={p.key}
                        type="button"
                        role="listitem"
                        onClick={() => onSelect?.(p.key)}
                        title={`${p.label}: ${p.value.toLocaleString('en-IN')} ${unit}`}
                        className={cn(
                            'state-rise absolute overflow-hidden border border-white/70 p-1.5 text-left transition-[filter,transform] duration-300 hover:z-10 hover:brightness-110 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-amber-300',
                            selected === p.key && 'z-10 outline outline-[3px] outline-amber-300',
                        )}
                        style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, height: `${p.h}%`, background: atlasColor(t), animationDelay: `${Math.min(i, 40) * 18}ms` }}
                    >
                        {p.w > 7 && p.h > 6 && (
                            <span className={cn('block leading-tight', dark ? 'text-white' : 'text-emerald-950')}>
                                <span className="block truncate text-[11px] font-semibold">{p.label}</span>
                                <span className={cn('block text-[10px] tabular-nums', dark ? 'text-emerald-100' : 'text-emerald-800')}>{p.value.toLocaleString('en-IN')}{p.sub ? ` · ${p.sub}` : ''}</span>
                            </span>
                        )}
                    </button>
                )
            })}
        </div>
    )
}
