import { IndianRupee, Layers, MapPinned, Ruler } from 'lucide-react'

// Kept apart from IndiaStateMap so the page can render the metric chips without
// pulling the lazily loaded map (and its boundary data) into the main bundle.
export type MapMetric = 'projects' | 'parcels' | 'areaHectares' | 'compensationDisbursedInr'

export const MAP_METRICS: { key: MapMetric; label: string; icon: typeof Layers }[] = [
    { key: 'projects', label: 'Projects', icon: Layers },
    { key: 'parcels', label: 'Cadastral Parcels', icon: MapPinned },
    { key: 'areaHectares', label: 'Land Area', icon: Ruler },
    { key: 'compensationDisbursedInr', label: 'Compensation', icon: IndianRupee },
]
