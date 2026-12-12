import * as React from 'react'
import { Map as MapLibreMap, NavigationControl, ScaleControl, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { Eraser, Undo2 } from 'lucide-react'
import { INDIA_ADMINISTRATIVE_DATA } from '@/data/indiaAdministrativeData'
import { outlineBounds, stateOutline } from '@/lib/india-geo'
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
        { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.3 } },
    ],
}

type Pt = [number, number]
type GeoData = Parameters<GeoJSONSource['setData']>[0]
const EMPTY = { type: 'FeatureCollection', features: [] } as GeoData

function ringsOf(g: GeoGeometry): number[][][] {
    return (g.type === 'Polygon' ? (g.coordinates as number[][][]) : (g.coordinates as number[][][][]).flat()) as number[][][]
}

/** Approximate planar area of a lon/lat ring in hectares (good enough to check the entered area). */
function ringAreaHectares(pts: Pt[]): number {
    if (pts.length < 3) return 0
    const lat0 = (pts.reduce((s, p) => s + p[1], 0) / pts.length) * (Math.PI / 180)
    const mx = 111_320 * Math.cos(lat0)
    const my = 110_540
    let a = 0
    for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i]
        const [x2, y2] = pts[(i + 1) % pts.length]
        a += x1 * mx * (y2 * my) - x2 * mx * (y1 * my)
    }
    return Math.abs(a / 2) / 10_000
}

/**
 * Click on the map to place the corners of the surveyed boundary. Existing parcels of the project
 * are drawn for reference. The polygon is reported to the parent once it has three corners.
 */
export function ParcelDrawMap({
    state,
    existing,
    reference = [],
    onChange,
}: {
    state: string
    existing: GeoGeometry[]
    /** Recorded land shown for orientation (land-register parcels). */
    reference?: GeoGeometry[]
    onChange: (geometry: GeoGeometry | null, areaHa: number) => void
}) {
    const ref = React.useRef<HTMLDivElement>(null)
    const mapRef = React.useRef<MapLibreMap | null>(null)
    const [pts, setPts] = React.useState<Pt[]>([])
    const [ready, setReady] = React.useState(false)

    React.useEffect(() => {
        if (!ref.current) return
        const map = new MapLibreMap({ container: ref.current, style: STYLE, center: [78.9, 22.5], zoom: 4, attributionControl: { compact: true } })
        mapRef.current = map
        map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
        map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')
        map.doubleClickZoom.disable()
        map.getCanvas().style.cursor = 'crosshair'
        map.on('load', () => {
            map.addSource('reference', { type: 'geojson', data: EMPTY })
            map.addLayer({ id: 'reference-fill', type: 'fill', source: 'reference', paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.22 } })
            map.addLayer({ id: 'reference-line', type: 'line', source: 'reference', paint: { 'line-color': '#b45309', 'line-width': 1, 'line-dasharray': [2, 1] } })
            map.addSource('existing', { type: 'geojson', data: EMPTY })
            map.addLayer({ id: 'existing-fill', type: 'fill', source: 'existing', paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.18 } })
            map.addLayer({ id: 'existing-line', type: 'line', source: 'existing', paint: { 'line-color': '#1d4ed8', 'line-width': 1.5 } })
            map.addSource('draft', { type: 'geojson', data: EMPTY })
            map.addLayer({ id: 'draft-fill', type: 'fill', source: 'draft', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#059669', 'fill-opacity': 0.25 } })
            map.addLayer({ id: 'draft-line', type: 'line', source: 'draft', filter: ['!=', '$type', 'Point'], paint: { 'line-color': '#047857', 'line-width': 2.5 } })
            map.addLayer({ id: 'draft-pts', type: 'circle', source: 'draft', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#047857', 'circle-stroke-width': 2 } })
            setReady(true)
        })
        map.on('click', (e) => setPts((p) => [...p, [Number(e.lngLat.lng.toFixed(7)), Number(e.lngLat.lat.toFixed(7))]]))
        return () => {
            map.remove()
            mapRef.current = null
            setReady(false)
        }
    }, [])

    React.useEffect(() => {
        const map = mapRef.current
        if (!map || !ready) return
        ;(map.getSource('reference') as GeoJSONSource | undefined)?.setData({
            type: 'FeatureCollection',
            features: reference.map((g) => ({ type: 'Feature', properties: {}, geometry: g })),
        } as GeoData)
    }, [reference, ready])

    // Reference parcels, and the initial view: the project's parcels, else its state.
    React.useEffect(() => {
        const map = mapRef.current
        if (!map || !ready) return
        {
            const src = map.getSource('existing') as GeoJSONSource | undefined
            src?.setData({ type: 'FeatureCollection', features: existing.map((g) => ({ type: 'Feature', properties: {}, geometry: g })) } as GeoData)
            const coords = (existing.length ? existing : reference).flatMap((g) => ringsOf(g).flat()) as number[][]
            if (coords.length) {
                const xs = coords.map((c) => c[0]), ys = coords.map((c) => c[1])
                map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 60, maxZoom: 16, duration: 0 })
            } else {
                const iso = INDIA_ADMINISTRATIVE_DATA.find((s) => s.name.toLowerCase() === state.toLowerCase())?.code
                const outline = iso ? stateOutline(iso) : null
                if (outline) map.fitBounds(outlineBounds(outline), { padding: 20, duration: 0 })
            }
        }
    }, [existing, reference, state, ready])

    React.useEffect(() => {
        const map = mapRef.current
        const closed = pts.length >= 3 ? [...pts, pts[0]] : null
        const data = {
            type: 'FeatureCollection',
            features: [
                ...pts.map((p) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: p } })),
                ...(closed
                    ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [closed] } }]
                    : pts.length === 2
                      ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: pts } }]
                      : []),
            ],
        } as GeoData
        if (ready) (map?.getSource('draft') as GeoJSONSource | undefined)?.setData(data)
        onChange(closed ? ({ type: 'Polygon', coordinates: [closed] } as GeoGeometry) : null, closed ? ringAreaHectares(pts) : 0)
    }, [pts, ready, onChange])

    return (
        <div className="space-y-2">
            <div ref={ref} className="h-80 w-full overflow-hidden rounded-lg border border-ink-200" />
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-600">
                <span>Zoom to the land and click each corner of the boundary ({pts.length} placed{pts.length >= 3 ? `, ≈ ${ringAreaHectares(pts).toFixed(3)} ha` : ''}).</span>
                <button type="button" onClick={() => setPts((p) => p.slice(0, -1))} disabled={!pts.length} className="inline-flex items-center gap-1 rounded border border-ink-300 px-2 py-0.5 font-semibold disabled:opacity-40">
                    <Undo2 className="h-3 w-3" /> Undo
                </button>
                <button type="button" onClick={() => setPts([])} disabled={!pts.length} className="inline-flex items-center gap-1 rounded border border-ink-300 px-2 py-0.5 font-semibold disabled:opacity-40">
                    <Eraser className="h-3 w-3" /> Clear
                </button>
            </div>
        </div>
    )
}
