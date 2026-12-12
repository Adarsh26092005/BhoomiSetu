import { useQuery } from '@tanstack/react-query'
import { Link2, ShieldAlert, ShieldCheck } from 'lucide-react'
import { apiClient } from '@/services/api-client'

interface LedgerView {
    parcelId: string
    chainValid: boolean
    entries: { sequence: number; eventType: string; stage: string | null; hash: string; prevHash: string; createdAt: string }[]
}

const EVENT_LABEL: Record<string, string> = {
    PARCEL_RECORDED: 'Recorded in land register',
    PARCEL_CORRECTED: 'Register corrected',
    ENCUMBRANCE_RECORDED: 'Encumbrance recorded',
    ENCUMBRANCE_RELEASED: 'Encumbrance released',
    OWNERSHIP_LINKED: 'Owner verified',
    OWNERSHIP_TRANSFERRED: 'Ownership transferred',
    ACQUISITION_LAND_SELECTED: 'Selected for the project',
}

const human = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`

/**
 * The parcel's blocks on the tamper-evident ownership ledger: each entry stores the hash of the one
 * before it, so altering any past entry breaks every hash after it. The server re-verifies the
 * whole chain on every request.
 */
export function ParcelLedgerChain({ parcelId }: { parcelId: string }) {
    const q = useQuery({ queryKey: ['parcels', parcelId, 'ledger'], queryFn: () => apiClient.get<LedgerView>(`/parcels/${parcelId}/ledger`) })
    if (q.isLoading) return <p className="text-[11px] text-ink-500">Loading ledger…</p>
    if (q.isError || !q.data) return null
    const { entries, chainValid } = q.data
    return (
        <div className="space-y-2 rounded-lg border border-ink-200 bg-ink-50/40 p-3">
            <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-700">Ownership ledger (hash chain)</p>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${chainValid ? 'bg-emerald-100 text-emerald-800' : 'bg-rust-100 text-rust-800'}`}>
                    {chainValid ? <ShieldCheck className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                    {chainValid ? 'Chain intact' : 'Chain broken'}
                </span>
            </div>
            {entries.length === 0 ? (
                <p className="text-[11px] text-ink-500">No ledger entries for this parcel yet. Each approval stage adds one.</p>
            ) : (
                <ol className="space-y-1.5">
                    {entries.map((e, i) => (
                        <li key={e.sequence}>
                            {i > 0 && <Link2 className="mx-auto mb-1 h-3 w-3 text-ink-400" aria-hidden />}
                            <div className="rounded-md border border-ink-200 bg-paper px-2.5 py-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-ink-900">
                                        #{e.sequence} · {e.stage ? human(e.stage) : EVENT_LABEL[e.eventType] ?? human(e.eventType)}
                                    </span>
                                    <span className="text-[10px] text-ink-500">{new Date(e.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                                </div>
                                <p className="font-mono text-[10px] text-ink-600" title={e.hash}>hash {short(e.hash)}</p>
                                <p className="font-mono text-[10px] text-ink-400" title={e.prevHash}>prev {short(e.prevHash)}</p>
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    )
}
