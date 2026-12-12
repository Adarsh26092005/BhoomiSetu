import * as React from 'react'
import { Map as MapLibreMap, NavigationControl, ScaleControl, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { MapPinOff } from 'lucide-react'
import type { GeoGeometry } from '@/services/citizen-lands.service'

setWorkerUrl(maplibreWorkerUrl)

const STYLE: StyleSpecification = {
    version: 8,
    sources: {
        osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            maxzoom: 19,
            attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        },
    },
    layers: [
        { id: 'background', type: 'background', paint: { 'background-color': '#eef2f6' } },
        { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.35 } },
    ],
}

function boundsOf(g: GeoGeometry): [[number, number], [number, number]] {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    const polygons = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as number[][][][]
    for (const poly of polygons) for (const ring of poly) for (const [x, y] of ring) {
        minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y)
    }
    return [[minX, minY], [maxX, maxY]]
}

/**
 * Shows the boundary recorded in the land register, and nothing else: when no surveyed boundary was
 * recorded, it says so instead of drawing a shape.
 */
export function ParcelBoundaryMap({ geometry, className }: { geometry: GeoGeometry | null; className?: string }) {
    const ref = React.useRef<HTMLDivElement>(null)

    React.useEffect(() => {
        if (!geometry || !ref.current) return
        const map = new MapLibreMap({ container: ref.current, style: STYLE, bounds: boundsOf(geometry), fitBoundsOptions: { padding: 40, maxZoom: 18 }, attributionControl: { compact: true } })
        map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
        map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')
        map.on('load', () => {
            map.addSource('parcel', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: geometry as never } })
            map.addLayer({ id: 'parcel-fill', type: 'fill', source: 'parcel', paint: { 'fill-color': '#0f766e', 'fill-opacity': 0.25 } })
            map.addLayer({ id: 'parcel-line', type: 'line', source: 'parcel', paint: { 'line-color': '#0b3d2c', 'line-width': 2.5 } })
        })
        // The container can change size after mount (page entrance animation, grid reflow).
        const container = ref.current
        const resize = new ResizeObserver(() => {
            map.resize()
            map.fitBounds(boundsOf(geometry), { padding: 40, maxZoom: 18, animate: false })
        })
        resize.observe(container)
        return () => {
            resize.disconnect()
            map.remove()
        }
    }, [geometry])

    if (!geometry) {
        return (
            <div className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ink-200 bg-ink-50/60 p-6 text-center text-sm text-ink-500 ${className ?? 'h-64'}`}>
                <MapPinOff className="h-6 w-6 text-ink-400" />
                No surveyed boundary has been recorded for this land.
            </div>
        )
    }
    return <div ref={ref} className={`overflow-hidden rounded-xl border border-ink-200 ${className ?? 'h-64'}`} role="img" aria-label="Recorded parcel boundary" />
}
