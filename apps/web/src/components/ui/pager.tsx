import { Button } from './button'

export function Pager({ page, totalPages, total, onPage }: { page: number; totalPages: number; total: number; onPage: (p: number) => void }) {
    if (totalPages <= 1) return <p className="border-t border-ink-100 px-5 py-2.5 text-[11px] text-ink-500">{total} total</p>
    return (
        <div className="flex items-center justify-between border-t border-ink-100 px-4 py-2.5 text-xs sm:px-5">
            <span className="text-ink-500">
                Page {page} of {totalPages} · {total} total
            </span>
            <div className="flex gap-1.5">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</Button>
            </div>
        </div>
    )
}
