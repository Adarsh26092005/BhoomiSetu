import { INDIA_MAP_VIEWBOX, INDIA_STATE_SHAPES } from '@/data/indiaStatesGeo'

/**
 * Turns the landing page's State/UT outlines (DataMeet, CC BY 4.0, simplified and projected to
 * Web Mercator in a 1000×1131 viewBox) back into longitude/latitude, so they can be drawn on a
 * real map. The viewBox is fitted, with a 10-unit margin, to India's extreme points (68.11°E,
 * 97.41°E, 6.75°N, 37.08°N); the result agrees with those points to within a few kilometres.
 * Small-scale outlines for orientation only: not survey-grade boundaries.
 */
const MARGIN = 10
const LON_W = 68.11
const LON_E = 97.41
const LAT_N = 37.08
const K = (INDIA_MAP_VIEWBOX.width - 2 * MARGIN) / (((LON_E - LON_W) * Math.PI) / 180) // px per radian
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
const Y_N = mercY(LAT_N)

export function svgToLonLat(x: number, y: number): [number, number] {
    const lon = LON_W + ((x - MARGIN) / K) * (180 / Math.PI)
    const m = Y_N - (y - MARGIN) / K
    const lat = (2 * Math.atan(Math.exp(m)) - Math.PI / 2) * (180 / Math.PI)
    return [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]
}

/** Parses an M/L/Z path into closed rings of SVG points. */
export function pathRings(d: string): [number, number][][] {
    const rings: [number, number][][] = []
    let ring: [number, number][] = []
    for (const m of d.matchAll(/([MLZ])\s*([^MLZ]*)/g)) {
        const [, cmd, args] = m
        if (cmd === 'Z') {
            if (ring.length > 2) rings.push(ring)
            ring = []
            continue
        }
        const nums = args.trim().split(/[\s,]+/).filter(Boolean).map(Number)
        if (cmd === 'M' && ring.length > 2) rings.push(ring)
        if (cmd === 'M') ring = []
        for (let i = 0; i + 1 < nums.length; i += 2) ring.push([nums[i], nums[i + 1]])
    }
    if (ring.length > 2) rings.push(ring)
    return rings
}

export interface StateOutline {
    type: 'Feature'
    properties: { code: string }
    geometry: { type: 'MultiPolygon'; coordinates: [number, number][][][] }
}

/** The State/UT outline as GeoJSON (each ring as its own polygon; holes are not used at this scale). */
export function stateOutline(isoCode: string): StateOutline | null {
    const shape = INDIA_STATE_SHAPES.find((s) => s.code === isoCode)
    if (!shape) return null
    const polys = pathRings(shape.d).map((r) => {
        const ring = r.map(([x, y]) => svgToLonLat(x, y))
        const [fx, fy] = ring[0]
        const [lx, ly] = ring[ring.length - 1]
        if (fx !== lx || fy !== ly) ring.push([fx, fy])
        return [ring]
    })
    return { type: 'Feature', properties: { code: isoCode }, geometry: { type: 'MultiPolygon', coordinates: polys } }
}

export function outlineBounds(o: StateOutline): [[number, number], [number, number]] {
    let w = 180, s = 90, e = -180, n = -90
    for (const poly of o.geometry.coordinates) for (const [lon, lat] of poly[0]) {
        w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat)
    }
    return [[w, s], [e, n]]
}

/** SVG viewBox tightly around one State/UT, for a silhouette. */
export function shapeViewBox(isoCode: string, pad = 8): string | null {
    const shape = INDIA_STATE_SHAPES.find((s) => s.code === isoCode)
    if (!shape) return null
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const r of pathRings(shape.d)) for (const [x, y] of r) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
    }
    return `${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`
}
