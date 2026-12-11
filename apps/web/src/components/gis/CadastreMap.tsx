import * as React from 'react'
import {
    FullscreenControl,
    Map as MapLibreMap,
    NavigationControl,
    ScaleControl,
    type ExpressionSpecification,
    type GeoJSONSource,
    type LngLatBoundsLike,
    type MapLayerMouseEvent,
    type StyleSpecification,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { AlertTriangle } from 'lucide-react'
import { boundsOf, hasGeometry, type SpatialParcel } from '@/services/gis-parcels.service'
import { PARCEL_STATUS_COLORS } from './parcel-status-colors'

const INDIA_CENTER: [number, number] = [78.9629, 22.5937]

/** OpenStreetMap raster basemap (attribution required). Parcels still render if tiles fail. */
const BASE_STYLE: StyleSpecification = {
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
        { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.35, 'raster-opacity': 0.9 } },
    ],
}

const colorExpression = [
    'match',
    ['get', 'status'],
    ...Object.entries(PARCEL_STATUS_COLORS).flat(),
    '#64748b',
] as unknown as ExpressionSpecification

type ParcelFeatureCollection = {
    type: 'FeatureCollection'
    features: { type: 'Feature'; id: string; geometry: { type: string; coordinates: unknown }; properties: Record<string, string> }[]
}

function toFeatureCollection(parcels: SpatialParcel[]): ParcelFeatureCollection {
    return {
        type: 'FeatureCollection',
        features: parcels.filter(hasGeometry).map((p) => ({
            type: 'Feature' as const,
            id: p.id,
            geometry: p.spatialGeometry as { type: string; coordinates: unknown },
            properties: { id: p.id, status: p.status, surveyNumber: p.surveyNumber, village: p.village },
        })),
    }
}

interface CadastreMapProps {
    parcels: SpatialParcel[]
    selectedId: string | null
    onSelect: (id: string | null) => void
    /** Increment to re-fit the view to all parcels. */
    fitAllSignal: number
}

export function CadastreMap({ parcels, selectedId, onSelect, fitAllSignal }: CadastreMapProps) {
    const containerRef = React.useRef<HTMLDivElement>(null)
    const mapRef = React.useRef<MapLibreMap | null>(null)
    const [loaded, setLoaded] = React.useState(false)
    const [tileError, setTileError] = React.useState(false)
    const [fatal, setFatal] = React.useState<string | null>(null)
    const onSelectRef = React.useRef(onSelect)
    React.useLayoutEffect(() => {
        onSelectRef.current = onSelect
    }, [onSelect])

    // Create the map once.
    React.useEffect(() => {
        if (!containerRef.current) return
        let map: MapLibreMap
        try {
            map = new MapLibreMap({
                container: containerRef.current,
                style: BASE_STYLE,
                center: INDIA_CENTER,
                zoom: 4,
                attributionControl: { compact: true },
            })
        } catch (e) {
            // Reporting a failure of the external MapLibre/WebGL system is what this effect is for.
            // oxlint-disable-next-line react/set-state-in-effect
            setFatal(e instanceof Error ? e.message : 'The map could not start (WebGL may be unavailable).')
            return
        }
        mapRef.current = map
        map.addControl(new NavigationControl({ visualizePitch: false }), 'top-right')
        map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')
        map.addControl(new FullscreenControl(), 'top-right')

        map.on('error', (e) => {
            // Tile failures are non-fatal: parcels are vector data from the API.
            if ((e as unknown as { sourceId?: string }).sourceId === 'osm') setTileError(true)
        })

        map.on('load', () => {
            map.addSource('parcels', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'id' })
            map.addLayer({
                id: 'parcel-fill',
                type: 'fill',
                source: 'parcels',
                paint: {
                    'fill-color': colorExpression,
                    'fill-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 0.75, ['boolean', ['feature-state', 'hover'], false], 0.6, 0.42],
                },
            })
            map.addLayer({
                id: 'parcel-outline',
                type: 'line',
                source: 'parcels',
                paint: {
                    'line-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#0b1628', colorExpression],
                    'line-width': ['case', ['boolean', ['feature-state', 'selected'], false], 3, 1.2],
                },
            })
            map.addLayer({
                id: 'parcel-label',
                type: 'symbol',
                source: 'parcels',
                minzoom: 13,
                layout: { 'text-field': ['get', 'surveyNumber'], 'text-size': 11, 'text-allow-overlap': false },
                paint: { 'text-color': '#0b1628', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 },
            })

            let hovered: string | number | undefined
            map.on('mousemove', 'parcel-fill', (e: MapLayerMouseEvent) => {
                map.getCanvas().style.cursor = 'pointer'
                const id = e.features?.[0]?.id
                if (hovered !== undefined && hovered !== id) map.setFeatureState({ source: 'parcels', id: hovered }, { hover: false })
                if (id !== undefined) map.setFeatureState({ source: 'parcels', id }, { hover: true })
                hovered = id
            })
            map.on('mouseleave', 'parcel-fill', () => {
                map.getCanvas().style.cursor = ''
                if (hovered !== undefined) map.setFeatureState({ source: 'parcels', id: hovered }, { hover: false })
                hovered = undefined
            })
            map.on('click', 'parcel-fill', (e: MapLayerMouseEvent) => {
                const id = e.features?.[0]?.properties?.id as string | undefined
                if (id) onSelectRef.current(id)
            })
            setLoaded(true)
        })

        return () => {
            map.remove()
            mapRef.current = null
        }
    }, [])

    // Push data whenever the filtered parcel set changes, and fit to it.
    React.useEffect(() => {
        const map = mapRef.current
        if (!map || !loaded) return
        ;(map.getSource('parcels') as GeoJSONSource | undefined)?.setData(toFeatureCollection(parcels) as Parameters<GeoJSONSource['setData']>[0])
        const b = boundsOf(parcels)
        if (b) map.fitBounds(b as LngLatBoundsLike, { padding: 48, maxZoom: 15, duration: 600 })
    }, [parcels, loaded, fitAllSignal])

    // Reflect selection: highlight and zoom to it.
    const previous = React.useRef<string | null>(null)
    React.useEffect(() => {
        const map = mapRef.current
        if (!map || !loaded) return
        if (previous.current) map.setFeatureState({ source: 'parcels', id: previous.current }, { selected: false })
        previous.current = selectedId
        if (!selectedId) return
        map.setFeatureState({ source: 'parcels', id: selectedId }, { selected: true })
        const p = parcels.find((x) => x.id === selectedId)
        const b = p ? boundsOf([p]) : null
        if (b) map.fitBounds(b as LngLatBoundsLike, { padding: 120, maxZoom: 16, duration: 600 })
    }, [selectedId, loaded, parcels])

    if (fatal) {
        return (
            <div className="flex h-full items-center justify-center bg-ink-50 p-6 text-center text-sm text-ink-600" role="alert">
                <div>
                    <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-rust-600" />
                    The map could not be displayed: {fatal}
                    <p className="mt-1 text-xs">The parcel list beside the map still works.</p>
                </div>
            </div>
        )
    }

    return (
        <div className="relative h-full w-full">
            <div ref={containerRef} className="h-full w-full" role="region" aria-label="Cadastral parcel map" />
            {tileError && (
                <div className="absolute left-2 top-2 max-w-xs rounded-md border border-amber-200 bg-amber-50/95 px-2.5 py-1.5 text-[11px] text-amber-900 shadow-sm" role="status">
                    Basemap tiles could not load (offline or blocked). Parcel boundaries are still shown.
                </div>
            )}
        </div>
    )
}
