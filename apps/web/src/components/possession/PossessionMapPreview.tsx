import type { PossessionRecord } from '@/types'
import { ParcelBoundaryPreview } from '@/components/gis/ParcelBoundaryPreview'

/** Boundary of the parcel under possession, drawn from its stored geometry. */
export function PossessionMapPreview({ record }: { record: PossessionRecord }) {
    return <ParcelBoundaryPreview parcelId={record.parcelId || undefined} projectId={record.projectId} />
}
