import { INDIA_ADMINISTRATIVE_DATA } from '@/data/indiaAdministrativeData'

export type AtlasMetric = 'villages' | 'panchayats' | 'subdistricts' | 'blocks' | 'urbanLocalBodies' | 'wards' | 'districts'

export const ATLAS_METRICS: { key: AtlasMetric; label: string }[] = [
    { key: 'villages', label: 'Villages' },
    { key: 'panchayats', label: 'Panchayats' },
    { key: 'districts', label: 'Districts' },
    { key: 'subdistricts', label: 'Sub-districts' },
    { key: 'blocks', label: 'Blocks' },
    { key: 'urbanLocalBodies', label: 'Urban local bodies' },
    { key: 'wards', label: 'Wards' },
]

export const ISO_BY_LGD = new Map(INDIA_ADMINISTRATIVE_DATA.map((s) => [s.lgdCode, s.code]))
export const LGD_BY_ISO = new Map(INDIA_ADMINISTRATIVE_DATA.map((s) => [s.code, s.lgdCode]))

/** Light leaf → deep forest, on a square-root scale so small States/UTs stay visible. */
export function atlasColor(t: number) {
    const a = [187, 247, 208]
    const b = [5, 46, 31]
    const k = Math.sqrt(Math.min(1, Math.max(0, t)))
    const c = a.map((v, i) => Math.round(v + (b[i] - v) * k))
    return `rgb(${c[0]} ${c[1]} ${c[2]})`
}

export function isoForLgd(lgdCode: number) {
    return ISO_BY_LGD.get(lgdCode)
}

