import * as React from 'react'
import { Map as MapLibreMap, NavigationControl, ScaleControl, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { outlineBounds, stateOutline } from '@/lib/india-geo'

setWorkerUrl(maplibreWorkerUrl)

const STYLE: StyleSpecification = {
    version: 8,
    sources: {
        osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            maxzoom: 19,
            attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · outline © <a href="https://github.com/datameet/maps" target="_blank" rel="noreferrer">DataMeet</a> (CC BY 4.0)',
        },
    },
    layers: [
        { id: 'background', type: 'background', paint: { 'background-color': '#eef6f1' } },
        { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.55, 'raster-opacity': 0.9 } },
    ],
}

/**
 * The State/UT on a real basemap: OpenStreetMap underneath, the (small-scale, approximate)
 * State/UT outline on top, with the rest of the map dimmed. No district or village boundaries are
 * drawn: no current open dataset of them exists.
 */
export function StateOutlineMap({ isoCode, height = 420 }: { isoCode: string; height?: number }) {
    const ref = React.useRef<HTMLDivElement>(null)
    const outline = React.useMemo(() => stateOutline(isoCode), [isoCode])

    React.useEffect(() => {
        if (!ref.current || !outline) return
        const bounds = outlineBounds(outline)
        const map = new MapLibreMap({ container: ref.current, style: STYLE, bounds, fitBoundsOptions: { padding: 36 }, attributionControl: { compact: true }, cooperativeGestures: true })
        map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
        map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')
        map.on('load', () => {
            // A world-sized mask with the State/UT cut out dims everything outside it.
            const world: [number, number][] = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]
            map.addSource('mask', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world, ...outline.geometry.coordinates.map((p) => [...p[0]].reverse())] } } })
            map.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': '#052e1f', 'fill-opacity': 0.28 } })
            map.addSource('state', { type: 'geojson', data: outline as never })
            map.addLayer({ id: 'state-fill', type: 'fill', source: 'state', paint: { 'fill-color': '#22c55e', 'fill-opacity': 0.08 } })
            map.addLayer({ id: 'state-glow', type: 'line', source: 'state', paint: { 'line-color': '#4ade80', 'line-width': 8, 'line-opacity': 0.35, 'line-blur': 4 } })
            map.addLayer({ id: 'state-line', type: 'line', source: 'state', paint: { 'line-color': '#0b3d2c', 'line-width': 2.2 } })
        })
        const container = ref.current
        const resize = new ResizeObserver(() => {
            map.resize()
            map.fitBounds(bounds, { padding: 36, animate: false })
        })
        resize.observe(container)
        return () => {
            resize.disconnect()
            map.remove()
        }
    }, [outline])

    if (!outline) return <div className="flex items-center justify-center rounded-xl bg-emerald-50 text-sm text-ink-600" style={{ height }}>No outline available</div>
    return <div ref={ref} className="overflow-hidden rounded-xl ring-1 ring-emerald-900/10" style={{ height }} role="region" aria-label="Map of the State/UT" />
}
