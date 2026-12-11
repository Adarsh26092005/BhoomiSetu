import { apiClient } from './api-client'
import { qs, type PageResponse } from './server-actions'
import type { ParcelStatus } from '@/types'

/** Parcel as returned by GET /parcels, including its stored cadastral geometry. */
export interface SpatialParcel {
    id: string
    surveyNumber: string
    khasraNumber?: string | null
    projectId: string
    projectCode?: string
    projectTitle?: string
    village: string
    tehsil?: string | null
    district: string
    state: string
    landType: string
    areaHectares: number
    status: ParcelStatus
    compensationInr: number
    centroidLat?: number | null
    centroidLng?: number | null
    spatialGeometry?: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown } | null
    gisPolygonReference?: string | null
    metadata?: { isSyntheticParcel?: boolean; disclaimer?: string } | null
    landownerCount: number
    updatedAt: string
}

export interface SpatialParcelFilters {
    projectId?: string
    status?: string
    district?: string
    search?: string
}

/** Every parcel in scope matching the filters (pages through the API, max 1,000). */
export async function listSpatialParcels(f: SpatialParcelFilters): Promise<SpatialParcel[]> {
    const out: SpatialParcel[] = []
    for (let page = 1; page <= 10; page++) {
        const res = await apiClient.get<PageResponse<SpatialParcel>>(`/parcels${qs({ ...f, page, limit: 100 })}`)
        out.push(...res.items)
        if (page >= res.totalPages) break
    }
    return out
}

export function hasGeometry(p: SpatialParcel): boolean {
    const g = p.spatialGeometry
    return Boolean(g && (g.type === 'Polygon' || g.type === 'MultiPolygon') && Array.isArray(g.coordinates))
}

/** Bounding box [[minLng,minLat],[maxLng,maxLat]] of parcel geometries. */
export function boundsOf(parcels: SpatialParcel[]): [[number, number], [number, number]] | null {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    const visit = (c: unknown): void => {
        if (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number') {
            minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0])
            minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1])
        } else if (Array.isArray(c)) c.forEach(visit)
    }
    parcels.filter(hasGeometry).forEach((p) => visit(p.spatialGeometry!.coordinates))
    return Number.isFinite(minX) ? [[minX, minY], [maxX, maxY]] : null
}
