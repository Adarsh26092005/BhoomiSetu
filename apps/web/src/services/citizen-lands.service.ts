import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from './api-client'
import type { EligibleOfficer, Paginated } from './citizen.service'

export type GeoGeometry = { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown }
export type ClaimStatus = 'PENDING' | 'NEEDS_INFO' | 'VERIFIED' | 'REJECTED' | 'WITHDRAWN'

export const CLAIM_STATUS: Record<ClaimStatus, { label: string; tone: string }> = {
    PENDING: { label: 'Awaiting verification', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
    NEEDS_INFO: { label: 'More information needed', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
    VERIFIED: { label: 'Verified', tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
    REJECTED: { label: 'Not verified', tone: 'bg-rust-50 text-rust-800 ring-rust-200' },
    WITHDRAWN: { label: 'Withdrawn', tone: 'bg-ink-100 text-ink-700 ring-ink-200' },
}

export const RECORD_SOURCES = [
    { value: 'RECORD_OF_RIGHTS', label: 'Record of Rights (RoR)' },
    { value: 'SATBARA_7_12', label: '7/12 extract (Satbara)' },
    { value: 'RTC_PAHANI', label: 'RTC / Pahani' },
    { value: 'KHATAUNI', label: 'Khatauni' },
    { value: 'JAMABANDI', label: 'Jamabandi' },
    { value: 'PATTA_CHITTA', label: 'Patta / Chitta' },
    { value: 'ADANGAL', label: 'Adangal' },
    { value: 'KHATIYAN', label: 'Khatiyan' },
    { value: 'SALE_DEED_MUTATION', label: 'Registered sale deed + mutation' },
    { value: 'OTHER_GOVERNMENT_RECORD', label: 'Other government record' },
] as const
export const RECORD_SOURCE_LABEL: Record<string, string> = Object.fromEntries(RECORD_SOURCES.map((s) => [s.value, s.label]))

export const LAND_TYPES = ['AGRICULTURAL', 'HOMESTEAD', 'FOREST', 'COMMERCIAL', 'GOVERNMENT_WASTE'] as const
export const ENCUMBRANCE_TYPES = [
    { value: 'MORTGAGE', label: 'Mortgage' },
    { value: 'LIEN', label: 'Lien' },
    { value: 'COURT_STAY', label: 'Court stay / injunction' },
    { value: 'GOVERNMENT_RESTRICTION', label: 'Government restriction' },
    { value: 'OTHER', label: 'Other' },
] as const
export const ENCUMBRANCE_LABEL: Record<string, string> = Object.fromEntries(ENCUMBRANCE_TYPES.map((t) => [t.value, t.label]))

export const humanize = (v: string) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ')

// ---------------------------------------------------------------- citizen side

export interface MyLandSummary {
    parcelId: string
    surveyNumber: string
    ulpin: string | null
    village: string
    tehsil: string | null
    district: string
    state: string
    landType: string
    parcelAreaHectares: number
    sharePercent: number
    shareAreaHectares: number
    ownerCount: number
    activeEncumbrances: number
    underAcquisition: { code: string; title: string; status: string } | null
    hasBoundary: boolean
    validFrom: string
    validTo: string | null
}

export interface MyLandDetail {
    parcelId: string
    surveyNumber: string
    khasraNumber: string | null
    ulpin: string | null
    village: string
    tehsil: string | null
    district: string
    state: string
    landType: string
    areaHectares: number
    recordSource: string | null
    recordRefNumber: string | null
    recordedAt: string | null
    spatialGeometry: GeoGeometry | null
    centroid: { lat: number; lng: number } | null
    underAcquisition: { code: string; title: string; status: string } | null
    isCurrentOwner: boolean
    myShare: { sharePercent: number; areaHectares: number; since: string } | null
    myHistory: { sharePercent: number; areaHectares: number; validFrom: string; validTo: string | null; isActive: boolean }[]
    owners: { fullName: string; sharePercent: number; isYou: boolean }[]
    encumbrances: { id: string; type: string; holder: string | null; referenceNumber: string; description: string | null; recordedAt: string }[]
}

export interface OwnClaim {
    id: string
    claimNumber: string
    status: ClaimStatus
    documents: { id: string; title: string; fileName: string; verificationStatus: string }[]
    claimantNote: string | null
    decisionRemarks: string | null
    decidedAt: string | null
    createdAt: string
    office: string | null
    parcel: { id: string; surveyNumber: string; ulpin: string | null; village: string; tehsil: string | null; district: string; state: string; areaHectares: number }
}

// ---------------------------------------------------------------- officer side

export interface ClaimSummary {
    id: string
    claimNumber: string
    status: ClaimStatus
    claimantName: string
    parcel: OwnClaim['parcel'] & { projectId: string | null }
    assignedOfficer: { id: string; fullName: string } | null
    assignedOrg: { id: string; name: string } | null
    createdAt: string
    decidedAt: string | null
    canDecide: boolean
    canAssign: boolean
}

export interface ClaimDetail {
    id: string
    claimNumber: string
    status: ClaimStatus
    claimantNote: string | null
    decisionRemarks: string | null
    decidedAt: string | null
    createdAt: string
    matchedLandownerId: string | null
    assignedOfficer: { id: string; fullName: string } | null
    assignedOrg: { id: string; name: string } | null
    canDecide: boolean
    canAssign: boolean
    claimant: {
        fullName: string
        fatherOrSpouseName: string | null
        dateOfBirth: string | null
        aadhaarLast4: string | null
        idProofType: string
        idProofNumberMasked: string
        residence: string
        linkedLandRecords: number
    }
    parcel: {
        id: string
        surveyNumber: string
        ulpin: string | null
        village: string
        tehsil: string | null
        district: string
        state: string
        areaHectares: number
        recordSource: string | null
        recordRefNumber: string | null
        underAcquisition: boolean
    }
    recordedOwners: {
        landownerId: string
        fullName: string
        fatherOrSpouseName: string | null
        aadhaarLast4: string | null
        sharePercent: number
        linkedToAnotherCitizen: boolean
    }[]
    documents: { id: string; context: string; title: string; fileName: string; mimeType: string; sizeBytes: number; verificationStatus: string; uploadedAt: string }[]
}

export interface RegisterParcelSummary {
    id: string
    surveyNumber: string
    ulpin: string | null
    village: string
    tehsil: string | null
    district: string
    state: string
    landType: string
    areaHectares: number
    recordSource: string | null
    recordRefNumber: string | null
    hasBoundary: boolean
    ownerCount: number
    activeEncumbrances: number
    recordedAt: string | null
}

export interface RegisterOwner {
    id: string
    landownerId: string
    fullName: string
    fatherOrSpouseName: string | null
    aadhaarLast4: string | null
    sharePercent: number
    areaHectares: number
    verificationStatus: string
    linkedToCitizen: boolean
    validFrom: string
    validTo: string | null
}

export interface RegisterParcelDetail {
    id: string
    surveyNumber: string
    khasraNumber: string | null
    ulpin: string | null
    village: string
    tehsil: string | null
    district: string
    state: string
    landType: string
    areaHectares: number
    status: string
    recordSource: string | null
    recordRefNumber: string | null
    recordedBy: string | null
    recordedAt: string | null
    spatialGeometry: GeoGeometry | null
    centroid: { lat: number; lng: number } | null
    project: { id: string; code: string; title: string; status: string } | null
    isRegisterParcel: boolean
    owners: RegisterOwner[]
    ownershipHistory: RegisterOwner[]
    encumbrances: {
        id: string
        type: string
        holder: string | null
        referenceNumber: string
        description: string | null
        isActive: boolean
        recordedBy: string
        recordedAt: string
        releasedBy: string | null
        releasedAt: string | null
        releaseRemarks: string | null
    }[]
    openClaims: number
    ledger: { sequence: number; eventType: string; entityId: string; hash: string; createdAt: string }[]
    canCorrect: boolean
    canManageEncumbrances: boolean
}

export interface CreateRegisterParcelInput {
    surveyNumber: string
    khasraNumber?: string
    ulpin?: string
    state: string
    district: string
    tehsil?: string
    village: string
    landType: string
    areaHectares: number
    recordSource: string
    recordRefNumber: string
    spatialGeometry?: GeoGeometry
    owners: { fullName: string; fatherOrSpouseName?: string; aadhaarLast4?: string; sharePercent: number }[]
    remarks?: string
}

export interface LedgerVerification {
    valid: boolean
    entriesChecked: number
    brokenAt?: number
    problems?: string[]
    lastHash?: string | null
}

function qs(params: Record<string, string | number | undefined>) {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') sp.set(k, String(v))
    const s = sp.toString()
    return s ? `?${s}` : ''
}

export const citizenLandsService = {
    myLands: () => apiClient.get<{ items: MyLandSummary[]; formerHoldings: MyLandSummary[] }>('/citizen/lands'),
    myLand: (parcelId: string) => apiClient.get<MyLandDetail>(`/citizen/lands/${parcelId}`),
    myClaims: () => apiClient.get<OwnClaim[]>('/citizen/ownership-claims'),
    fileClaim: (form: FormData) =>
        apiClient.postForm<{ id: string; claimNumber: string; status: ClaimStatus; routed: boolean; message: string }>('/citizen/ownership-claims', form),
    withdrawClaim: (id: string) => apiClient.post<{ id: string }>(`/citizen/ownership-claims/${id}/withdraw`),
    ownDocument: (documentId: string) => apiClient.getBlob(`/citizen/documents/${documentId}/content`),

    claims: (q: { status?: ClaimStatus; assigned?: 'me' | 'unassigned' | 'all'; page?: number }) =>
        apiClient.get<Paginated<ClaimSummary>>(`/citizen-services/ownership-claims${qs({ ...q, limit: 20 })}`),
    claim: (id: string) => apiClient.get<ClaimDetail>(`/citizen-services/ownership-claims/${id}`),
    claimDocument: (id: string, documentId: string) => apiClient.getBlob(`/citizen-services/ownership-claims/${id}/documents/${documentId}/content`),
    claimOfficers: (id: string) => apiClient.get<EligibleOfficer[]>(`/citizen-services/ownership-claims/${id}/eligible-officers`),
    assignClaim: (id: string, officerId: string) => apiClient.post<ClaimDetail>(`/citizen-services/ownership-claims/${id}/assign`, { officerId }),
    decideClaim: (id: string, body: { decision: 'VERIFY' | 'REJECT'; landownerId?: string; remarks: string }) =>
        apiClient.post<ClaimDetail>(`/citizen-services/ownership-claims/${id}/decision`, body),

    register: (q: { search?: string; page?: number }) =>
        apiClient.get<Paginated<RegisterParcelSummary>>(`/citizen-services/land-register${qs({ ...q, limit: 20 })}`),
    registerParcel: (id: string) => apiClient.get<RegisterParcelDetail>(`/citizen-services/land-register/${id}`),
    createRegisterParcel: (body: CreateRegisterParcelInput) => apiClient.post<RegisterParcelDetail>('/citizen-services/land-register', body),
    correctRegisterParcel: (id: string, body: Record<string, unknown>) =>
        apiClient.patch<RegisterParcelDetail>(`/citizen-services/land-register/${id}`, body),
    recordEncumbrance: (id: string, body: { type: string; holder?: string; referenceNumber: string; description?: string }) =>
        apiClient.post(`/citizen-services/land-register/${id}/encumbrances`, body),
    releaseEncumbrance: (encumbranceId: string, remarks: string) =>
        apiClient.post(`/citizen-services/land-register/encumbrances/${encumbranceId}/release`, { remarks }),
    verifyLedger: () => apiClient.get<LedgerVerification>('/citizen-services/ledger/verify'),
}

// ---------------------------------------------------------------- hooks

export const useMyLands = () => useQuery({ queryKey: ['citizen', 'lands'], queryFn: citizenLandsService.myLands })
export const useMyLand = (parcelId?: string) =>
    useQuery({ queryKey: ['citizen', 'land', parcelId], queryFn: () => citizenLandsService.myLand(parcelId!), enabled: !!parcelId })
export const useMyClaims = () => useQuery({ queryKey: ['citizen', 'claims'], queryFn: citizenLandsService.myClaims })

export function useFileClaim() {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: citizenLandsService.fileClaim,
        meta: { inlineError: true },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['citizen', 'claims'] }),
    })
}

export function useWithdrawClaim() {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: citizenLandsService.withdrawClaim,
        meta: { inlineError: true },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['citizen', 'claims'] }),
    })
}

export const useClaims = (q: { status?: ClaimStatus; assigned?: 'me' | 'unassigned' | 'all'; page?: number }) =>
    useQuery({ queryKey: ['citizen-services', 'claims', q], queryFn: () => citizenLandsService.claims(q), placeholderData: keepPreviousData })
export const useClaim = (id?: string) =>
    useQuery({ queryKey: ['citizen-services', 'claim', id], queryFn: () => citizenLandsService.claim(id!), enabled: !!id })
export const useClaimOfficers = (id: string | undefined, enabled: boolean) =>
    useQuery({ queryKey: ['citizen-services', 'claim-officers', id], queryFn: () => citizenLandsService.claimOfficers(id!), enabled: !!id && enabled })

export function useDecideClaim(id: string) {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (body: { decision: 'VERIFY' | 'REJECT'; landownerId?: string; remarks: string }) => citizenLandsService.decideClaim(id, body),
        meta: { inlineError: true },
        onSuccess: (data) => {
            qc.setQueryData(['citizen-services', 'claim', id], data)
            qc.invalidateQueries({ queryKey: ['citizen-services', 'claims'] })
        },
    })
}

export function useAssignClaim(id: string) {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (officerId: string) => citizenLandsService.assignClaim(id, officerId),
        meta: { inlineError: true },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['citizen-services'] }),
    })
}

export const useLandRegister = (q: { search?: string; page?: number }) =>
    useQuery({ queryKey: ['citizen-services', 'register', q], queryFn: () => citizenLandsService.register(q), placeholderData: keepPreviousData })
export const useRegisterParcel = (id?: string) =>
    useQuery({ queryKey: ['citizen-services', 'register-parcel', id], queryFn: () => citizenLandsService.registerParcel(id!), enabled: !!id })

export function useCreateRegisterParcel() {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: citizenLandsService.createRegisterParcel,
        meta: { inlineError: true },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['citizen-services', 'register'] }),
    })
}

/** Any change to one register parcel (correction, encumbrance): refreshes that parcel and the list. */
export function useRegisterParcelMutation<TArgs>(id: string, fn: (args: TArgs) => Promise<unknown>) {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: fn,
        meta: { inlineError: true },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['citizen-services', 'register-parcel', id] })
            qc.invalidateQueries({ queryKey: ['citizen-services', 'register'] })
        },
    })
}

export const useLedgerVerification = (enabled: boolean) =>
    useQuery({ queryKey: ['citizen-services', 'ledger-verify'], queryFn: citizenLandsService.verifyLedger, enabled, staleTime: 0 })
