import { useRef } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from './api-client'

/** India's administrative geography from the Local Government Directory (LGD), as loaded in NLAMS. */

export type AdminUnitLevel = 'STATE' | 'DISTRICT' | 'SUBDISTRICT' | 'BLOCK' | 'VILLAGE' | 'PANCHAYAT' | 'URBAN_LOCAL_BODY' | 'WARD'
export type IntegrationStatus = 'NOT_INTEGRATED' | 'REQUESTED' | 'AUTHORIZED' | 'ACTIVE' | 'SUSPENDED'

export const LEVEL_LABEL: Record<AdminUnitLevel, string> = {
    STATE: 'States / UTs',
    DISTRICT: 'Districts',
    SUBDISTRICT: 'Sub-districts (tehsil / taluk / mandal)',
    BLOCK: 'Development blocks',
    VILLAGE: 'Villages',
    PANCHAYAT: 'Panchayats (all tiers)',
    URBAN_LOCAL_BODY: 'Urban local bodies',
    WARD: 'Urban wards',
}

export const INTEGRATION_STATUS: Record<IntegrationStatus, { label: string; tone: string }> = {
    NOT_INTEGRATED: { label: 'Not integrated', tone: 'bg-ink-100 text-ink-700 ring-ink-200' },
    REQUESTED: { label: 'Access requested', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
    AUTHORIZED: { label: 'Authorised', tone: 'bg-sky-50 text-sky-800 ring-sky-200' },
    ACTIVE: { label: 'Active', tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
    SUSPENDED: { label: 'Suspended', tone: 'bg-rust-50 text-rust-800 ring-rust-200' },
}

export interface AdminUnit {
    id: string
    level: AdminUnitLevel
    lgdCode: number
    name: string
    lgdName: string
    nameLocal: string | null
    stateCode: number
    districtCode: number | null
    subdistrictCode: number | null
    blockCode: number | null
    panchayatCode: number | null
    parentId: string | null
    census2011Code: string | null
    category: string | null
    isActive: boolean
    lastSeenOn: string
}

export interface SyncRun {
    id: string
    sourceId: string
    dataset: string
    observedOn: string | null
    status: 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'SKIPPED'
    rowsRead: number
    inserted: number
    updated: number
    unchanged: number
    retired: number
    rejected: number
    error: string | null
    startedAt: string
    finishedAt: string | null
}

export interface LandRecordIntegration {
    id: string
    lgdStateCode: number
    stateName: string
    recordSystem: string | null
    portalUrl: string | null
    status: IntegrationStatus
    authorizationReference: string | null
    coverageNotes: string | null
    updatedAt: string
}

export interface GeographyCoverage {
    levels: { level: AdminUnitLevel; active: number; retired: number }[]
    sources: { id: string; name: string; publisher: string; url: string; upstreamUrl: string | null; licence: string | null }[]
    latestRuns: SyncRun[]
    recentRuns: SyncRun[]
    landRecordIntegrations: LandRecordIntegration[]
    gaps: string[]
}

export interface UnitQuery {
    level: AdminUnitLevel
    parent?: string
    state?: number
    district?: number
    subdistrict?: number
    q?: string
    limit?: number
}

const qs = (q: UnitQuery) =>
    new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString()

export const geographyService = {
    states: () => apiClient.get<AdminUnit[]>('/geography/states'),
    units: (q: UnitQuery) => apiClient.get<{ items: AdminUnit[]; truncated: boolean }>(`/geography/units?${qs(q)}`),
    coverage: () => apiClient.get<GeographyCoverage>('/geography/coverage'),
    updateIntegration: (stateCode: number, body: Partial<Pick<LandRecordIntegration, 'status' | 'recordSystem' | 'portalUrl' | 'authorizationReference' | 'coverageNotes'>>) =>
        apiClient.patch<LandRecordIntegration>(`/geography/land-record-integrations/${stateCode}`, body),
}

export function useGeographyCoverage() {
    return useQuery({ queryKey: ['geography', 'coverage'], queryFn: geographyService.coverage, retry: false })
}

export function useLgdStates() {
    return useQuery({ queryKey: ['geography', 'states'], queryFn: geographyService.states, staleTime: 60 * 60 * 1000, retry: false })
}

export function useLgdUnits(q: UnitQuery | null) {
    return useQuery({
        queryKey: ['geography', 'units', q],
        queryFn: () => geographyService.units(q!),
        enabled: !!q,
        staleTime: 10 * 60 * 1000,
        placeholderData: keepPreviousData,
        retry: false,
    })
}

export function useUpdateIntegration() {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: ({ stateCode, body }: { stateCode: number; body: Parameters<typeof geographyService.updateIntegration>[1] }) =>
            geographyService.updateIntegration(stateCode, body),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['geography', 'coverage'] }),
    })
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Official LGD names to suggest for a tehsil and village, given the State/UT and district chosen
 * from the built-in LGD list. Empty when the LGD geography is not installed: the fields stay free text.
 */
export function useLgdPlaceSuggestions(districtLgdCode: number | undefined, tehsil: string, village: string) {
    const subs = useLgdUnits(districtLgdCode ? { level: 'SUBDISTRICT', district: districtLgdCode, limit: 200 } : null)
    const sub = subs.data?.items.find((s) => sameName(s.name, tehsil))
    const q = village.trim()
    const villages = useLgdUnits(sub ? { level: 'VILLAGE', parent: sub.id, q: q.length >= 2 ? q : undefined, limit: 50 } : null)
    return {
        tehsils: subs.data?.items.map((s) => s.name) ?? [],
        villages: villages.data?.items.map((v) => v.name) ?? [],
        tehsilIsLgd: !!sub,
        villageIsLgd: !!villages.data?.items.some((v) => sameName(v.name, village)),
    }
}

export interface LevelReconciliation {
    level: AdminUnitLevel
    dataset: string
    published: number
    expected: number
    rejected: number
    duplicates: number
    loaded: number
    missing: number
    outdated: number
    extra: number
    brokenParents: number
    matches: boolean
    samples: { missing: string[]; outdated: string[]; extra: string[]; rejected: { code: string | null; reason: string }[] }
}

export interface StateReconciliation {
    stateCode: number
    stateName: string
    snapshot: { observedOn: string | null; source: string; upstreamUrl: string | null }
    checkedAt: string
    matches: boolean
    levels: LevelReconciliation[]
    villageLinks: { villages: number; withBlock: number; withGramPanchayat: number }
}

export interface StateSyncStatus {
    running: boolean
    stateCode?: number
    stateName?: string
    startedAt?: string
    finishedAt?: string
    results?: { dataset: string; status: string; rowsRead: number; inserted: number; updated: number; unchanged: number; retired: number; rejected: number; error?: string }[]
    log: string[]
    error?: string
}

export function useStateReconciliation(stateCode: number | null) {
    return useQuery({
        queryKey: ['geography', 'reconciliation', stateCode],
        queryFn: () => apiClient.get<StateReconciliation>(`/geography/states/${stateCode}/reconciliation`),
        enabled: stateCode !== null,
        retry: false,
        staleTime: 0,
    })
}

/** Polls while a sync runs; when it ends, refreshes coverage and any open verification. */
export function useStateSyncStatus() {
    const qc = useQueryClient()
    const wasRunning = useRef(false)
    return useQuery({
        queryKey: ['geography', 'sync-status'],
        queryFn: async () => {
            const s = await apiClient.get<StateSyncStatus>('/geography/sync-status')
            if (wasRunning.current && !s.running) {
                void qc.invalidateQueries({ queryKey: ['geography', 'coverage'] })
                void qc.invalidateQueries({ queryKey: ['geography', 'reconciliation'] })
            }
            wasRunning.current = s.running
            return s
        },
        refetchInterval: (q) => (q.state.data?.running ? 2000 : false),
        retry: false,
    })
}

export function useStartStateSync() {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (stateCode: number) => apiClient.post<StateSyncStatus>(`/geography/states/${stateCode}/sync`),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['geography', 'sync-status'] }),
    })
}

export interface StateSummaryRow {
    lgdCode: number
    name: string
    nameLocal: string | null
    type: 'STATE' | 'UT'
    districts: number
    subdistricts: number
    blocks: number
    panchayats: number
    villages: number
    urbanLocalBodies: number
    wards: number
}

export interface StateDetailSummary {
    state: AdminUnit
    districts: {
        lgdCode: number
        name: string
        census2011Code: string | null
        subdistricts: number
        blocks: number
        villages: number
        subdistrictList: { lgdCode: number; name: string; villages: number }[]
    }[]
    urbanLocalBodies: { lgdCode: number; name: string; wards: number }[]
    panchayatsByType: { type: string; count: number }[]
}

export function useGeographySummary() {
    return useQuery({ queryKey: ['geography', 'summary'], queryFn: () => apiClient.get<StateSummaryRow[]>('/geography/summary'), staleTime: 10 * 60 * 1000, retry: false })
}

export function useStateSummary(stateCode: number | null) {
    return useQuery({
        queryKey: ['geography', 'state-summary', stateCode],
        queryFn: () => apiClient.get<StateDetailSummary>(`/geography/states/${stateCode}/summary`),
        enabled: stateCode !== null,
        staleTime: 10 * 60 * 1000,
        retry: false,
    })
}
