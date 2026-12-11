import type { RAndRCase } from '@/types'
import { ParcelBoundaryPreview } from '@/components/gis/ParcelBoundaryPreview'

/** Boundary of the household's parcel, drawn from its stored geometry (empty state when none is linked). */
export function RAndRMapPreview({ record }: { record: RAndRCase }) {
    return <ParcelBoundaryPreview parcelId={record.parcelId || undefined} projectId={record.projectId} />
}
