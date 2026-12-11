import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Map as MapIcon, Maximize2 } from 'lucide-react'
import { apiClient } from '@/services/api-client'
import { hasGeometry, type SpatialParcel } from '@/services/gis-parcels.service'
import { ROUTES } from '@/constants/routes'
import { EmptyState, RequestErrorState, Skeleton } from '@/components/ui/data-state'
import { DemoTag } from '@/components/ui/demo-notice'

type Ring = [number, number][]

function ringsOf(g: NonNullable<SpatialParcel['spatialGeometry']>): Ring[] {
    const c = g.coordinates as unknown
    if (g.type === 'Polygon') return (c as Ring[]) ?? []
    return ((c as Ring[][]) ?? []).flat()
}

/** Projects the stored WGS84 rings into a 100×100 SVG box (local equirectangular, aspect preserved). */
function toSvgPaths(rings: Ring[]): string[] {
    const pts = rings.flat()
    if (pts.length === 0) return []
    const lats = pts.map((p) => p[1])
    const midLat = (Math.min(...lats) + Math.max(...lats)) / 2
    const k = Math.cos((midLat * Math.PI) / 180)
    const xs = pts.map((p) => p[0] * k)
    const minX = Math.min(...xs), maxX = Math.max(...xs)
    const minY = Math.min(...lats), maxY = Math.max(...lats)
    const span = Math.max(maxX - minX, maxY - minY) || 1
    const pad = 8
    const scale = (100 - pad * 2) / span
    const offX = pad + (100 - pad * 2 - (maxX - minX) * scale) / 2
    const offY = pad + (100 - pad * 2 - (maxY - minY) * scale) / 2
    return rings.map(
        (ring) =>
            ring
                .map(([lng, lat], i) => `${i === 0 ? 'M' : 'L'}${(offX + (lng * k - minX) * scale).toFixed(2)},${(offY + (maxY - lat) * scale).toFixed(2)}`)
                .join(' ') + ' Z',
    )
}

/**
 * Card showing a parcel's boundary exactly as stored in `Parcel.spatialGeometry` (GET /parcels/:id).
 * Nothing is drawn when no geometry is on record — no placeholder shapes, no fallback coordinates.
 */
export function ParcelBoundaryPreview({ parcelId, projectId }: { parcelId?: string; projectId?: string }) {
    const query = useQuery({
        queryKey: ['parcels', 'spatial', parcelId],
        queryFn: () => apiClient.get<SpatialParcel>(`/parcels/${parcelId}`),
        enabled: Boolean(parcelId),
    })
    const parcel = query.data
    const gisHref = `${ROUTES.gis}?${new URLSearchParams({ ...(projectId || parcel?.projectId ? { projectId: (projectId || parcel?.projectId) as string } : {}), ...(parcelId ? { parcelId } : {}) })}`

    return (
        <section className="space-y-4 rounded-xl border border-ink-200 bg-paper p-5 shadow-xs sm:p-6" aria-labelledby={`boundary-${parcelId ?? 'none'}`}>
            <div className="flex items-center justify-between gap-2 border-b border-ink-100 pb-3">
                <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded bg-brand-50 text-brand-700">
                        <MapIcon className="h-4 w-4" aria-hidden />
                    </div>
                    <div>
                        <h3 id={`boundary-${parcelId ?? 'none'}`} className="text-sm font-bold text-ink-900">Parcel boundary</h3>
                        <p className="text-[11px] text-ink-500">Stored cadastral geometry (WGS84)</p>
                    </div>
                </div>
                {parcelId && (
                    <Link to={gisHref} className="inline-flex items-center gap-1.5 rounded-md border border-ink-300 px-2.5 py-1.5 text-xs font-semibold text-ink-800 hover:bg-ink-50">
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden /> Open in GIS
                    </Link>
                )}
            </div>

            {!parcelId ? (
                <EmptyState title="No parcel linked" description="This record is not linked to a single land parcel." />
            ) : query.isLoading ? (
                <Skeleton className="h-48" />
            ) : query.isError ? (
                <RequestErrorState error={query.error} notFoundTitle="Parcel not found" onRetry={() => void query.refetch()} />
            ) : !parcel || !hasGeometry(parcel) ? (
                <EmptyState title="No boundary on record" description="This parcel has no stored polygon. Nothing is drawn rather than showing an approximate shape." />
            ) : (
                <>
                    <figure className="relative h-48 w-full overflow-hidden rounded-lg border border-ink-200 bg-ink-50">
                        <svg viewBox="0 0 100 100" className="h-full w-full" role="img" aria-label={`Boundary of survey number ${parcel.surveyNumber}`} preserveAspectRatio="xMidYMid meet">
                            {toSvgPaths(ringsOf(parcel.spatialGeometry!)).map((d, i) => (
                                <path key={i} d={d} fill="rgb(13 148 136 / 0.18)" stroke="rgb(15 118 110)" strokeWidth={0.8} vectorEffect="non-scaling-stroke" fillRule="evenodd" />
                            ))}
                        </svg>
                        <figcaption className="absolute bottom-2 left-2 rounded bg-paper/90 px-2 py-0.5 font-mono text-[10px] text-ink-600">
                            Not to scale · north up
                        </figcaption>
                        {parcel.metadata?.isSyntheticParcel && <DemoTag className="absolute right-2 top-2" />}
                    </figure>
                    <dl className="grid grid-cols-2 gap-2 font-mono text-[11px] text-ink-600">
                        <div>
                            <dt className="text-ink-400">Survey no.</dt>
                            <dd className="font-semibold text-ink-900">{parcel.surveyNumber}</dd>
                        </div>
                        <div>
                            <dt className="text-ink-400">Area</dt>
                            <dd className="font-semibold text-ink-900">{Number(parcel.areaHectares).toFixed(3)} ha</dd>
                        </div>
                        {parcel.centroidLat != null && parcel.centroidLng != null && (
                            <div className="col-span-2">
                                <dt className="text-ink-400">Centroid</dt>
                                <dd className="font-semibold text-ink-900">
                                    {parcel.centroidLat.toFixed(5)}° N, {parcel.centroidLng.toFixed(5)}° E
                                </dd>
                            </div>
                        )}
                    </dl>
                </>
            )}
        </section>
    )
}
