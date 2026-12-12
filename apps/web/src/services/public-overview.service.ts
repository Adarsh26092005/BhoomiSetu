import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/services/api-client'

/** Mirrors GET /public/overview: aggregate, non-personal portfolio figures per state. */
export type StageBucket = 'proposal' | 'approval' | 'acquisition' | 'possession' | 'completed' | 'onHold'

export interface PublicStateStats {
    state: string
    projects: number
    districts: number
    parcels: number
    areaHectares: number
    compensationDisbursedInr: number
    stages: Record<StageBucket, number>
    categories: Record<string, number>
}

export interface PublicOverview {
    generatedAt: string
    includesDemoData: boolean
    national: Omit<PublicStateStats, 'state' | 'categories'> & { states: number }
    states: PublicStateStats[]
}

export function usePublicOverview() {
    return useQuery({
        queryKey: ['public', 'overview'],
        queryFn: () => apiClient.get<PublicOverview>('/public/overview'),
        staleTime: 60_000,
        retry: 1,
    })
}
