import type { LandParcel } from '@/types'
import { ParcelBoundaryPreview } from '@/components/gis/ParcelBoundaryPreview'

/** Boundary of this parcel, drawn from its stored geometry. */
export function ParcelMapPreview({ parcel }: { parcel: LandParcel }) {
    return <ParcelBoundaryPreview parcelId={parcel.id} projectId={parcel.projectId} />
}
